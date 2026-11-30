import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD_DEPTH, BOARD_WIDTH, createBoard } from '../src/game/physics/boardLayouts.ts';
import { PARK_FORWARD_MOTION, SUPPORTED_LIP_MOTION, Pusher } from '../src/game/physics/pusher.ts';
import { advanceInsertBatch, insertFallMs, insertLandsAt, insertSettleAt, replayInsertBatch } from '../src/game/physics/pusherTurn.ts';
import {
  CHIP_AWARD_FACTOR,
  FRONT_COIN_AWARD,
  KEY_PAIR_AWARD,
  TOWER_AWARD_FACTOR,
  creditReserve,
  pusherAwardRules,
  resolvePusherAwards,
} from '../src/game/rules/reserveRules.ts';
import { canResumeSession, newSession, readSessionSave } from '../src/game/session/session.ts';
import { restorePlaySession } from '../src/game/session/restorePlaySession.ts';
import { STAKE_UNIT, resolveSlot } from '../src/game/rules/slotMath.ts';

const pieceExit = (piece, kind = 'player', value) => ({ piece, kind, value, id: 1, x: 0.5, y: 1, angle: 0 });

test('storage caps at 20 and key rewards require two front exits', () => {
  assert.deepEqual(creditReserve(18, 6), { reserve: 20, added: 2, overflow: 4 });
  assert.deepEqual(creditReserve(20, 3), { reserve: 20, added: 0, overflow: 3 });
  const first = resolvePusherAwards([pieceExit('key'), pieceExit('key', 'spill')], 0);
  assert.deepEqual(first, { amount: 0, keys: 1, spills: 1, front: 1, coins: 0, jackpot: false });
  assert.deepEqual(resolvePusherAwards([pieceExit('key')], first.keys),
    { amount: KEY_PAIR_AWARD, keys: 2, spills: 0, front: 1, coins: 0, jackpot: true });
  assert.equal(resolvePusherAwards([pieceExit('key')], 2).amount, 0);
  assert.equal(resolvePusherAwards([pieceExit('tower', 'spill', 16)], 0).amount, 0);
  assert.equal(resolvePusherAwards([pieceExit('coin')], 0).amount, FRONT_COIN_AWARD);
  assert.equal(resolvePusherAwards([pieceExit('chip', 'player', 4)], 0).amount, 4 * CHIP_AWARD_FACTOR);
  assert.equal(resolvePusherAwards([pieceExit('tower', 'player', 16)], 0).amount, 16 * TOWER_AWARD_FACTOR);
  assert.equal(resolvePusherAwards([pieceExit('tower', 'player', 16)], 0, true).amount, 160);
  assert.equal(resolvePusherAwards([pieceExit('key')], 1, true).amount, 120);
});

test('only supported-lip boards use the updated awards, with legacy migration taking priority', () => {
  const exits = [pieceExit('coin'), pieceExit('chip', 'player', 4), pieceExit('tower', 'player', 6),
    pieceExit('key'), pieceExit('key'), pieceExit('coin', 'spill')];
  const classic = resolvePusherAwards(exits, 0);
  assert.deepEqual(classic, { amount: 58, keys: 2, spills: 1, front: 5, coins: 1, jackpot: true });
  assert.deepEqual(resolvePusherAwards(exits, 0, false, PARK_FORWARD_MOTION, 'tower'), classic);
  assert.deepEqual(resolvePusherAwards(exits, 0, false, SUPPORTED_LIP_MOTION, 'ledge'), { ...classic, amount: 71 });
  assert.deepEqual(resolvePusherAwards(exits, 0, false, SUPPORTED_LIP_MOTION, 'tower'), { ...classic, amount: 45 });
  const premium = pieceExit('tower', 'player', 42);
  assert.equal(resolvePusherAwards([premium], 0, false, SUPPORTED_LIP_MOTION, 'tower').amount, 210);
  assert.deepEqual(pusherAwardRules(SUPPORTED_LIP_MOTION, 'tower'), {
    frontCoin: 1, chipAndBallFactor: 2, towerFactor: TOWER_AWARD_FACTOR, commonTowerFactor: 3, keyPair: 18,
  });
  assert.equal(resolvePusherAwards(exits, 0, true, SUPPORTED_LIP_MOTION, 'tower').amount, 230);
});

