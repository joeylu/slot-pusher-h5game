import { advanceCabinetNudge, CABINET_NUDGE_SETTLE_MS, CABINET_STRONG_SHAKE_MS, drawCabinetNudge } from '../physics/cabinetNudge.ts';
import { Pusher } from '../physics/pusher.ts';
import type { PusherExit, PusherSnapshot } from '../physics/pusherState.ts';
import { MAX_ADVANCE_MS, insertSettleAt, settleAt } from '../physics/pusherTiming.ts';
import { advancePusherTurn, replayInsertBatch, replayPusherTurn } from '../physics/pusherTurn.ts';
import { resolvePusherAwards } from '../rules/reserveRules.ts';
import { newSession, type SessionSave } from './session.ts';
import { affordableStake, STAKE_UNIT } from '../rules/slotMath.ts';

export async function restorePlaySession(checkpoint: SessionSave | null) {
  const save = checkpoint ? structuredClone(checkpoint) : null;
  const pusher = await Pusher.create(save?.board);
  const session = save?.session ?? newSession();
  const nudgeSeed = session.nudgeSeed ?? crypto.getRandomValues(new Uint32Array(1))[0];
  session.nudgeSeed = nudgeSeed;
  session.nudgeCount ??= 0;

  let insertAnchor: PusherSnapshot | null = null;
  let pendingBoardAwards = resolvePusherAwards([], session.table?.keys ?? 0);
  if (save?.legacyPush) {
    const legacy = save.legacyPush;
    const settledAt = settleAt(legacy.slots.length);
    if (legacy.replay) legacy.recovered = replayPusherTurn(pusher, legacy.slots, settledAt).recovered;
    else {
      while (legacy.elapsed < settledAt) advancePusherTurn(pusher, legacy, Math.min(40, settledAt - legacy.elapsed));
    }
    session.balance += legacy.recovered * STAKE_UNIT;
  }

  const table = session.table;
  if (save && table?.batch) {
    const { slots, elapsed } = table.batch;
    if (save.legacyInsert) {
      const { exits } = replayInsertBatch(pusher, slots, insertSettleAt(slots.length), true);
      const awards = resolvePusherAwards(exits, table.keys, true);
      session.balance += awards.amount;
      table.keys = awards.keys;
      table.batch = null;
    } else {
      insertAnchor = save.board;
      const { progress, exits } = replayInsertBatch(pusher, slots, elapsed);
      table.batch = progress;
      pendingBoardAwards = resolvePusherAwards(exits, table.keys, false, pusher.motion, table.kind);
    }
  }

  if (session.nudge && table) {
    const { x, motion } = session.nudge;
    const { impulseSeed } = drawCabinetNudge(nudgeSeed, session.nudgeCount);
    const duration = motion ? CABINET_STRONG_SHAKE_MS : CABINET_NUDGE_SETTLE_MS;
    const exits: PusherExit[] = [];
    for (let elapsed = 0; elapsed < duration; elapsed += MAX_ADVANCE_MS) {
      exits.push(...advanceCabinetNudge(pusher, elapsed, Math.min(duration - elapsed, MAX_ADVANCE_MS), impulseSeed, x, motion));
    }
    const awards = resolvePusherAwards(exits, table.keys, false, pusher.motion, table.kind);
    session.balance += awards.amount;
    table.keys = awards.keys;
    delete session.nudge;
  }

  session.stake = affordableStake(session.balance, session.stake) ?? 1;
  return { pusher, session, nudgeSeed, insertAnchor, pendingBoardAwards };
}
