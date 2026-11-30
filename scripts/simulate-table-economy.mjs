import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import {
  COVER_MAX_CARRY_MS,
  COVER_REPEAT_MS,
  advanceCoveredClock,
  carryCoveredTime,
} from '../src/game/physics/coveredClock.ts'
import { COVER_TICK_MS, Pusher } from '../src/game/physics/pusher.ts'
import { advancePusherTurn, settleAt } from '../src/game/physics/pusherTurn.ts'
import { CLOSE_MS, revealAt } from '../src/game/session/roundTiming.ts'
import { SLOT_PAYTABLE, STAKE_UNIT, STARTING_BALANCE, spinSlot } from '../src/game/rules/slotMath.ts'
import { DEFAULT_SEED, STAKE_PROFILES, percentiles, pickStake, randomStream, readInteger } from './economy-sampling.mjs'

const FRAME_MS = 1000 / 60
const LEGACY_BALANCE = STARTING_BALANCE / STAKE_UNIT
const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: String(DEFAULT_SEED) },
    sessions: { type: 'string', default: '8' },
    'max-spins': { type: 'string', default: '100' },
    profile: { type: 'string', multiple: true, default: ['stake-1', 'mixed', 'stake-3'] },
    'vary-bed': { type: 'boolean', default: false },
    'idle-min-ms': { type: 'string', default: '300' },
    'idle-max-ms': { type: 'string', default: '2000' },
    'covered-ms': { type: 'string', default: String(COVER_TICK_MS) },
    'repeat-covered-ms': { type: 'string', default: String(COVER_REPEAT_MS) },
    'max-covered-carry-ms': { type: 'string', default: String(COVER_MAX_CARRY_MS) },
    'opening-spins': { type: 'string', default: '20' },
  },
})

const seed = readInteger(values.seed, 'seed', 0, 0xffffffff)
const sessionCount = readInteger(values.sessions, 'sessions', 1, 1000)
const maxSpins = readInteger(values['max-spins'], 'max-spins', 1, 10000)
const minIdleMs = readInteger(values['idle-min-ms'], 'idle-min-ms', 0, 120000)
const maxIdleMs = readInteger(values['idle-max-ms'], 'idle-max-ms', minIdleMs, 120000)
const coveredMs = readInteger(values['covered-ms'], 'covered-ms', 1, 120000)
const repeatCoveredMs = readInteger(values['repeat-covered-ms'], 'repeat-covered-ms', 1, 120000)
const maxCoveredCarryMs = readInteger(values['max-covered-carry-ms'], 'max-covered-carry-ms', 0, Number.MAX_SAFE_INTEGER)
const openingSpins = readInteger(values['opening-spins'], 'opening-spins', 1, 10000)
const profiles = values.profile.map((name) => {
  const policy = STAKE_PROFILES.find(({ profile }) => profile === name)
  if (!policy) throw new RangeError(`Unknown stake profile: ${name}`)
  return policy
})

function emptyTotals() {
  return {
    spins: 0, spent: 0, slotReward: 0, dropped: 0,
    collected: 0, collectedOpening: 0, collectedPlayer: 0, collectedCovered: 0,
    spilled: 0, coveredAdded: 0, coveredRemoved: 0, coveredTurns: 0,
    reserveTurns: 0, payoutSpins: 0, oneCoinSpins: 0, oneCoinPayoutSpins: 0, jackpots: 0,
  }
}

