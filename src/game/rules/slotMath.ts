export type Stake = 1 | 2 | 3
export type SlotSymbol = 'cherry' | 'seven' | 'gem' | 'plum' | 'bell' | 'citrus' | 'bar'
export type SlotStops = readonly [number, number, number]

export interface SlotResult {
  grid: SlotSymbol[][]
  win: number
  winLines: number[]
  extra: number
  dropCount: number
  tier: number
}

export const STAKES = [1, 2, 3] as const
export const WALLET_STAKES = [10, 20, 30] as const
export const STAKE_UNIT = WALLET_STAKES[0]
export const STAKE_MIN = STAKE_UNIT
export const STARTING_BALANCE = 480
export const MAX_DROP = 20

export function walletStake(level: Stake): number {
  return WALLET_STAKES[level - 1]
}

export function affordableStake(balance: number, requested: Stake): Stake | undefined {
  const level = Math.min(requested, Math.floor(balance / STAKE_UNIT))
  return level >= 1 ? level as Stake : undefined
}

// Each entry holds the row indices for columns 0, 1 and 2.
export const SLOT_LINES = [
  [0, 0, 0],
  [1, 1, 1],
  [2, 2, 2],
  [0, 1, 2],
  [2, 1, 0],
] as const

export const SLOT_PAYTABLE = {
  cherry: 1,
  citrus: 3,
  plum: 4,
  bell: 7,
  gem: 12,
  bar: 17,
  seven: 25,
} as const satisfies Readonly<Record<SlotSymbol, number>>

export const SLOT_REELS = [
  [
    'cherry', 'citrus', 'citrus', 'cherry', 'gem', 'plum', 'bar', 'citrus',
    'cherry', 'cherry', 'seven', 'cherry', 'citrus', 'plum', 'citrus', 'cherry',
    'cherry', 'citrus', 'bell', 'cherry', 'cherry', 'seven', 'gem', 'bell',
    'plum', 'bell', 'plum', 'bell', 'citrus', 'cherry', 'plum', 'cherry',
  ],
  [
    'citrus', 'seven', 'plum', 'citrus', 'gem', 'citrus', 'cherry', 'bell',
    'bell', 'citrus', 'cherry', 'cherry', 'cherry', 'gem', 'cherry', 'seven',
    'citrus', 'plum', 'bar', 'plum', 'bell', 'cherry', 'cherry', 'cherry',
    'bell', 'citrus', 'plum', 'cherry', 'citrus', 'citrus', 'cherry', 'plum',
  ],
  [
    'plum', 'bell', 'citrus', 'citrus', 'cherry', 'citrus', 'plum', 'cherry',
    'citrus', 'citrus', 'cherry', 'bell', 'gem', 'seven', 'citrus', 'citrus',
    'cherry', 'plum', 'bell', 'cherry', 'cherry', 'cherry', 'bell', 'citrus',
    'cherry', 'plum', 'bar', 'plum', 'bar', 'cherry', 'gem', 'seven',
  ],
] as const satisfies readonly [readonly SlotSymbol[], readonly SlotSymbol[], readonly SlotSymbol[]]

// Thresholds compare the total line award per coin staked.
export const SLOT_DROP_TIERS = [
  { minBaseWin: 0, extra: 0 },
  { minBaseWin: 1, extra: 1 },
  { minBaseWin: 2, extra: 2 },
  { minBaseWin: 3, extra: 3 },
  { minBaseWin: 4, extra: 4 },
  { minBaseWin: 5, extra: 5 },
  { minBaseWin: 6, extra: 6 },
  { minBaseWin: 8, extra: 7 },
  { minBaseWin: 9, extra: 8 },
  { minBaseWin: 10, extra: 9 },
  { minBaseWin: 12, extra: 11 },
  { minBaseWin: 13, extra: 13 },
  { minBaseWin: 16, extra: 16 },
  { minBaseWin: 25, extra: 19 },
] as const

export function resolveSlot(stops: SlotStops, stake: Stake): SlotResult {
  const grid = Array.from({ length: 3 }, (_, row) =>
    SLOT_REELS.map((reel, column) => reel[(stops[column] + row) % reel.length]),
  )
  const winLines: number[] = []
  let baseWin = 0

  SLOT_LINES.forEach(([first, second, third], lineIndex) => {
    const symbol = grid[first][0]
    if (symbol === grid[second][1] && symbol === grid[third][2]) {
      baseWin += SLOT_PAYTABLE[symbol]
      winLines.push(lineIndex)
    }
  })

  let tier = SLOT_DROP_TIERS.length - 1
  while (baseWin < SLOT_DROP_TIERS[tier].minBaseWin) tier--
  const extra = Math.min(SLOT_DROP_TIERS[tier].extra, MAX_DROP - stake)

  return { grid, win: baseWin * walletStake(stake), winLines, extra, dropCount: stake + extra, tier }
}

export function spinSlot(stake: Stake, random: () => number): SlotResult {
  return resolveSlot([
    Math.floor(random() * SLOT_REELS[0].length),
    Math.floor(random() * SLOT_REELS[1].length),
    Math.floor(random() * SLOT_REELS[2].length),
  ], stake)
}
