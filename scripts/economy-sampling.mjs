const UINT32_RANGE = 2 ** 32

export const DEFAULT_SEED = 0x20261127

export const STAKE_PROFILES = [
  { profile: 'stake-1', weights: [1, 0, 0] },
  { profile: 'mostly-low', weights: [0.65, 0.25, 0.10] },
  { profile: 'mixed', weights: [0.25, 0.50, 0.25] },
  { profile: 'mostly-high', weights: [0.10, 0.20, 0.70] },
  { profile: 'stake-3', weights: [0, 0, 1] },
]

export function readInteger(value, name, minimum, maximum) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < minimum || number > maximum) {
    throw new RangeError(`--${name} must be an integer from ${minimum} through ${maximum}`)
  }
  return number
}

export function randomStream(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x9e3779b9) >>> 0
    let mixed = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    mixed = Math.imul(mixed ^ (mixed >>> 15), 0x735a2d97)
    return ((mixed ^ (mixed >>> 15)) >>> 0) / UINT32_RANGE
  }
}

export function pickStake(weights, wallet, unitRandom) {
  let chosen = 3
  if (unitRandom < weights[0]) chosen = 1
  else if (unitRandom < weights[0] + weights[1]) chosen = 2
  return Math.min(wallet, chosen)
}

export function percentiles(data, property, scale = 1) {
  const sorted = data.map((row) => row[property]).sort((a, b) => a - b)
  return Object.fromEntries([10, 50, 90].map((percentile) => {
    const index = Math.ceil(sorted.length * percentile / 100) - 1
    return ['p' + percentile, sorted[index] * scale]
  }))
}
