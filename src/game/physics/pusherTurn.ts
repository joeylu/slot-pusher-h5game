import type { BattleEvent } from './battlePhysics.ts';
import type { Pusher } from './pusher.ts';
import type { PusherCoin, PusherExit, PusherReleaseSlot, PushProgress } from './pusherState.ts';
import { MAX_ADVANCE_MS, STEP_MS, insertLandsAt, insertSettleAt, landsAt, settleAt } from './pusherTiming.ts';
import { OPEN_MS } from '../session/roundTiming.ts';

export type { PushProgress } from './pusherState.ts';
export { INSERT_FALL_MS, insertFallMs, insertLandsAt, insertSettleAt, landsAt, settleAt } from './pusherTiming.ts';

export function advancePusherTurn(pusher: Pusher, progress: PushProgress, dt: number) {
  return advanceRelease(pusher, progress, dt, OPEN_MS, landsAt, settleAt);
}

export function advanceInsertBatch(pusher: Pusher, progress: PushProgress, dt: number, legacy = false) {
  return advanceRelease(pusher, progress, dt, 0,
    (index) => insertLandsAt(index, pusher.motion), (count) => insertSettleAt(count, pusher.motion), !legacy);
}

function advanceRelease(
  pusher: Pusher,
  progress: PushProgress,
  dt: number,
  startAt: number,
  landingAt: (index: number) => number,
  settledAt: (count: number) => number,
  battle = false,
) {
  let cursor = Math.max(startAt, progress.elapsed);
  progress.elapsed += dt;
  const target = Math.min(settledAt(progress.slots.length), progress.elapsed);
  let newlyCollected = 0;
  const landings: PusherCoin[] = [];
  const exits: PusherExit[] = [];
  const battleEvents: BattleEvent[] = [];

  const advanceTo = (end: number) => {
    while (cursor < end) {
      const stepEnd = Math.min(end, cursor + MAX_ADVANCE_MS);
      for (const exit of pusher.advance(stepEnd - cursor, true, battle && progress.landed > 0 ? battleEvents : undefined)) {
        if (exit.kind === 'player') newlyCollected++;
        exits.push(exit);
      }
      cursor = stepEnd;
    }
  };

  while (progress.landed < progress.slots.length && landingAt(progress.landed) <= target) {
    advanceTo(landingAt(progress.landed));
    const slot = progress.slots[progress.landed];
    const point = pusher.landingPoint(slot);
    if (!pusher.insertCoin(slot)) throw new Error('A planned coin could not land.');
    if (battle && progress.landed === 0) battleEvents.push(pusher.strike(point, progress.slots.length));
    landings.push(point);
    progress.landed++;
  }
  advanceTo(target);
  progress.recovered += newlyCollected;
  return { newlyCollected, newlyLanded: landings.length, landings, exits, battleEvents };
}

export function replayPusherTurn(pusher: Pusher, slots: PusherReleaseSlot[], elapsed: number): PushProgress {
  const progress: PushProgress = { elapsed: 0, slots, landed: 0, recovered: 0 };
  const target = Math.min(elapsed, settleAt(slots.length));
  while (progress.elapsed < target) {
    advancePusherTurn(pusher, progress, Math.min(STEP_MS, target - progress.elapsed));
  }
  progress.elapsed = elapsed;
  return progress;
}

export function replayInsertBatch(pusher: Pusher, slots: PusherReleaseSlot[], elapsed: number, legacy = false) {
  const progress: PushProgress = { elapsed: 0, slots, landed: 0, recovered: 0 };
  const exits: PusherExit[] = [];
  const battleEvents: BattleEvent[] = [];
  const target = Math.min(elapsed, insertSettleAt(slots.length, pusher.motion));
  while (progress.elapsed < target) {
    const result = advanceInsertBatch(pusher, progress, Math.min(STEP_MS, target - progress.elapsed), legacy);
    exits.push(...result.exits);
    battleEvents.push(...result.battleEvents);
  }
  progress.elapsed = elapsed;
  return { progress, exits, battleEvents };
}
