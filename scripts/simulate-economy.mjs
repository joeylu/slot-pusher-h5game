import { parseArgs } from 'node:util'
import {
  MAX_DROP,
  SLOT_DROP_TIERS,
  SLOT_LINES,
  SLOT_REELS,
  STAKE_UNIT,
  STARTING_BALANCE,
  STAKES,
  resolveSlot,
} from '../src/game/rules/slotMath.ts'
import { DEFAULT_SEED, STAKE_PROFILES, percentiles, pickStake, randomStream, readInteger } from './economy-sampling.mjs'

const SECONDS_PER_CYCLE = 6.6
const MAX_RECOVERY_DELAY = 4
const RECOVERY_RATES = [0.15, 0.2, 0.25, 0.3, 0.35]

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: String(DEFAULT_SEED) },
    sessions: { type: 'string', default: '10000' },
    'max-spins': { type: 'string', default: '160' },
    'starting-coins': { type: 'string', default: String(STARTING_BALANCE / STAKE_UNIT) },
  },
})

const seed = readInteger(values.seed, 'seed', 0, 0xffffffff)
const sessions = readInteger(values.sessions, 'sessions', 1, 1000000)
const maxSpins = readInteger(values['max-spins'], 'max-spins', 1, 10000)
const startingCoins = readInteger(values['starting-coins'], 'starting-coins', 1, Number.MAX_SAFE_INTEGER)

function increment(counts, key) {
  counts[key] = (counts[key] ?? 0) + 1
}

function enumerate(stake) {
  const outcomes = []
  const awards = {}
  const drops = Array(MAX_DROP + 1).fill(0)
  const tiers = Array(SLOT_DROP_TIERS.length).fill(0)
  let totalWalletAward = 0
  let totalDropped = 0
  let sevenOutcomes = 0
  let multipleLineOutcomes = 0

  for (let first = 0; first < SLOT_REELS[0].length; first++) {
    for (let second = 0; second < SLOT_REELS[1].length; second++) {
      for (let third = 0; third < SLOT_REELS[2].length; third++) {
        const result = resolveSlot([first, second, third], stake)
        const { grid, winLines, dropCount, tier } = result
        const win = result.win / STAKE_UNIT
        outcomes.push({ win, dropCount, tier })
        increment(awards, win)
        drops[dropCount]++
        tiers[tier]++
        totalWalletAward += win
        totalDropped += dropCount
        if (winLines.length > 1) multipleLineOutcomes++
        if (winLines.some((index) => grid[SLOT_LINES[index][0]][0] === 'seven')) {
          sevenOutcomes++
        }
      }
    }
  }

  const combinations = outcomes.length
  return {
    outcomes,
    report: {
      stake,
      combinations,
      walletReturnPerStake: totalWalletAward / (stake * combinations),
      hitRate: (combinations - awards[0]) / combinations,
      multiLineRate: multipleLineOutcomes / combinations,
      distinctPositiveAwards: Object.keys(awards).length - 1,
      maxAward: Math.max(...Object.keys(awards).map(Number)),
      sevenOutcomes,
      sevenRate: sevenOutcomes / combinations,
      maxDropOutcomes: drops[MAX_DROP],
      meanDrop: totalDropped / combinations,
      awards,
      drops: Object.fromEntries(drops.flatMap((count, drop) => (count ? [[drop, count]] : []))),
      tiers,
    },
  }
}

function measureSession(outcomes, weights, recoveryRate, sessionSeed) {
  const pick = randomStream(sessionSeed ^ 0x78f921ab)
  const spin = randomStream(sessionSeed ^ 0x506da497)
  const recover = randomStream(sessionSeed ^ 0x899bcc33)
  const delay = randomStream(sessionSeed ^ 0x1b765bed)
  const calendar = Array(MAX_RECOVERY_DELAY + 1).fill(0)

  let balance = startingCoins
  let spins = 0
  let cycle = 0
  let spent = 0
  let slotCredit = 0
  let pusherCredit = 0
  let dropped = 0
  let dryStreak = 0
  let longestDryStreak = 0
  let bursts = 0

  while (spins < maxSpins) {
    const day = cycle % calendar.length
    balance += calendar[day]
    pusherCredit += calendar[day]
    calendar[day] = 0

    if (balance > 0) {
      const stake = pickStake(weights, balance, pick())
      const options = outcomes[stake - 1]
      const { win, dropCount, tier } = options[Math.floor(spin() * options.length)]

      spins++
      balance += win - stake
      spent += stake
      slotCredit += win
      dropped += dropCount
      if (dropCount === MAX_DROP) bursts++

      dryStreak = tier === 0 ? dryStreak + 1 : 0
      longestDryStreak = Math.max(longestDryStreak, dryStreak)

      for (let coin = 0; coin < dropCount; coin++) {
        if (recover() < recoveryRate) {
          const lag = 1 + Math.floor(delay() * MAX_RECOVERY_DELAY)
          calendar[(cycle + lag) % calendar.length]++
        }
      }
    } else if (!calendar.some(Boolean)) {
      break
    }

    cycle++
  }

  return { spins, cycle, balance, spent, dropped, slotCredit, pusherCredit, longestDryStreak, bursts }
}

function sessionReport(outcomes, policy, recoveryRate) {
  const data = Array.from({ length: sessions }, (_, index) =>
    measureSession(outcomes, policy.weights, recoveryRate, (seed + Math.imul(index, 0x9e3779b9)) >>> 0),
  )
  const total = (property) => data.reduce((sum, item) => sum + item[property], 0)
  const ratio = (property, denominator) => total(property) / total(denominator)
  const frequency = (match) => data.filter(match).length / sessions

  return {
    ...policy,
    recoveryRate,
    playedSpins: percentiles(data, 'spins'),
    minutes: percentiles(data, 'cycle', SECONDS_PER_CYCLE / 60),
    wallet: percentiles(data, 'balance'),
    longestDryStreak: percentiles(data, 'longestDryStreak'),
    rateOutBefore40Spins: frequency(({ spins }) => spins < maxSpins && spins < 40),
    rateOutBefore80Spins: frequency(({ spins }) => spins < maxSpins && spins < 80),
    rateReachingSpinLimit: frequency(({ spins }) => spins === maxSpins),
    rateWith20CoinBurst: frequency(({ bursts }) => bursts > 0),
    slotWalletReturnPerStake: ratio('slotCredit', 'spent'),
    pusherWalletReturnPerStake: ratio('pusherCredit', 'spent'),
    combinedWalletReturnPerStake: (total('slotCredit') + total('pusherCredit')) / total('spent'),
    meanCoinsDroppedPerSpin: ratio('dropped', 'spins'),
  }
}

const enumerated = STAKES.map(enumerate)
const outcomes = enumerated.map(({ outcomes }) => outcomes)
const exact = enumerated.map(({ report }) => report)
const combined = RECOVERY_RATES.flatMap((recoveryRate) =>
  STAKE_PROFILES.map((policy) => sessionReport(outcomes, policy, recoveryRate)),
)

process.stdout.write(JSON.stringify({
  seed,
  sessionsPerScenario: sessions,
  maxSpins,
  startingWallet: startingCoins,
  assumedSecondsPerCycle: SECONDS_PER_CYCLE,
  modeledRecoveryDelayCycles: [1, MAX_RECOVERY_DELAY],
  pusherModel: 'Independent per-coin recovery with a uniform delay. This is a sensitivity model rather than a physics run. There are no opening-bank returns or claims after the spin limit.',
  exact,
  combined,
}, null, 2) + '\n')
