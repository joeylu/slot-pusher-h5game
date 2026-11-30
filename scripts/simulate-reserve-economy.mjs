import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { BOARD_KINDS, createBoard } from '../src/game/physics/boardLayouts.ts'
import { PARK_FORWARD_MOTION, Pusher, SUPPORTED_LIP_MOTION } from '../src/game/physics/pusher.ts'
import { insertSettleAt, replayInsertBatch } from '../src/game/physics/pusherTurn.ts'
import {
  RESERVE_LIMIT, TOWER_AWARD_FACTOR, creditReserve, pusherAwardRules, resolvePusherAwards,
} from '../src/game/rules/reserveRules.ts'
import { CLOSE_MS, OPEN_MS, revealAt } from '../src/game/session/roundTiming.ts'
import { affordableStake, STAKE_MIN, STAKES, STARTING_BALANCE, WALLET_STAKES, spinSlot, walletStake } from '../src/game/rules/slotMath.ts'
import { DEFAULT_SEED, percentiles, randomStream, readInteger } from './economy-sampling.mjs'

const FRAME_MS = 1000 / 60
const UINT32_MAX = 0xffffffff
const PAYOUT_THRESHOLDS = [100, 150, 200]
const PAYOUT_SOURCES = ['slot', 'batch', 'board', 'combined']
const PROBE_ACTIONS = { one: [1], three: [3], five: [5], ten: [10], twenty: [20],
  splitFive: [1, 1, 1, 1, 1], splitTen: [5, 5], splitTwenty: [5, 5, 5, 5] }

// Only visible coins and the current reserve affect this policy. A full reserve
// makes a marginal board worth playing because the next spin may overflow.
function adaptiveBatch({ pusher, reserve, batches, lastAward, balance, keys }) {
  if (balance < STAKE_MIN) return reserve
  if (batches >= 2 || (batches && lastAward === 0 && reserve < 12)) return 0

  const { frontY, coinRadiusX, coinRadiusY } = pusher.geometry
  let lip = 0
  let support = 0
  let centeredLip = false
  for (const { x, y, piece, value } of pusher.coins) {
    if (Math.abs(x - 0.5) > 0.19) continue
    const distance = frontY - y
    if ((piece === undefined || piece === 'coin') && Math.abs(x - 0.5) <= 3 * coinRadiusX && distance < coinRadiusY) {
      centeredLip = true
    }
    if (distance <= 3 * coinRadiusY) lip += piece === 'key' ? 1 + keys : Math.min(3, value ?? 1)
    else if (distance <= 8 * coinRadiusY) support++
  }
  const pressure = lip + Math.min(lip, support * 0.35)
  if (centeredLip && reserve < 16) return 1
  if (reserve >= 18 || (reserve >= 11 && pressure >= 9)) return reserve
  if (reserve >= 7 && pressure >= 13) return Math.min(12, reserve)
  return 0
}

function saveForVault({ pusher, reserve, batches, balance, lastJackpot }, minimum, tier, split = false) {
  if (balance < STAKE_MIN) return reserve
  if (!pusher.features.some(({ kind }) => kind === 'vault')) return 0
  const tower = pusher.coins.find(({ piece }) => piece === 'tower')
  if (!tower) return 0
  const visibleTier = tower.value * TOWER_AWARD_FACTOR > 100 ? 'premium' : 'regular'
  if (tier && tier !== visibleTier) return 0
  if (batches) return split && !lastJackpot ? 1 : 0
  return reserve >= minimum ? (split ? 8 : reserve) : 0
}

const POLICIES = {
  hold: () => 0,
  'fixed-1': ({ batches }) => batches ? 0 : 1,
  'fixed-3': ({ reserve, batches }) => batches ? 0 : Math.min(3, reserve),
  all: ({ reserve, batches }) => batches ? 0 : reserve,
  'bank-10': ({ reserve, batches, balance }) => !batches && (reserve >= 10 || balance < STAKE_MIN) ? reserve : 0,
  'vault-10': (context) => saveForVault(context, 10),
  'vault-20': (context) => saveForVault(context, 20),
  'vault-premium': (context) => saveForVault(context, 10, 'premium'),
  'vault-regular': (context) => saveForVault(context, 10, 'regular'),
  'vault-chain': (context) => saveForVault(context, 12, undefined, true),
  'split-1': () => 1,
  random: ({ reserve, batches, choose }) => {
    if (batches) return 0
    const options = Array.from(new Set([0, 1, Math.min(3, reserve), Math.min(5, reserve)]))
    return options[Math.floor(choose() * options.length)]
  },
  adaptive: adaptiveBatch,
}