test('a split batch keeps the preceding physical board on reload', async () => {
  const layout = createBoard(0x68cbdd51, 'tower');
  const world = await Pusher.create(layout.snapshot);
  try {
    const first = world.planRelease(5);
    world.canonicalizeTurnStart();
    const firstProgress = { slots: first, elapsed: 0, landed: 0, recovered: 0 };
    advanceInsertBatch(world, firstProgress, insertSettleAt(first.length, world.motion));
    const slots = world.planRelease(5);
    const anchor = world.canonicalizeTurnStart();
    const batch = { slots, elapsed: 0, landed: 0, recovered: 0 };
    const beforeSave = advanceInsertBatch(world, batch, 470);
    assert.ok(beforeSave.battleEvents.some(({ kind }) => kind === 'strike'));
    const session = {
      ...newSession(), reserve: 0, balance: 0,
      table: { kind: 'tower', keys: 0, batch },
    };
    const saved = readSessionSave(JSON.parse(JSON.stringify({ session, board: anchor })));
    assert.ok(canResumeSession(saved));
    assert.equal(saved.session.reserve, 0);

    const continuedSession = await restorePlaySession(saved);
    try {
      assert.deepEqual(continuedSession.insertAnchor, saved.board);
      assert.notStrictEqual(continuedSession.session, saved.session);
      assert.notStrictEqual(continuedSession.session.table.batch, saved.session.table.batch);
      assert.deepEqual(continuedSession.session.table.batch, batch);
      assert.deepEqual(continuedSession.pendingBoardAwards,
        resolvePusherAwards(beforeSave.exits, 0, false, world.motion, 'tower'));
      const { remainderMs: continuedRemainder, ...continuedBoard } = continuedSession.pusher.snapshot();
      const { remainderMs: expectedRemainder, ...expectedBoard } = world.snapshot();
      assert.ok(Math.abs(continuedRemainder - expectedRemainder) < 1e-9);
      assert.deepEqual(continuedBoard, expectedBoard);
      assert.equal(saved.session.nudgeSeed, undefined);
    } finally {
      continuedSession.pusher.destroy();
    }

    const resumed = await Pusher.create(saved.board);
    try {
      const restored = replayInsertBatch(resumed, saved.session.table.batch.slots, saved.session.table.batch.elapsed);
      const left = insertSettleAt(slots.length, world.motion) - batch.elapsed;
      const uninterrupted = advanceInsertBatch(world, batch, left);
      const continued = advanceInsertBatch(resumed, restored.progress, left);
      assert.deepEqual(restored.exits, beforeSave.exits);
      assert.deepEqual(continued.exits, uninterrupted.exits);
      assert.deepEqual(restored.battleEvents, beforeSave.battleEvents);
      assert.deepEqual(continued.battleEvents, uninterrupted.battleEvents);
      const { remainderMs: resumedRemainder, ...resumedBoard } = resumed.snapshot();
      const { remainderMs: liveRemainder, ...liveBoard } = world.snapshot();
      assert.ok(Math.abs(resumedRemainder - liveRemainder) < 1e-9);
      assert.deepEqual(resumedBoard, liveBoard);
      assert.equal(batch.landed, 5);
    } finally {
      resumed.destroy();
    }
  } finally {
    world.destroy();
  }
});

test('legacy saves preserve a pending spin and settled balance', () => {
  const { snapshot } = createBoard(11, 'ledge', true);
  const walletResult = resolveSlot([10, 1, 13], 3);
  const result = { ...walletResult, win: walletResult.win / STAKE_UNIT };
  const session = {
    ...newSession(), version: 1, stake: 3, balance: 48 + result.win - 3,
    slotWin: result.win, dropCount: result.dropCount,
    turn: { phase: 'spinning', stake: 3, result, elapsed: 1200, slots: [], landed: 0, recovered: 0 },
  };
  const save = readSessionSave({ session, board: snapshot });
  assert.ok(canResumeSession(save));
  assert.equal(save.session.version, 3);
  assert.equal(save.session.balance, session.balance * STAKE_UNIT);
  assert.equal(save.session.turn.paid, true);
  assert.deepEqual(save.session.turn.result, walletResult);
  assert.equal(save.session.turn.boardMotion, undefined);
  assert.equal(save.session.reserve, 0);
});

