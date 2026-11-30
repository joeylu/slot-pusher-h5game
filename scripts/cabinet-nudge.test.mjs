import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD_KINDS, BOARD_WIDTH, COIN_RADIUS, createBoard } from '../src/game/physics/boardLayouts.ts';
import {
  CABINET_NUDGE_MOTION, CABINET_NUDGE_SETTLE_MS, CABINET_STRONG_SHAKE_MS,
  advanceCabinetNudge, createCabinetNudgeInput, drawCabinetNudge,
} from '../src/game/physics/cabinetNudge.ts';
import { MAX_ADVANCE_MS, Pusher, SUPPORTED_LIP_MOTION } from '../src/game/physics/pusher.ts';
import { canResumeSession, newSession, readSessionSave } from '../src/game/session/session.ts';

const impulseSeed = drawCabinetNudge(42, 1).impulseSeed;

function settleNudge(pusher) {
  const exits = [];
  for (let elapsed = 0; elapsed < CABINET_NUDGE_SETTLE_MS; elapsed += 100) {
    exits.push(...pusher.advance(Math.min(100, CABINET_NUDGE_SETTLE_MS - elapsed)));
  }
  return exits;
}

test('nudge input emits one medium on the third tap per window and one strong across qualifying windows', () => {
  const input = createCabinetNudgeInput();
  assert.deepEqual(
    [0, 10, 20, 999, 1000, 1005, 1010, 1999, 1999, 2000, 2001].map(input.tap),
    ['light', 'light', 'medium', 'light', 'light', 'light', 'medium', 'strong', 'light', 'light', 'medium'],
  );
});

test('a tap exactly one or two seconds from the anchor belongs to the following window', () => {
  const input = createCabinetNudgeInput();
  assert.deepEqual(
    [50, 60, 70, 1050, 1060, 1070, 1080, 2050, 2060, 2070].map(input.tap),
    ['light', 'light', 'medium', 'light', 'light', 'medium', 'light', 'light', 'light', 'medium'],
  );
  input.reset();
  assert.deepEqual(
    [2100, 2200, 2300, 2400, 3100, 3200, 3300, 4100].map(input.tap),
    ['light', 'light', 'medium', 'light', 'light', 'light', 'medium', 'light'],
  );
});

test('penalty and impulse draws are deterministic across refresh, with a 33% penalty rate', () => {
  const roundSeed = 0x756e6f20;
  const attempts = 50_000;
  let caught = 0;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const draw = drawCabinetNudge(roundSeed, attempt);
    assert.deepEqual(draw, drawCabinetNudge(roundSeed, attempt));
    if (draw.caught) caught += 1;
  }
  assert.ok(drawCabinetNudge(roundSeed, 1).impulseSeed !== drawCabinetNudge(roundSeed, 2).impulseSeed);
  assert.ok(Math.abs(caught / attempts - 0.33) < 0.005);
});

test('a pending nudge can resume from its saved anchor and a caught run cannot resume with positive COIN', () => {
  const { kind, snapshot: board } = createBoard(4055616904);
  const session = { ...newSession(), nudgeSeed: 42, nudgeCount: 1 };
  const pending = { ...session, table: { kind, keys: 0, batch: null }, nudge: { x: 0.45 } };
  const active = readSessionSave({ board, session: pending });
  assert.equal(canResumeSession(active), true);
  assert.deepEqual(active.session.nudge, { x: 0.45 });
  const modern = { x: 0.45, motion: CABINET_NUDGE_MOTION };
  assert.deepEqual(readSessionSave({ board, session: { ...pending, nudge: modern } }).session.nudge, modern);
  assert.equal(readSessionSave({ board, session: { ...pending, nudge: { ...modern, motion: 'unknown' } } }), null);
  assert.equal(readSessionSave({ board, session: { ...pending, nudge: { x: 1.01 } } }), null);
  const terminal = readSessionSave({ board, session: { ...session, endReason: 'busted' } });
  assert.equal(terminal.session.balance, session.balance);
  assert.equal(canResumeSession(terminal), false);
  assert.equal(readSessionSave({ board, session: { ...pending, endReason: 'busted' } }), null);
});