const { values } = parseArgs({
  options: {
    help: { type: 'boolean' },
    seed: { type: 'string', default: String(DEFAULT_SEED) },
    phase: { type: 'string', default: 'both' },
    sessions: { type: 'string', default: '2' },
    'max-spins': { type: 'string', default: '12' },
    'probe-boards': { type: 'string', default: '4' },
    'starting-wallet': { type: 'string', default: String(STARTING_BALANCE) },
    'legacy-physics': { type: 'boolean' },
    'park-forward-physics': { type: 'boolean' },
    stake: { type: 'string', multiple: true, default: WALLET_STAKES.map(String) },
    policy: { type: 'string', multiple: true, default: Object.keys(POLICIES) },
  },
})

if (values.help) {
  process.stdout.write([
    'Usage: node --experimental-strip-types h5game/scripts/simulate-reserve-economy.mjs [options]',
    '  --seed <uint32> --phase <calibration|holdout|both> --sessions <n> --max-spins <n>',
    '  --probe-boards <n>  Paired physical comparisons per board kind and phase (0 disables them).',
    '  --stake <10|20|30> Repeat to select multiple wallet stakes.',
    '  --starting-wallet <n> Override the starting wallet, in COIN.',
    '  --legacy-physics     Replay the older table without mechanisms at current wallet values.',
    '  --park-forward-physics  Replay the previous parked stroke and its seeded layouts.',
    `  --policy <name>    Repeat to select one of ${Object.keys(POLICIES).join(', ')}.`,
    '',
  ].join('\n'))
  process.exit(0)
}

const seed = readInteger(values.seed, 'seed', 0, UINT32_MAX)
const sessions = readInteger(values.sessions, 'sessions', 1, 1000)
const maxSpins = readInteger(values['max-spins'], 'max-spins', 1, 10000)
const probeBoards = readInteger(values['probe-boards'], 'probe-boards', 0, 1000)
const startingWallet = readInteger(values['starting-wallet'], 'starting-wallet', 0, 1_000_000_000)
const legacyPhysics = values['legacy-physics'] ?? false
if (legacyPhysics && values['park-forward-physics']) throw new RangeError('Choose one legacy physics version')
const motion = legacyPhysics ? undefined : values['park-forward-physics'] ? PARK_FORWARD_MOTION : SUPPORTED_LIP_MOTION
const stakes = Array.from(new Set(values.stake.map((value) => {
  const level = STAKES.find((stake) => walletStake(stake) === Number(value))
  if (!level) throw new RangeError('--stake must be one of 10, 20 or 30 COIN')
  return level
})))
const policyNames = Array.from(new Set(values.policy))
for (const name of policyNames) {
  if (!Object.hasOwn(POLICIES, name)) throw new RangeError(`Unknown policy: ${name}`)
}
const phaseKeys = { calibration: 0xe4a26817, holdout: 0x7d06fec3 }
if (values.phase !== 'both' && !Object.hasOwn(phaseKeys, values.phase)) {
  throw new RangeError('--phase must be calibration, holdout or both')
}
const phases = values.phase === 'both' ? Object.keys(phaseKeys) : [values.phase]

function nextSeed(random) {
  return Math.floor(random() * 2 ** 32)
}

function settleFor(count) {
  return insertSettleAt(count, motion)
}