async function runTable(weights, sessionSeed) {
  const chooseStake = randomStream(sessionSeed ^ 0x46bc376b)
  const chooseStops = randomStream(sessionSeed ^ 0xc450f209)
  const chooseIdle = randomStream(sessionSeed ^ 0xc37f2b4c)
  const tableSeed = values['vary-bed']
    ? Math.floor(randomStream(sessionSeed ^ 0xa4d70ef1)() * 2 ** 32)
    : undefined
  const pusher = await Pusher.create(undefined, tableSeed)
  const openingCoins = new Set(pusher.coins.map(({ id }) => id))
  const playerCoins = new Set()
  const early = emptyTotals()
  const later = emptyTotals()
  let balance = LEGACY_BALANCE
  let tableTimeMs = 0
  let closedMs = 0
  let largestCollection = 0
  let largestOneCoinCollection = 0

  try {
    for (let spin = 0; spin < maxSpins && balance > 0; spin++) {
      const totals = spin < openingSpins ? early : later
      const stake = pickStake(weights, balance, chooseStake())
      const result = spinSlot(stake, chooseStops)
      const idleMs = minIdleMs + (maxIdleMs - minIdleMs) * chooseIdle()

      const coveredTime = idleMs + revealAt(result.dropCount)
      tableTimeMs += coveredTime
      const clock = advanceCoveredClock(closedMs, false, coveredTime, coveredMs, repeatCoveredMs)
      for (let batch = 0; batch < clock.batches; batch++) updateCovered(pusher, totals)
      closedMs = carryCoveredTime(clock.elapsed, clock.hasTurnover, maxCoveredCarryMs)
      if (!pusher.canPlanRelease(result.dropCount)) {
        totals.reserveTurns++
        updateCovered(pusher, totals)
      }
      const slots = pusher.planRelease(result.dropCount)
      pusher.canonicalizeTurnStart()
      for (const { id } of slots) playerCoins.add(id)
      const progress = { slots, elapsed: 0, landed: 0, recovered: 0 }
      const operationMs = settleAt(slots.length) + CLOSE_MS
      while (progress.elapsed < operationMs) {
        const { exits } = advancePusherTurn(pusher, progress, Math.min(FRAME_MS, operationMs - progress.elapsed))
        for (const { kind, id } of exits) {
          if (kind === 'spill') totals.spilled++
          if (kind !== 'player') continue
          if (openingCoins.has(id)) totals.collectedOpening++
          else if (playerCoins.has(id)) totals.collectedPlayer++
          else totals.collectedCovered++
        }
      }

      assert.equal(progress.landed, slots.length)
      const collected = progress.recovered
      const legacySlotWin = result.win / STAKE_UNIT
      balance += legacySlotWin + collected - stake
      tableTimeMs += operationMs
      totals.spins++
      totals.spent += stake
      totals.slotReward += legacySlotWin
      totals.dropped += progress.landed
      totals.collected += collected
      totals.payoutSpins += Number(collected > 0)
      totals.jackpots += Number(result.dropCount === 20)
      largestCollection = Math.max(largestCollection, collected)
      if (result.dropCount === 1) {
        totals.oneCoinSpins++
        totals.oneCoinPayoutSpins += Number(collected > 0)
        largestOneCoinCollection = Math.max(largestOneCoinCollection, collected)
      }
    }

    const endingBoard = pusher.coins.length
    const total = combine([early, later])
    assert.equal(total.collected, total.collectedOpening + total.collectedPlayer + total.collectedCovered)
    assert.equal(endingBoard, openingCoins.size + total.dropped + total.coveredAdded - total.coveredRemoved - total.collected - total.spilled)

    return {
      sessionSeed, tableSeed: tableSeed ?? null, openingBoard: openingCoins.size, endingBoard, balance, tableTimeMs,
      spins: total.spins, largestCollection, largestOneCoinCollection, early, later,
    }
  } finally {
    pusher.destroy()
  }
}

function updateCovered(pusher, totals) {
  const turn = pusher.applyCoveredTurn()
  totals.coveredTurns++
  totals.coveredAdded += turn.added
  totals.coveredRemoved += turn.removed
}

function combine(totals) {
  const combined = emptyTotals()
  for (const row of totals) {
    for (const key of Object.keys(combined)) combined[key] += row[key]
  }
  return combined
}

function summarize(totals) {
  const { collected, spent, dropped, slotReward, spins, payoutSpins } = totals
  return {
    ...totals,
    frontPerPlayerDrop: dropped ? collected / dropped : null,
    slotWalletReturnPerStake: spent ? slotReward / spent : null,
    combinedWalletReturnPerStake: spent ? (slotReward + collected) / spent : null,
    frontHitRate: spins ? payoutSpins / spins : null,
    oneCoinFrontHitRate: totals.oneCoinSpins ? totals.oneCoinPayoutSpins / totals.oneCoinSpins : null,
  }
}

const results = []
for (const policy of profiles) {
  const samples = []
  for (let index = 0; index < sessionCount; index++) {
    const sessionSeed = (seed + Math.imul(index, 0x9e3779b9)) >>> 0
    samples.push(await runTable(policy.weights, sessionSeed))
  }
  const early = combine(samples.map((row) => row.early))
  const later = combine(samples.map((row) => row.later))
  const total = combine([early, later])
  results.push({
    ...policy,
    early: summarize(early),
    later: summarize(later),
    total: summarize(total),
    minutes: percentiles(samples, 'tableTimeMs', 1 / 60000),
    playedSpins: percentiles(samples, 'spins'),
    wallet: percentiles(samples, 'balance'),
    endingBoard: {
      mean: samples.reduce((sum, row) => sum + row.endingBoard, 0) / sessionCount,
      ...percentiles(samples, 'endingBoard'),
    },
    largestOneCoinCollection: total.oneCoinSpins
      ? Math.max(...samples.map((sample) => sample.largestOneCoinCollection))
      : null,
    depleted: samples.filter(({ balance }) => balance === 0).length,
    samples,
  })
}

process.stdout.write(JSON.stringify({
  model: 'legacy-covered-table', seed, sessionsPerProfile: sessionCount, maxSpins, startingWallet: LEGACY_BALANCE,
  slotPaytable: SLOT_PAYTABLE,
  frameHz: 1000 / FRAME_MS, idleMs: [minIdleMs, maxIdleMs], openingSpins,
  coveredMs, repeatCoveredMs, maxCoveredCarryMs,
  variedOpeningBed: values['vary-bed'],
  results,
}, null, 2) + '\n')