test('nudge directly affects only a few ordinary coins and is deterministic from a cloned board', async () => {
  for (const kind of ['ledge', 'spill', 'tower']) {
    const { snapshot } = createBoard(27, kind, false, SUPPORTED_LIP_MOTION);
    const live = await Pusher.create(snapshot);
    const replayed = await Pusher.create(structuredClone(snapshot));
    try {
      const before = live.snapshot();
      const plateY = live.pusherY;
      const count = live.nudge(impulseSeed, 0.4);
      assert.ok(count >= 3 && count <= 8);
      assert.equal(replayed.nudge(impulseSeed, 0.4), count);
      const after = live.snapshot();
      const prizes = new Set(after.pieces.filter(piece => piece.piece !== 'coin').map(piece => piece.id));
      const moved = after.coins.filter(([, , , vx, vy], index) =>
        vx !== before.coins[index][3] || vy !== before.coins[index][4]);
      assert.equal(moved.length, count);
      for (const [id, , , vx, vy] of moved) {
        assert.ok(!prizes.has(id));
        assert.ok(vy > 0 && Math.hypot(vx, vy) < 0.24);
      }
      assert.equal(after.random, before.random);
      assert.deepEqual(after.coins.map(coin => coin.slice(0, 3)), before.coins.map(coin => coin.slice(0, 3)));
      assert.deepEqual(settleNudge(live), settleNudge(replayed));
      assert.deepEqual(live.snapshot(), replayed.snapshot());
      assert.equal(live.pusherY, plateY);
      const previous = new Map(before.coins.map(coin => [coin[0], coin]));
      const maxDistance = Math.max(...live.snapshot().coins.map(([id, x, y]) => {
        const [, oldX, oldY] = previous.get(id);
        return Math.hypot(x - oldX, y - oldY);
      }));
      assert.ok(maxDistance > 0.01 && maxDistance < COIN_RADIUS);
    } finally {
      live.destroy();
      replayed.destroy();
    }
  }
});

const stationaryCoin = (id, x, y) => [id, x, y, 0, 0, 0, 0];
const center = BOARD_WIDTH / 2;
const parked = (coins, pieces = []) => ({
  version: 1, phase: 0, motion: SUPPORTED_LIP_MOTION, motorCoins: 0,
  remainderMs: 0, random: 1, nextId: coins.length + 1, pending: [], coins, pieces,
});

test('nudge leaves ledge and gutter exits to normal crossing detection', async () => {
  for (const [coin, kind] of [
    [stationaryCoin(1, center, 1.976), 'player'],
    [stationaryCoin(1, 0.004, 1.79), 'spill'],
  ]) {
    const pusher = await Pusher.create(parked([coin]));
    try {
      assert.deepEqual(settleNudge(pusher), []);
      assert.equal(pusher.nudge(impulseSeed, 0.5), 1);
      assert.deepEqual(settleNudge(pusher).map(exit => [exit.id, exit.kind]), [[1, kind]]);
      assert.equal(pusher.coins.length, 0);
    } finally {
      pusher.destroy();
    }
  }
});

test('a nudged coin can move a nearby tower through Rapier contact', async () => {
  const pusher = await Pusher.create(parked([
    stationaryCoin(1, center, 1.75),
    stationaryCoin(2, center, 1.9799),
  ], [{ id: 2, piece: 'tower', value: 6 }]));
  try {
    const before = pusher.snapshot().coins[1];
    assert.deepEqual(settleNudge(pusher), []);
    assert.deepEqual(pusher.snapshot().coins[1], before);
    assert.equal(pusher.nudge(impulseSeed, 0.5), 1);
    assert.deepEqual(pusher.snapshot().coins[1], before);
    settleNudge(pusher);
    assert.ok(pusher.snapshot().coins[1][2] > before[2]);
  } finally {
    pusher.destroy();
  }
});

test('strong nudge pulses before the matching physics step and clamps simulation to two seconds', () => {
  let simulated = 0;
  const pulses = [];
  const pusher = {
    advance(dt) {
      assert.ok(dt > 0 && dt <= MAX_ADVANCE_MS);
      simulated += dt;
      return [];
    },
    nudge(seed, x, pulse) {
      assert.equal(seed, impulseSeed);
      assert.equal(x, 0.5);
      pulses.push([simulated, pulse]);
    },
  };
  for (const [elapsed, dt] of [[0, 0], [0, 249], [249, 151], [400, 249], [649, 242],
    [891, 250], [1141, 250], [1391, 250], [1641, 250], [1891, 250], [2000, 250]]) {
    assert.deepEqual(advanceCabinetNudge(pusher, elapsed, dt, impulseSeed, 0.5, CABINET_NUDGE_MOTION), []);
  }
  assert.deepEqual(pulses, [[0, 0], [400, 1], [800, 2], [1200, 3]]);
  assert.equal(simulated, CABINET_STRONG_SHAKE_MS);
});

