import type { Pusher } from './pusher.ts';
import type { PusherExit } from './pusherState.ts';
import { MAX_ADVANCE_MS } from './pusherTiming.ts';

export type CabinetNudgeGrade = 'light' | 'medium' | 'strong';

const TAP_WINDOW_MS = 1000;
export const CABINET_NUDGE_SETTLE_MS = 600;
export const CABINET_STRONG_SHAKE_MS = 2000;
export const CABINET_NUDGE_MOTION = 'pulse-v1';
export const CABINET_STRONG_PULSE_TIMES = [0, 400, 800, 1200] as const;

export function advanceCabinetNudge(
  pusher: Pusher, elapsed: number, dt: number, seed: number, x: number,
  motion?: typeof CABINET_NUDGE_MOTION,
): PusherExit[] {
  const end = Math.min(motion ? CABINET_STRONG_SHAKE_MS : CABINET_NUDGE_SETTLE_MS, elapsed + dt);
  if (!(end > elapsed)) return [];

  const exits: PusherExit[] = [];
  let cursor = elapsed;
  function advanceTo(time: number) {
    while (cursor < time) {
      const next = Math.min(time, cursor + MAX_ADVANCE_MS);
      exits.push(...pusher.advance(next - cursor));
      cursor = next;
    }
  }

  if (motion) {
    for (const [pulse, at] of CABINET_STRONG_PULSE_TIMES.entries()) {
      // A pulse on a frame boundary belongs to the next frame, before its first step.
      if (at < elapsed || at >= end) continue;
      advanceTo(at);
      pusher.nudge(seed, x, pulse);
    }
  } else if (elapsed === 0) {
    pusher.nudge(seed, x);
  }
  advanceTo(end);
  return exits;
}

export function createCabinetNudgeInput() {
  let startedAt: number | undefined;
  let firstTaps = 0;
  let secondTaps = 0;

  function reset(): void {
    startedAt = undefined;
    firstTaps = 0;
    secondTaps = 0;
  }

  function tap(nowMs: number): CabinetNudgeGrade {
    if (startedAt === undefined || nowMs - startedAt >= 2 * TAP_WINDOW_MS) {
      reset();
      startedAt = nowMs;
    }
    if (nowMs - startedAt < TAP_WINDOW_MS) {
      firstTaps += 1;
      return firstTaps === 3 ? 'medium' : 'light';
    }
    secondTaps += 1;
    if (firstTaps >= 4 && secondTaps === 4) {
      reset();
      return 'strong';
    }
    return secondTaps === 3 ? 'medium' : 'light';
  }

  return { tap, reset };
}

function mixSeed(value: number): number {
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return (value ^ (value >>> 15)) >>> 0;
}

export function drawCabinetNudge(roundSeed: number, attempt: number): { caught: boolean; impulseSeed: number } {
  // Keep penalty draws independent of both the impulse selection and the board RNG.
  const attemptSeed = roundSeed ^ Math.imul(attempt, 0x9e3779b9);
  const roll = mixSeed(attemptSeed) / 0x100000000;
  return { caught: roll < 0.33, impulseSeed: mixSeed(attemptSeed ^ 0x94d049bb) };
}