function batch(pusher, count, keys) {
  const coinsBefore = pusher.coins.length
  const slots = pusher.planRelease(count)
  pusher.canonicalizeTurnStart()
  const { progress, exits, battleEvents = [] } = replayInsertBatch(pusher, slots, insertSettleAt(count, pusher.motion), legacyPhysics)
  const awards = resolvePusherAwards(exits, keys, false, pusher.motion, pusher.boardKind)
  assert.ok(Number.isSafeInteger(awards.amount) && awards.amount >= 0)
  assert.equal(progress.landed, count)
  assert.equal(progress.recovered, awards.front)
  assert.equal(coinsBefore + count, pusher.coins.length + exits.length)
  assert.ok(exits.every(({ kind }) => kind === 'player' || kind === 'spill'))
  const units = { regular: 0, chipAndBall: 0, tower: 0, keyPairs: Number(keys < 2 && awards.keys === 2) }
  for (const { kind, piece, value } of exits) {
    if (kind !== 'player' || piece === 'key') continue
    if (piece === 'tower') units.tower += value ?? 1
    else if (value === undefined) units.regular++
    else units.chipAndBall += value
  }
  return { ...awards, units, events: countEvents(battleEvents) }
}

function recordBoard(totals, board) {
  for (const key of Object.keys(totals)) {
    totals[key] = key.startsWith('peak') ? Math.max(totals[key], board[key]) : totals[key] + board[key]
  }
}

function countEvents(events) {
  const counts = Object.create(null)
  for (const { kind } of events) counts[kind] = (counts[kind] ?? 0) + 1
  return counts
}

function addCounts(totals, counts) {
  for (const [key, count] of Object.entries(counts)) totals[key] = (totals[key] ?? 0) + count
}

function emptyTotals() {
  return { spins: 0, spent: 0, slot: 0, offered: 0, overflow: 0, inserted: 0, payout: 0,
    front: 0, spills: 0, jackpots: 0, batches: 0, payingBatches: 0, payingBoards: 0,
    skippedBoards: 0, slotMisses: 0, totalMisses: 0, slotMissesSkipped: 0, slotMissesWithPusherReturn: 0,
    regularTowerBoards: 0, premiumTowerBoards: 0,
    rescueBatches: 0, rescuedBoards: 0, mechanismBatches: 0,
    zeroPayoutMechanismBatches: 0, unpaidFrontBatches: 0, animationMs: 0,
    peakSlot: 0, peakBatch: 0, peakBoard: 0, peakCombined: 0,
    ...Object.fromEntries(PAYOUT_SOURCES.flatMap((source) =>
      PAYOUT_THRESHOLDS.map((threshold) => [`${source}Over${threshold}`, 0]))),
  }
}

function capturePayout(totals, source, amount) {
  const peak = `peak${source[0].toUpperCase()}${source.slice(1)}`
  totals[peak] = Math.max(totals[peak], amount)
  for (const threshold of PAYOUT_THRESHOLDS) {
    totals[`${source}Over${threshold}`] += Number(amount > threshold)
  }
}