test('in-flight legacy saves replay the original one-shot 600 ms motion', async () => {
  const { snapshot } = createBoard(27, 'ledge');
  const original = await Pusher.create(snapshot);
  const saved = await Pusher.create(snapshot);
  try {
    original.nudge(impulseSeed, 0.4);
    assert.deepEqual(advanceCabinetNudge(saved, 0, 850, impulseSeed, 0.4), settleNudge(original));
    assert.deepEqual(saved.snapshot(), original.snapshot());
  } finally {
    original.destroy();
    saved.destroy();
  }
});

test('every pulse acts directly on the same selection of ordinary coins', async () => {
  const { snapshot } = createBoard(27, 'tower');
  const pusher = await Pusher.create(snapshot);
  try {
    const prizes = new Set(snapshot.pieces.filter(piece => piece.piece !== 'coin').map(piece => piece.id));
    let selected;
    for (let pulse = 0; pulse < 4; pulse += 1) {
      const before = pusher.snapshot();
      const count = pusher.nudge(impulseSeed, 0.4, pulse);
      const after = pusher.snapshot();
      const changed = after.coins.filter(([, , , vx, vy], index) =>
        vx !== before.coins[index][3] || vy !== before.coins[index][4]).map(([id]) => id);
      selected ??= changed;
      assert.deepEqual(changed, selected);
      assert.ok(count >= 3 && count <= 8 && count === changed.length);
      assert.ok(changed.every(id => !prizes.has(id)));
      assert.equal(after.random, before.random);
      assert.deepEqual(after.coins.map(coin => coin.slice(0, 3)), before.coins.map(coin => coin.slice(0, 3)));
    }
  } finally {
    pusher.destroy();
  }
});

test('normal physics resolves a strong nudge at the front and side edges', async () => {
  for (const [x, y, tapX, kind] of [[center, 1.96, 0.5, 'player'], [0.14, 1.82, 0, 'spill']]) {
    const pusher = await Pusher.create(parked([stationaryCoin(1, x, y)]));
    try {
      assert.deepEqual(settleNudge(pusher), []);
      const { exits, board } = runStrongNudge(pusher, impulseSeed, tapX, 249);
      assert.deepEqual(exits.map(exit => [exit.id, exit.kind]), [[1, kind]]);
      assert.equal(board.coins.length, 0);
    } finally {
      pusher.destroy();
    }
  }
});

function runStrongNudge(pusher, seed, x, frameMs) {
  const exits = [];
  for (let elapsed = 0; elapsed < CABINET_STRONG_SHAKE_MS; elapsed += frameMs) {
    exits.push(...advanceCabinetNudge(pusher, elapsed, frameMs, seed, x, CABINET_NUDGE_MOTION));
  }
  const { remainderMs, ...board } = pusher.snapshot();
  return { exits, remainderMs, board };
}

test('strong nudge visibly changes coin positions and live and replay agree across layouts and tap edges', async () => {
  for (const [index, kind] of BOARD_KINDS.entries()) {
    const { snapshot } = createBoard(15 + index * 31, kind);
    for (const x of [0, 0.5, 1]) {
      const live = await Pusher.create(snapshot);
      const replay = await Pusher.create(structuredClone(snapshot));
      try {
        const seed = drawCabinetNudge(2019 + index, 1).impulseSeed;
        const plateY = live.pusherY;
        const fine = runStrongNudge(live, seed, x, 17);
        const coarse = runStrongNudge(replay, seed, x, 249);
        assert.deepEqual(fine.exits, coarse.exits);
        assert.deepEqual(fine.board, coarse.board);
        assert.ok(Math.abs(fine.remainderMs - coarse.remainderMs) < 1e-9);
        assert.equal(live.pusherY, plateY);
        const before = new Map(snapshot.coins.map(coin => [coin[0], coin]));
        const farthest = Math.max(...fine.board.coins.map(([id, x, y]) => {
          const [, oldX, oldY] = before.get(id);
          return Math.hypot(x - oldX, y - oldY);
        }));
        assert.ok(farthest >= COIN_RADIUS, `${kind} at ${x} moved by ${farthest / COIN_RADIUS} coin radii`);
      } finally {
        live.destroy();
        replay.destroy();
      }
    }
  }
});
