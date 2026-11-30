import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_DROP,
  SLOT_DROP_TIERS,
  SLOT_LINES,
  SLOT_PAYTABLE,
  SLOT_REELS,
  STAKE_MIN,
  STAKE_UNIT,
  STAKES,
  WALLET_STAKES,
  affordableStake,
  resolveSlot,
  spinSlot,
  walletStake,
} from '../src/game/rules/slotMath.ts'

test('resolves independent wrapped stops into row-major cells', () => {
  const randomSamples = [31.5 / 32, 0.5 / 32, 4.5 / 32]
  const result = spinSlot(3, () => randomSamples.shift())
  assert.deepEqual(randomSamples, [])
  assert.deepEqual(result, {
    grid: [
      ['cherry', 'citrus', 'cherry'],
      ['cherry', 'seven', 'citrus'],
      ['citrus', 'plum', 'plum'],
    ],
    win: 0,
    winLines: [],
    extra: 0,
    dropCount: 3,
    tier: 0,
  })
})

test('adds matching lines, scales the wallet award, and caps the 777 drop', () => {
  for (const stake of STAKES) {
    const result = resolveSlot([10, 1, 13], stake)
    assert.deepEqual(result.winLines, [0, 2])
    assert.equal(result.win, (SLOT_PAYTABLE.seven + SLOT_PAYTABLE.citrus) * walletStake(stake))
    assert.equal(result.extra, MAX_DROP - stake)
    assert.equal(result.dropCount, MAX_DROP)
    assert.equal(result.tier, 13)
  }
})

test('only the three exact wallet stakes are affordable', () => {
  assert.deepEqual(WALLET_STAKES, [10, 20, 30])
  assert.equal(STAKE_MIN, 10)
  assert.deepEqual(STAKES.map(walletStake), WALLET_STAKES)
  for (const [balance, requested, expected] of [
    [0, 3, undefined], [9, 1, undefined], [10, 3, 1], [19, 2, 1], [20, 3, 2],
    [25, 3, 2], [30, 3, 3], [60, 1, 1], [60, 2, 2],
  ]) {
    assert.equal(affordableStake(balance, requested), expected)
  }
})

test('each stake reaches all increasing reserve tiers without converting wallet cost to reserve', () => {
  const tierDrops = STAKES.map(() => Array.from({ length: SLOT_DROP_TIERS.length }, () => new Set()))
  let unitAwardTotal = 0

  for (let first = 0; first < SLOT_REELS[0].length; first++) {
    for (let second = 0; second < SLOT_REELS[1].length; second++) {
      for (let third = 0; third < SLOT_REELS[2].length; third++) {
        const stops = [first, second, third]
        const base = resolveSlot(stops, 1)
        unitAwardTotal += base.win

        for (const stake of STAKES) {
          const result = stake === 1 ? base : resolveSlot(stops, stake)
          assert.equal(result.win, base.win * stake)
          assert.equal(result.tier, base.tier)
          assert.equal(result.dropCount, stake + result.extra)
          assert.equal(result.tier === 0, result.win === 0)
          assert.equal(result.extra === 0, result.win === 0)
          const seven = result.winLines.some((index) => result.grid[SLOT_LINES[index][0]][0] === 'seven')
          assert.equal(result.dropCount === MAX_DROP, seven)
          tierDrops[stake - 1][result.tier].add(result.dropCount)
        }
      }
    }
  }

  for (const drops of tierDrops) {
    assert.ok(drops.every((group) => group.size === 1))
    const counts = drops.map((group) => [...group][0])
    assert.equal(counts.length, 14)
    assert.ok(counts.every((count, index) => index === 0 || count > counts[index - 1]))
    assert.equal(counts.at(-1), MAX_DROP)
  }

  // A payline always samples one position from each independent strip.
  let oneLineAwardTotal = 0
  for (const [symbol, award] of Object.entries(SLOT_PAYTABLE)) {
    const counts = SLOT_REELS.map((reel) => reel.filter((entry) => entry === symbol).length)
    oneLineAwardTotal += award * counts[0] * counts[1] * counts[2]
  }
  assert.equal(unitAwardTotal, STAKE_UNIT * SLOT_LINES.length * oneLineAwardTotal)
})