async function runSession(sessionSeed, stakeLevel, policyName) {
  const rollSlot = randomStream(sessionSeed ^ 0x028bfcb3)
  const rollBoard = randomStream(sessionSeed ^ 0xcb327783)
  const choose = randomStream(sessionSeed ^ 0x600dc0de)
  const totals = emptyTotals()
  const byKind = Object.create(null)
  const batchSizes = Object.create(null)
  const spinsByStake = Object.create(null)
  const events = Object.create(null)
  const payoutUnits = Object.create(null)
  let balance = startingWallet
  let peakBalance = balance
  let reserve = 0

  while (totals.spins < maxSpins) {
    const stake = affordableStake(balance, stakeLevel)
    if (stake === undefined) break
    const cost = walletStake(stake)
    spinsByStake[cost] = (spinsByStake[cost] ?? 0) + 1
    const result = spinSlot(stake, rollSlot)
    const board = createBoard(nextSeed(rollBoard), undefined, legacyPhysics, motion)
    const receipt = creditReserve(reserve, result.dropCount)
    reserve = receipt.reserve
    balance += result.win - cost
    peakBalance = Math.max(peakBalance, balance)
    const stats = { ...emptyTotals(), spins: 1, spent: cost, slot: result.win,
      offered: result.dropCount, overflow: receipt.overflow, animationMs: revealAt(result.dropCount) + OPEN_MS + CLOSE_MS }
    const tower = board.snapshot.pieces?.find(({ piece }) => piece === 'tower')
    if (tower) {
      if (tower.value * TOWER_AWARD_FACTOR > 100) stats.premiumTowerBoards++
      else stats.regularTowerBoards++
    }
    capturePayout(stats, 'slot', result.win)
    const pusher = await Pusher.create(board.snapshot)
    let keys = 0
    let lastAward = 0
    let lastJackpot = false
    const wasOutOfBalance = balance < STAKE_MIN
    try {
      while (reserve > 0) {
        const requested = POLICIES[policyName]({ pusher, reserve, batches: stats.batches, lastAward, lastJackpot, balance, keys, choose })
        let count = Math.min(requested || (balance < STAKE_MIN ? 1 : 0), reserve)
        while (count > 0 && !pusher.canPlanRelease(count)) count--
        if (!count) break
        const award = batch(pusher, count, keys)
        stats.rescueBatches += Number(balance < STAKE_MIN)
        balance += award.amount
        peakBalance = Math.max(peakBalance, balance)
        reserve -= count
        keys = award.keys
        lastAward = award.amount
        lastJackpot = award.jackpot
        stats.inserted += count
        stats.payout += award.amount
        stats.front += award.front
        stats.spills += award.spills
        stats.jackpots += Number(award.jackpot)
        stats.batches++
        stats.payingBatches += Number(award.amount > 0)
        stats.animationMs += settleFor(count)
        const triggered = Object.keys(award.events).some((kind) => kind !== 'strike')
        stats.mechanismBatches += Number(triggered)
        stats.zeroPayoutMechanismBatches += Number(triggered && award.amount === 0)
        stats.unpaidFrontBatches += Number(award.front > 0 && award.amount === 0)
        capturePayout(stats, 'batch', award.amount)
        addCounts(events, award.events)
        addCounts(payoutUnits, award.units)
        batchSizes[count] = (batchSizes[count] ?? 0) + 1
      }
    } finally {
      pusher.destroy()
    }
    stats.payingBoards = Number(stats.payout > 0)
    stats.skippedBoards = Number(stats.batches === 0)
    stats.slotMisses = Number(stats.slot === 0)
    stats.totalMisses = Number(stats.slot + stats.payout === 0)
    stats.slotMissesSkipped = stats.slotMisses * stats.skippedBoards
    stats.slotMissesWithPusherReturn = stats.slotMisses * stats.payingBoards
    stats.rescuedBoards = Number(wasOutOfBalance && balance >= STAKE_MIN)
    capturePayout(stats, 'board', stats.payout)
    capturePayout(stats, 'combined', stats.payout + stats.slot)
    recordBoard(totals, stats)
    byKind[board.kind] ??= emptyTotals()
    recordBoard(byKind[board.kind], stats)
    assert.ok(reserve >= 0 && reserve <= RESERVE_LIMIT)
  }
  assert.equal(reserve + totals.inserted + totals.overflow, totals.offered)
  assert.equal(balance, startingWallet + totals.slot + totals.payout - totals.spent)
  assert.equal(totals.spent, Object.entries(spinsByStake).reduce((sum, [cost, spins]) => sum + Number(cost) * spins, 0))
  return { sessionSeed, balance, peakBalance, reserve, spins: totals.spins, animationMs: totals.animationMs,
    totals, byKind, batchSizes, spinsByStake, events, payoutUnits }
}

