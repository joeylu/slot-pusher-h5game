import { COIN_INTERVAL_MS, FALL_MS, OPEN_MS } from '../session/roundTiming.ts';

export const MAX_ADVANCE_MS = 100;
export const PUSH_AFTER_DROP_MS = 2200;
export const COVER_TICK_MS = 2350;
export const INSERT_FALL_MS = 300;
export const PARK_FORWARD_MOTION = 'park-forward-v1';
export const SUPPORTED_LIP_MOTION = 'supported-lip-v1';
export type PusherMotion = typeof PARK_FORWARD_MOTION | typeof SUPPORTED_LIP_MOTION;

export const BOARD_BACK = 0.29;
export const BOARD_TRAVEL = 0.55;
export const LIP_TRAVEL = 0.88;
export const TICK_RATE = 60;
export const STEP_MS = 1000 / TICK_RATE;
export const STROKE_TICKS = 132;
const RETRACT_TICKS = 15;
const DROP_PAUSE_TICKS = 4;
const ADVANCE_TICKS = 50;
const SETTLE_TICKS = 10;
const LIP_RETRACT_TICKS = 17;
const LIP_DROP_PAUSE_TICKS = 8;
const LIP_ADVANCE_TICKS = 92;
const LIP_SETTLE_TICKS = 24;
const INSERT_INTERVAL_MS = 48;
const LIP_INSERT_INTERVAL_MS = 60;
const LIP_INSERT_FALL_MS = 430;
const INSERT_PUSH_BASE_MS = 620;
const INSERT_PUSH_PER_COIN_MS = 64;

export function landsAt(index: number): number {
  return OPEN_MS + FALL_MS + index * COIN_INTERVAL_MS;
}

export function settleAt(dropCount: number): number {
  return landsAt(dropCount - 1) + PUSH_AFTER_DROP_MS;
}

export function insertFallMs(motion?: PusherMotion): number {
  return motion === SUPPORTED_LIP_MOTION ? LIP_INSERT_FALL_MS : INSERT_FALL_MS;
}

export function insertLandsAt(index: number, motion?: PusherMotion): number {
  const interval = motion === SUPPORTED_LIP_MOTION ? LIP_INSERT_INTERVAL_MS : INSERT_INTERVAL_MS;
  return insertFallMs(motion) + index * interval;
}

function advanceStartTick(count: number, motion?: PusherMotion): number {
  const pause = motion === SUPPORTED_LIP_MOTION ? LIP_DROP_PAUSE_TICKS : DROP_PAUSE_TICKS;
  return Math.ceil(insertLandsAt(count - 1, motion) / STEP_MS) + pause;
}

export function parkedSettleTick(count: number, motion?: PusherMotion): number {
  const lip = motion === SUPPORTED_LIP_MOTION;
  return advanceStartTick(count, motion) + (lip ? LIP_ADVANCE_TICKS + LIP_SETTLE_TICKS : ADVANCE_TICKS + SETTLE_TICKS);
}

export function parkedInsertSettleAt(count: number, motion?: PusherMotion): number {
  return parkedSettleTick(count, motion) * STEP_MS;
}

export function insertSettleAt(dropCount: number, motion?: PusherMotion): number {
  if (motion) return parkedInsertSettleAt(dropCount, motion);
  return insertLandsAt(dropCount - 1) + INSERT_PUSH_BASE_MS + INSERT_PUSH_PER_COIN_MS * dropCount;
}

export function plateFront(phase: number, motion?: PusherMotion, motorCoins = 0): number {
  if (motion) {
    const lip = motion === SUPPORTED_LIP_MOTION;
    const travel = lip ? LIP_TRAVEL : BOARD_TRAVEL;
    if (motorCoins === 0) return BOARD_BACK + travel;
    const retract = lip ? LIP_RETRACT_TICKS : RETRACT_TICKS;
    const advance = lip ? LIP_ADVANCE_TICKS : ADVANCE_TICKS;
    const stroke = phase < retract ? 1 - phase / retract
      : Math.max(0, Math.min(1, (phase - advanceStartTick(motorCoins, motion)) / advance));
    const eased = stroke * stroke * (3 - 2 * stroke);
    return BOARD_BACK + travel * eased;
  }
  const progress = (1 - Math.cos((phase / STROKE_TICKS) * Math.PI * 2)) / 2;
  return BOARD_BACK + BOARD_TRAVEL * progress;
}
