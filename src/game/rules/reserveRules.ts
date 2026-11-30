import type { PusherExit } from '../physics/pusherState.ts';
import { SUPPORTED_LIP_MOTION, type PusherMotion } from '../physics/pusherTiming.ts';
import type { BoardKind } from '../physics/boardLayouts.ts';
import { STAKE_UNIT } from './slotMath.ts';

export const RESERVE_LIMIT = 20;
export const KEY_PAIR_AWARD = 18;
export const FRONT_COIN_AWARD = 2;
export const CHIP_AWARD_FACTOR = 2;
export const TOWER_AWARD_FACTOR = 5;
const COMMON_TOWER_VALUE = 6;

const classicAwards = {
  frontCoin: FRONT_COIN_AWARD, chipAndBallFactor: CHIP_AWARD_FACTOR,
  towerFactor: TOWER_AWARD_FACTOR, commonTowerFactor: TOWER_AWARD_FACTOR, keyPair: KEY_PAIR_AWARD,
} as const;
const supportedLipAwards = { ...classicAwards, frontCoin: 7, chipAndBallFactor: 4 } as const;
const supportedTowerAwards = { ...classicAwards, frontCoin: 1, commonTowerFactor: 3 } as const;

export function pusherAwardRules(motion?: PusherMotion, boardKind?: BoardKind) {
  if (motion !== SUPPORTED_LIP_MOTION) return classicAwards;
  return boardKind === 'tower' ? supportedTowerAwards : supportedLipAwards;
}

export function creditReserve(current: number, incoming: number) {
  const added = Math.min(incoming, RESERVE_LIMIT - current);
  return { reserve: current + added, added, overflow: incoming - added };
}

export function resolvePusherAwards(exits: readonly PusherExit[], keys: number, legacy = false,
  motion?: PusherMotion, boardKind?: BoardKind) {
  const rules = pusherAwardRules(motion, boardKind);
  let amount = 0;
  let front = 0;
  let coins = 0;
  let spills = 0;
  let jackpot = false;

  for (const exit of exits) {
    if (exit.kind === 'spill') {
      spills++;
      continue;
    }
    if (exit.kind !== 'player') continue;
    front++;
    if (!exit.piece || exit.piece === 'coin') coins++;
    if (exit.piece === 'key') {
      if (keys >= 2) continue;
      keys++;
      if (keys === 2) {
        amount += legacy ? 12 * STAKE_UNIT : rules.keyPair;
        jackpot = true;
      }
    } else {
      if (legacy) amount += (exit.value ?? 1) * STAKE_UNIT;
      else if (exit.piece === 'tower') {
        const factor = exit.value === COMMON_TOWER_VALUE ? rules.commonTowerFactor : rules.towerFactor;
        amount += (exit.value ?? 1) * factor;
      } else amount += exit.value === undefined ? rules.frontCoin : exit.value * rules.chipAndBallFactor;
      if (exit.piece === 'tower') jackpot = true;
    }
  }

  return { amount, keys, spills, front, coins, jackpot };
}

export type PushAwards = ReturnType<typeof resolvePusherAwards>;