function metrics(totals) {
  const net = totals.slot + totals.payout - totals.spent
  return { ...totals,
    net,
    netPerSpin: totals.spins ? net / totals.spins : null,
    netRoi: totals.spent ? net / totals.spent : null,
    pusherReturnPerCoin: totals.inserted ? totals.payout / totals.inserted : null,
    zeroReturnBatchRate: totals.batches ? 1 - totals.payingBatches / totals.batches : null,
    skippedBoardRate: totals.spins ? totals.skippedBoards / totals.spins : null,
    slotMissRate: totals.spins ? totals.slotMisses / totals.spins : null,
    totalMissRate: totals.spins ? totals.totalMisses / totals.spins : null,
    pusherReturnOnSlotMissRate: totals.slotMisses ? totals.slotMissesWithPusherReturn / totals.slotMisses : null,
    spillPerInsertedCoin: totals.inserted ? totals.spills / totals.inserted : null,
    spillShareOfExits: totals.spills + totals.front ? totals.spills / (totals.spills + totals.front) : null,
    overflowRate: totals.offered ? totals.overflow / totals.offered : null,
    payoutTailRates: Object.fromEntries(PAYOUT_SOURCES.map((source) => {
      const denominator = source === 'batch' ? totals.batches : totals.spins
      return [source, Object.fromEntries(PAYOUT_THRESHOLDS.map((threshold) =>
        [threshold, denominator ? totals[`${source}Over${threshold}`] / denominator : null]))]
    })),
  }
}

function summarize(samples) {
  const total = emptyTotals()
  const byKind = Object.create(null)
  const batchSizes = Object.create(null)
  const spinsByStake = Object.create(null)
  const events = Object.create(null)
  const payoutUnits = Object.create(null)
  for (const sample of samples) {
    recordBoard(total, sample.totals)
    for (const [kind, stats] of Object.entries(sample.byKind)) {
      byKind[kind] ??= emptyTotals()
      recordBoard(byKind[kind], stats)
    }
    addCounts(batchSizes, sample.batchSizes)
    addCounts(spinsByStake, sample.spinsByStake)
    addCounts(events, sample.events)
    addCounts(payoutUnits, sample.payoutUnits)
  }
  return {
    total: metrics(total),
    byKind: Object.fromEntries(Object.entries(byKind).map(([kind, stats]) => [kind, metrics(stats)])),
    batchSizes,
    spinsByStake,
    events,
    payoutUnits,
    spins: percentiles(samples, 'spins'),
    balance: percentiles(samples, 'balance'),
    peakBalance: percentiles(samples, 'peakBalance'),
    endingReserve: percentiles(samples, 'reserve'),
    activeMinutes: percentiles(samples, 'animationMs', 1 / 60000),
    depleted: samples.filter(({ balance }) => balance < STAKE_MIN).length,
    endingAboveStart: samples.filter(({ balance }) => balance > startingWallet).length,
    means: { spins: total.spins / samples.length, activeMinutes: total.animationMs / (samples.length * 60000),
      endingWallet: samples.reduce((sum, { balance }) => sum + balance, 0) / samples.length },
  }
}

function pairedBalance(baseline, candidate, comparisonSeed) {
  const differences = candidate.map(({ sessionSeed, balance }, index) => {
    assert.equal(sessionSeed, baseline[index].sessionSeed)
    return balance - baseline[index].balance
  })
  const mean = differences.reduce((total, difference) => total + difference, 0) / differences.length
  if (differences.length < 2) return { mean, ci95: null }
  const choose = randomStream(comparisonSeed)
  const draws = 2000
  const bootstrapped = Array.from({ length: draws }, () => {
    let total = 0
    for (let index = 0; index < differences.length; index++) {
      total += differences[Math.floor(choose() * differences.length)]
    }
    return total / differences.length
  }).sort((left, right) => left - right)
  return { mean, ci95: [bootstrapped[Math.ceil(draws * 0.025) - 1], bootstrapped[Math.ceil(draws * 0.975) - 1]] }
}

async function probeBoard(board, sizes, idleMs = 0) {
  const pusher = await Pusher.create(board.snapshot)
  try {
    const result = { amount: 0, front: 0, spills: 0, keys: 0, jackpot: false, events: Object.create(null) }
    if (!sizes.length) {
      const exits = []
      for (let elapsed = 0; elapsed < idleMs;) {
        const dt = Math.min(FRAME_MS, idleMs - elapsed)
        exits.push(...pusher.advance(dt))
        elapsed += dt
      }
      return { ...resolvePusherAwards(exits, 0, false, pusher.motion, pusher.boardKind), events: result.events }
    }
    for (const count of sizes) {
      const award = batch(pusher, count, result.keys)
      result.amount += award.amount
      result.front += award.front
      result.spills += award.spills
      result.keys = award.keys
      result.jackpot ||= award.jackpot
      addCounts(result.events, award.events)
    }
    return result
  } finally {
    pusher.destroy()
  }
}