test('both parked motors finish the same deterministic stroke after reopening an in-flight save', async () => {
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7);
  assert.deepEqual([1, 3, 20].map((count) => insertSettleAt(count)), [984, 1208, 3112]);
  const cases = [PARK_FORWARD_MOTION, SUPPORTED_LIP_MOTION].flatMap(motion => [1, 3, 20].map(count => ({ motion, count })));
  for (const { motion, count } of cases) {
    const { kind, snapshot } = createBoard(27, 'ledge', false, motion);
    const world = await Pusher.create(snapshot);
    try {
      assert.equal(world.motion, motion);
      const { pusherBackY } = world.geometry;
      const pusherFrontY = world.forwardStopY;
      close(world.pusherY, pusherFrontY);
      assert.deepEqual(world.advance(100), []);
      close(world.pusherY, pusherFrontY);
      const slots = world.planRelease(count);
      const board = world.canonicalizeTurnStart();
      const batch = { slots, elapsed: 0, landed: 0, recovered: 0 };
      assert.equal(board.motorCoins, count);
      advanceInsertBatch(world, batch, 100);
      assert.ok(world.pusherY < pusherFrontY && world.pusherY > pusherBackY);
      advanceInsertBatch(world, batch, motion === SUPPORTED_LIP_MOTION ? 200 : 150);
      close(world.pusherY, pusherBackY);
      const untilFirstLanding = insertFallMs(motion) - batch.elapsed;
      const predicted = world.landingPoint(slots[0], untilFirstLanding);
      const first = advanceInsertBatch(world, batch, untilFirstLanding);
      assert.deepEqual(first.landings, [predicted]);
      const intakeEnd = insertLandsAt(count - 1, motion) + 50;
      advanceInsertBatch(world, batch, intakeEnd - batch.elapsed);
      assert.equal(batch.landed, count);
      close(world.pusherY, pusherBackY);
      advanceInsertBatch(world, batch, 250);
      assert.ok(world.pusherY < pusherFrontY && world.pusherY > pusherBackY);

      const session = { ...newSession(), reserve: 0, table: { kind, keys: 0, batch } };
      const saved = readSessionSave(JSON.parse(JSON.stringify({ session, board })));
      assert.ok(canResumeSession(saved));
      const resumed = await Pusher.create(saved.board);
      try {
        const restored = replayInsertBatch(resumed, saved.session.table.batch.slots, saved.session.table.batch.elapsed);
        close(resumed.pusherY, world.pusherY);
        const left = insertSettleAt(count, world.motion) - batch.elapsed;
        const uninterrupted = advanceInsertBatch(world, batch, left);
        const continued = advanceInsertBatch(resumed, restored.progress, left);
        assert.deepEqual(continued.exits, uninterrupted.exits);
        assert.deepEqual(continued.battleEvents, uninterrupted.battleEvents);
        assert.deepEqual(resumed.snapshot().coins, world.snapshot().coins);
        assert.equal(world.snapshot().motorCoins, 0);
        assert.equal(world.snapshot().phase, 0);
        close(world.pusherY, pusherFrontY);
        close(resumed.pusherY, pusherFrontY);
        assert.ok(world.canPlanRelease(1));
      } finally {
        resumed.destroy();
      }
    } finally {
      world.destroy();
    }
  }
});

test('supported lip holds a stationary overhang and inherits the pose and motion of a crossing coin', async () => {
  const { snapshot } = createBoard(1, 'ledge', false, SUPPORTED_LIP_MOTION);
  const world = await Pusher.create({ ...snapshot, nextId: 4, pieces: [], battle: undefined,
    layout: { ...snapshot.layout, features: [], leftWall: 0.8, rightWall: 0.8 },
    coins: [[1, 0.7, 1.94, 0, 0, 0, 0], [2, 1.7, 1.978, 0.25, 0.45, 0.25, 1],
      [3, BOARD_WIDTH - 0.002, 1.86, 0.45, 0, 0, 0]],
  });
  try {
    assert.ok(world.coins[0].tip > 0 && world.coins[0].tip < 1);
    const exits = world.advance(1000 / 60);
    assert.deepEqual(exits.map(({ id, kind }) => [id, kind]), [[2, 'player'], [3, 'spill']]);
    const [front] = exits;
    assert.equal(front.tip, 1);
    assert.equal(front.y, world.frontEdgeY);
    assert.ok(front.x > 1.7 / BOARD_WIDTH);
    assert.ok(front.velocity.x > 0 && front.velocity.y > 0 && front.velocity.y <= 0.45 / BOARD_DEPTH);
    assert.ok(front.spin > 0 && front.angle > 0.25);
    assert.deepEqual(world.advance(100), []);
    assert.deepEqual(world.coins.map(coin => coin.id), [1]);
  } finally {
    world.destroy();
  }
});

test('real inboard contact holds a coin past its halfway point until its brace leaves', async () => {
  const { snapshot } = createBoard(1, 'ledge', false, SUPPORTED_LIP_MOTION);
  const world = await Pusher.create({ ...snapshot, nextId: 3, pieces: [], battle: undefined,
    layout: { ...snapshot.layout, features: [] },
    coins: [[1, 1.65, 2.000, 0, 0, 0, 0], [2, 1.65, 1.869, 0, 0, 0, 0]],
  });
  try {
    const same = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6);
    for (let tick = 0; tick < 30; tick++) assert.deepEqual(world.advance(1000 / 60), []);
    const hanging = world.coins.find(coin => coin.id === 1);
    assert.ok(hanging.y > world.frontEdgeY);
    assert.ok(hanging.y - world.frontEdgeY < 0.033 / BOARD_DEPTH);
    const anchor = world.snapshot();
    world.replaceBoard({ ...anchor, coins: anchor.coins.filter(([id]) => id !== 2) });
    const [exit, ...extra] = world.advance(1000 / 60);
    assert.deepEqual([exit.id, exit.kind, extra.length], [1, 'player', 0]);
    same(exit.y, hanging.y);
    same(exit.x, hanging.x);
    assert.deepEqual(world.advance(1000 / 60), []);
  } finally {
    world.destroy();
  }
});

