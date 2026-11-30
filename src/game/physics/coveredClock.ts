import { COVER_TICK_MS } from './pusherTiming.ts';

export const COVER_REPEAT_MS = 6200;
export const COVER_MAX_CARRY_MS = 800;

export function advanceCoveredClock(
  elapsed: number, hasTurnover: boolean, dt: number,
  firstInterval = COVER_TICK_MS, repeatInterval = COVER_REPEAT_MS,
) {
  let remaining = elapsed + dt;
  let interval = hasTurnover ? repeatInterval : firstInterval;
  let batches = 0;
  while (remaining >= interval) {
    remaining -= interval;
    batches++;
    interval = repeatInterval;
  }
  return { elapsed: remaining, hasTurnover: hasTurnover || batches > 0, batches };
}

export function carryCoveredTime(elapsed: number, hasTurnover: boolean, maximum = COVER_MAX_CARRY_MS): number {
  return hasTurnover ? Math.min(elapsed, maximum) : elapsed;
}