function summarizeProbes(probes) {
  return Object.fromEntries(BOARD_KINDS.map((kind) => {
    const rows = probes.filter((row) => row.kind === kind)
    const samples = rows.length
    const summary = { samples,
      idlePayingBoards: rows.filter(({ outcomes }) => outcomes.idle.amount > 0).length,
      idleSplitPayingBoards: rows.filter(({ outcomes }) => outcomes.idleSplitFive.amount > 0).length,
    }
    for (const name of Object.keys(PROBE_ACTIONS)) {
      const outcomes = rows.map((row) => row.outcomes[name])
      const payingBoards = outcomes.filter(({ amount }) => amount > 0).length
      const events = Object.create(null)
      for (const outcome of outcomes) addCounts(events, outcome.events)
      summary[name] = {
        payingBoards,
        hitRate: samples ? payingBoards / samples : null,
        jackpotBoards: outcomes.filter(({ jackpot }) => jackpot).length,
        payout: outcomes.reduce((sum, { amount }) => sum + amount, 0),
        peakPayout: outcomes.length ? Math.max(...outcomes.map(({ amount }) => amount)) : null,
        payoutTails: Object.fromEntries(PAYOUT_THRESHOLDS.map((threshold) =>
          [threshold, outcomes.filter(({ amount }) => amount > threshold).length])),
        spills: outcomes.reduce((sum, { spills }) => sum + spills, 0),
        events,
      }
    }
    return [kind, summary]
  }))
}

const results = []
for (const phase of phases) {
  const phaseSeed = seed ^ phaseKeys[phase]
  const sampleStream = randomStream(phaseSeed)
  const sessionSeeds = Array.from({ length: sessions }, () => nextSeed(sampleStream))
  const probeStream = randomStream(phaseSeed ^ 0x2c6f215b)
  const probes = []
  for (const kind of BOARD_KINDS) {
    for (let index = 0; index < probeBoards; index++) {
      const boardSeed = nextSeed(probeStream)
      const board = createBoard(boardSeed, kind, legacyPhysics, motion)
      const outcomes = {
        idle: await probeBoard(board, [], settleFor(5)),
        idleSplitFive: await probeBoard(board, [], 5 * settleFor(1)),
      }
      for (const [name, sizes] of Object.entries(PROBE_ACTIONS)) {
        outcomes[name] = await probeBoard(board, sizes)
      }
      probes.push({ boardSeed, kind, outcomes })
    }
  }
  const groups = []
  for (const stake of stakes) {
    const policies = []
    for (const policy of policyNames) {
      const samples = []
      for (const sessionSeed of sessionSeeds) samples.push(await runSession(sessionSeed, stake, policy))
      policies.push({ policy, ...summarize(samples), samples })
    }
    const baseline = policies.find(({ policy }) => policy === 'fixed-1') ?? policies[0]
    for (const policy of policies) {
      policy.pairedEndingBalance = pairedBalance(baseline.samples, policy.samples, phaseSeed ^ 0xde7e44f2)
    }
    groups.push({ stake: walletStake(stake), pairedBaseline: baseline.policy, policies })
  }
  results.push({ phase, sessionSeeds, probes, probeSummary: summarizeProbes(probes), groups })
}

process.stdout.write(`${JSON.stringify({
  seed, sessions, maxSpins, probeBoardsPerKind: probeBoards, startingBalance: startingWallet,
  startingReserve: 0, reserveLimit: RESERVE_LIMIT, walletStakes: WALLET_STAKES, legacyPhysics, motion, frameHz: 1000 / FRAME_MS,
  payoutRules: pusherAwardRules(motion),
  towerPayoutRules: pusherAwardRules(motion, 'tower'),
  insertSettleMs: Object.fromEntries([1, 3, 5, 10, 20].map((count) => [count, settleFor(count)])),
  results,
}, null, 2)}\n`)