test('saved park-forward boards retain their pre-lip exit order and rewards', async () => {
  const cases = [
    { seed: 1, count: 1, exits: [5], amount: 2 },
    { seed: 1, count: 3, exits: [5], amount: 2 },
    { seed: 1, count: 20, exits: [5, 6, 106, 2, 7], amount: 10 },
    { seed: 3041712678, count: 20, exits: [101, 88, 89, 79, 100, 30, 31, 78, 90, 1, 14, 67, 99, 102, 87], amount: 238 },
  ];
  for (const { seed, count, exits, amount } of cases) {
    const { snapshot } = createBoard(seed, undefined, false, PARK_FORWARD_MOTION);
    const world = await Pusher.create(snapshot);
    try {
      const slots = world.planRelease(count);
      world.canonicalizeTurnStart();
      const result = replayInsertBatch(world, slots, insertSettleAt(count, world.motion));
      assert.deepEqual(result.exits.map(exit => exit.id), exits);
      assert.equal(resolvePusherAwards(result.exits, 0).amount, amount);
    } finally {
      world.destroy();
    }
  }
});

test('a suspended slot spin preserves the version of the board it will open', () => {
  const { snapshot } = createBoard(1, 'ledge', false, PARK_FORWARD_MOTION);
  const turn = { stake: 1, result: resolveSlot([0, 0, 1], 1), elapsed: 430, paid: false, seed: 2 };
  for (const boardMotion of [undefined, PARK_FORWARD_MOTION, SUPPORTED_LIP_MOTION]) {
    const session = { ...newSession(), turn: { ...turn, boardMotion } };
    const restored = readSessionSave(JSON.parse(JSON.stringify({ session, board: snapshot })));
    assert.equal(restored?.session.turn.boardMotion, boardMotion);
    assert.equal(restored?.board.motion, PARK_FORWARD_MOTION);
  }
  const session = { ...newSession(), turn: { ...turn, boardMotion: 'unknown-revision' } };
  assert.equal(readSessionSave({ session, board: snapshot }), null);
});

test('a sub-minimum wallet resumes an open table and rejects the closed terminal save', () => {
  const { kind, snapshot } = createBoard(19, 'ledge');
  const session = { ...newSession(), balance: 9, reserve: 1, table: { kind, keys: 0, batch: null } };
  assert.equal(canResumeSession(readSessionSave({ session, board: snapshot })), true);
  assert.equal(canResumeSession(readSessionSave({ session: { ...session, reserve: 0 }, board: snapshot })), true);
  assert.equal(canResumeSession(readSessionSave({ session: { ...session, table: null }, board: snapshot })), false);
});

test('cash out keeps the final score but excludes that run from Continue', () => {
  const { kind, snapshot: board } = createBoard(19, 'ledge');
  const session = { ...newSession(), balance: 640, nudgeSeed: 31, nudgeCount: 0 };
  assert.equal(canResumeSession(readSessionSave({ session, board })), true);
  const cashedOut = { ...session, endReason: 'cashed-out' };
  const restored = readSessionSave(JSON.parse(JSON.stringify({ session: cashedOut, board })));
  assert.equal(restored?.session.balance, 640);
  assert.equal(canResumeSession(restored), false);
  assert.equal(readSessionSave({ session: { ...cashedOut, reserve: 1 }, board }), null);
  const table = { kind, keys: 0, batch: null };
  assert.equal(readSessionSave({ session: { ...cashedOut, table }, board }), null);
});

test('an in-flight v2 insert keeps the old board anchor and settlement mode', async () => {
  const { kind, snapshot } = createBoard(23, 'ledge', true);
  const world = await Pusher.create(snapshot);
  try {
    const slots = world.planRelease(5);
    const board = world.canonicalizeTurnStart();
    const batch = { slots, elapsed: 0, landed: 0, recovered: 0 };
    advanceInsertBatch(world, batch, 470, true);
    const session = {
      ...newSession(), version: 2, balance: 2, reserve: 4, slotWin: 0, dropCount: 5,
      table: { kind, keys: 0, batch },
    };
    const save = readSessionSave(JSON.parse(JSON.stringify({ session, board })));
    assert.ok(canResumeSession(save));
    assert.equal(save.legacyInsert, true);
    assert.equal(save.session.balance, 20);
    assert.equal(save.session.reserve, 4);
    assert.deepEqual(save.session.table.batch, batch);
    assert.deepEqual(save.board, board);
  } finally {
    world.destroy();
  }
});
