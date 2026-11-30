import type { PusherSnapshot } from './pusherState.ts';

export const BOARD_WIDTH = 3.32;
export const BOARD_DEPTH = 2.08;
export const COIN_RADIUS = 0.066;
const PARK_FORWARD_MOTION = 'park-forward-v1';
const SUPPORTED_LIP_MOTION = 'supported-lip-v1';
// Leave a small clearance between the rear coins and the parked blade.
const LOWER_BED_REAR = 1.245;

export const BOARD_KINDS = ['ledge', 'gap', 'spill', 'keys', 'tower'] as const;
export const PREMIUM_TOWER_VALUE = 42;
export type BoardKind = typeof BOARD_KINDS[number];
export type PieceKind = 'coin' | 'chip' | 'ball' | 'key' | 'tower';
export type BattleFeatureKind = 'bumper' | 'magnet' | 'vent' | 'gate' | 'vault';

export interface BoardFeature {
  x: number;
  y: number;
  width: number;
  height: number;
  kind?: 'rail' | 'block' | 'spill' | BattleFeatureKind;
  id?: number;
  angle?: number;
  requiredHits?: number;
}

export interface BoardLayout {
  kind: BoardKind;
  features: BoardFeature[];
  leftWall: number;
  rightWall: number;
}

export interface BoardInstance {
  kind: BoardKind;
  snapshot: PusherSnapshot;
  features: BoardFeature[];
}

interface PrizePlacement {
  piece: Exclude<PieceKind, 'coin'>;
  value: number;
  x: number;
  y: number;
}

interface LayoutTemplate {
  features: BoardFeature[];
  prizes: PrizePlacement[];
  leftWall: number;
  rightWall: number;
  pressureLanes?: number[];
  fill: (x: number, y: number) => number;
}

const lane = (x: number, center: number, width: number) => Math.abs(x - center) < width;

const TEMPLATES: Record<BoardKind, LayoutTemplate> = {
  ledge: {
    features: [],
    leftWall: 1,
    rightWall: 1,
    prizes: [{ piece: 'chip', value: 4, x: 0.554, y: 0.915 }],
    pressureLanes: [0.50, 0.408],
    fill: (x, y) => y > 0.8 ? 0.91 : lane(x, 0.45, 0.20) ? 0.99 : 0.58,
  },
  gap: {
    features: [
      { kind: 'block', x: 0.49, y: 0.65, width: 0.068, height: 0.053 },
      { kind: 'rail', x: 0.22, y: 0.73, width: 0.028, height: 0.19 },
    ],
    leftWall: 1,
    rightWall: 1,
    prizes: [{ piece: 'ball', value: 8, x: 0.596, y: 0.916 }],
    fill: (x) => lane(x, 0.61, 0.20) ? 0.98 : lane(x, 0.38, 0.15) ? 0.64 : 0.74,
  },
  spill: {
    features: [{ kind: 'rail', x: 0.565, y: 0.72, width: 0.026, height: 0.085 }],
    leftWall: 1,
    rightWall: 0.65,
    pressureLanes: [0.50, 0.592],
    prizes: [
      { piece: 'chip', value: 3, x: 0.43, y: 0.922 },
      { piece: 'ball', value: 11, x: 0.565, y: 0.931 },
    ],
    fill: (x, y) => lane(x, 0.83, 0.17) || lane(x, 0.47, 0.16) ? 0.96 : y > 0.72 ? 0.69 : 0.46,
  },
  keys: {
    features: [
      { kind: 'block', x: 0.50, y: 0.74, width: 0.062, height: 0.065 },
      { kind: 'rail', x: 0.50, y: 0.855, width: 0.018, height: 0.17 },
    ],
    leftWall: 1,
    rightWall: 1,
    prizes: [
      { piece: 'key', value: 0, x: 0.414, y: 0.928 },
      { piece: 'key', value: 0, x: 0.586, y: 0.930 },
    ],
    fill: (x) => lane(x, 0.39, 0.20) || lane(x, 0.61, 0.20) ? 0.99 : 0.48,
  },
  tower: {
    features: [
      { kind: 'rail', x: 0.35, y: 0.73, width: 0.023, height: 0.21 },
      { kind: 'rail', x: 0.65, y: 0.73, width: 0.023, height: 0.21 },
    ],
    leftWall: 0.81,
    rightWall: 0.81,
    prizes: [
      { piece: 'tower', value: 16, x: 0.50, y: 0.918 },
      { piece: 'chip', value: 4, x: 0.20, y: 0.877 },
    ],
    fill: (x) => lane(x, 0.50, 0.19) ? 0.99 : 0.83,
  },
};

const prizeClearance: Record<PrizePlacement['piece'], number> = {
  chip: 0.103, ball: 0.10, key: 0.111, tower: 0.175,
};

const BATTLE_FIXTURES: Record<BoardKind, Array<BoardFeature & { kind: BattleFeatureKind }>> = {
  ledge: [
    { kind: 'bumper', x: 0.50, y: 0.515, width: 0.060, height: 0.096 },
    { kind: 'magnet', x: 0.58, y: 0.68, width: 0.15, height: 0.12 },
  ],
  gap: [
    { kind: 'bumper', x: 0.47, y: 0.542, width: 0.045, height: 0.072 },
    { kind: 'gate', x: 0.528, y: 0.646, width: 0.17, height: 0.030, angle: 0.28 },
    { kind: 'magnet', x: 0.62, y: 0.775, width: 0.14, height: 0.10 },
  ],
  spill: [
    { kind: 'bumper', x: 0.465, y: 0.542, width: 0.048, height: 0.077 },
    { kind: 'vent', x: 0.62, y: 0.603, width: 0.20, height: 0.12 },
    { kind: 'magnet', x: 0.395, y: 0.727, width: 0.125, height: 0.11 },
  ],
  keys: [
    { kind: 'bumper', x: 0.484, y: 0.536, width: 0.045, height: 0.072 },
    { kind: 'magnet', x: 0.60, y: 0.708, width: 0.13, height: 0.12 },
    { kind: 'gate', x: 0.50, y: 0.902, width: 0.31, height: 0.023, requiredHits: 3 },
  ],
  tower: [
    { kind: 'bumper', x: 0.46, y: 0.526, width: 0.051, height: 0.081 },
    { kind: 'magnet', x: 0.542, y: 0.644, width: 0.15, height: 0.13 },
    { kind: 'vault', x: 0.50, y: 0.915, width: 0.24, height: 0.025 },
  ],
};

function isPremiumTower(seed: number): boolean {
  // Select the award tier independently of the stream that builds the board.
  let hash = (seed >>> 0) ^ 0x674e208b;
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
  return ((hash ^ (hash >>> 16)) >>> 0) < 0x100000000 / 10;
}

function supportedFixture(kind: BoardKind, feature: BoardFeature & { kind: BattleFeatureKind }): typeof feature {
  if (feature.kind === 'bumper') {
    const x = kind === 'gap' ? 0.408 : kind === 'ledge' ? 0.562 : feature.x;
    return { ...feature, x, y: 0.63 };
  }
  if (kind === 'ledge' && feature.kind === 'magnet') return { ...feature, x: 0.626 };
  if (feature.kind === 'gate') {
    if (kind === 'keys') return { ...feature, y: 0.858 };
    if (kind === 'gap') return { ...feature, requiredHits: 3 };
  }
  return feature;
}

function seedClusteredBed(kind: BoardKind, template: LayoutTemplate, sample: () => number, toSide: (x: number) => number,
  addCoin: (x: number, y: number) => boolean): void {
  const spacing = COIN_RADIUS * 2 + 0.0009;
  const spill = kind === 'spill';
  const narrow = kind === 'gap' || kind === 'keys';
  const lanes = kind === 'gap' ? [0.584, 0.666] : template.pressureLanes ?? [];
  const length = kind === 'gap' ? 5 : 8;
  for (const center of lanes) {
    const front = (spill ? 1.907 : kind === 'gap' ? 1.947 : 1.955) + sample() * 0.014;
    const bow = (sample() - 0.5) * 0.132;
    const drift = (sample() - 0.5) * 0.054;
    let lastX = 0;
    let y = front;
    for (let step = 0; step < length; step += 1) {
      const t = step / (length - 1);
      const x = Math.sin(t * Math.PI) * bow + drift * t;
      if (step) y -= Math.sqrt(spacing ** 2 - (x - lastX) ** 2);
      addCoin(toSide(center + x / BOARD_WIDTH), y / BOARD_DEPTH);
      lastX = x;
    }
  }

  const fieldX = sample() * Math.PI * 2;
  const fieldY = sample() * Math.PI * 2;
  const density = (sample() - 0.5) * 0.095;
  const pockets = Array.from({ length: 5 }, (_, index) => ({
    x: 0.1 + (index + sample()) * 0.16,
    y: 0.51 + sample() * 0.36,
    width: 0.075 + sample() * 0.074,
    height: 0.082 + sample() * 0.092,
    fill: index % 2 ? -0.35 : 0.23,
  }));

  const tryCoin = (x: number, y: number) => addCoin(
    Math.max(0.076, Math.min(BOARD_WIDTH - 0.076, x)) / BOARD_WIDTH,
    Math.max(0.921, Math.min(spill ? 1.927 : 1.966, y)) / BOARD_DEPTH,
  );
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 23; col += 1) {
      const baseX = 0.142 + col * 0.137 + (row % 2) * 0.025;
      const baseY = 0.972 + row * 0.136;
      const warping = narrow && lane(baseX / BOARD_WIDTH, 0.5, 0.235) ? 0.68 : 1;
      const warpX = (Math.sin(row * 0.69 + baseX * 2.3 + fieldX) * 0.036 + (sample() - 0.5) * 0.052) * warping;
      const warpY = (Math.sin(baseX * 4.35 + row * 0.38 + fieldY) * 0.034 + (sample() - 0.5) * 0.044) * warping;
      const x = baseX + warpX;
      const y = baseY + warpY;
      let fill = template.fill(toSide(x / BOARD_WIDTH), y / BOARD_DEPTH) + density + (narrow ? 0.108 : 0.065);
      for (const pocket of pockets) {
        const dx = (x / BOARD_WIDTH - pocket.x) / pocket.width;
        const dy = (y / BOARD_DEPTH - pocket.y) / pocket.height;
        const weight = Math.max(0, 1 - dx * dx - dy * dy);
        fill += weight * pocket.fill;
      }
      if (sample() > fill) continue;
      // Follow the warped center first, then tuck into the available space.
      // Each probe still uses the actual clearance shared with the old bed.
      if (tryCoin(x, y) || tryCoin(baseX + warpX * 0.55, baseY + warpY * 0.45)) continue;
      const direction = (row + col) % 2 ? -1 : 1;
      if (tryCoin(x + direction * 0.031, y + 0.024) || tryCoin(x - direction * 0.026, y - 0.022)) continue;
      tryCoin(baseX + warpX * 0.16, baseY + warpY * 0.16);
    }
  }
}

function seedSupportedBed(kind: BoardKind, template: LayoutTemplate, sample: () => number,
  toSide: (x: number) => number, addCoin: (x: number, y: number) => boolean): void {
  const lanes = {
    ledge: [0.5, 0.30, 0.44, 0.64],
    gap: [0.36, 0.65, 0.73],
    spill: [0.32, 0.49, 0.57, 0.72],
    keys: [0.34, 0.46, 0.55, 0.69],
    tower: [0.29, 0.43, 0.57, 0.71],
  }[kind];
  const tryCoin = (x: number, y: number) => addCoin(toSide(x / BOARD_WIDTH), y / BOARD_DEPTH);
  const spacing = COIN_RADIUS * 2 + 0.0015;
  // Start close to the parked blade, then bend nearly touching coins around obstacles.
  for (const [index, laneX] of lanes.entries()) {
    const centralLedge = kind === 'ledge' && index === 0;
    let x = (laneX + (sample() - 0.5) * (centralLedge ? 0.040 : 0.028)) * BOARD_WIDTH;
    let y = LOWER_BED_REAR + sample() * (centralLedge ? 0.059 : 0.033);
    const lean = centralLedge ? -0.075 - sample() * 0.115 : (sample() - 0.5) * 0.66;
    const arc = (index % 2 === 0 ? 1 : -1) * (centralLedge ? 0.025 + sample() * 0.105 : 0.17 + sample() * 0.28);
    const front = (kind === 'gap' ? 1.856 : 1.953) + sample() * 0.020;
    if (!tryCoin(x, y)) continue;
    for (let step = 0; step < 6; step++) {
      const direction = lean + arc * Math.cos(step * 0.92);
      let next: readonly [number, number] | undefined;
      for (const offset of [0, -0.33, 0.33, -0.72, 0.72]) {
        const angle = direction + offset;
        const nx = x + Math.sin(angle) * spacing;
        const ny = y + Math.cos(angle) * spacing;
        if (ny <= front && tryCoin(nx, ny)) {
          next = [nx, ny];
          break;
        }
      }
      if (!next) break;
      [x, y] = next;
    }
  }

  const phase = sample() * Math.PI * 2;
  const density = (sample() - 0.5) * 0.18;
  const front = (kind === 'spill' ? 1.932 : kind === 'gap' ? 1.925 : 1.972) - sample() * 0.015;
  const boundedCoin = (x: number, y: number) => tryCoin(
    Math.max(0.077, Math.min(BOARD_WIDTH - 0.077, x)),
    Math.max(LOWER_BED_REAR, Math.min(front, y)),
  );
  const pockets = Array.from({ length: 5 }, (_, index) => ({
    x: (0.09 + (index + sample()) * 0.16) * BOARD_WIDTH,
    y: 1.29 + sample() * 0.65,
    radius: 0.20 + sample() * 0.23,
    fill: index % 2 ? -0.37 : 0.22,
  }));
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 23; col++) {
      const baseX = 0.144 + col * 0.137 + (row % 2 ? 0.030 : -0.026);
      const baseY = 1.267 + row * 0.135;
      const warpX = Math.sin(row * 0.87 + col * 0.35 + phase) * 0.045 + (sample() - 0.5) * 0.055;
      const warpY = Math.sin(col * 0.48 - row * 0.76 + phase) * 0.046 + (sample() - 0.5) * 0.043;
      const x = baseX + warpX;
      const y = baseY + warpY;
      let fill = template.fill(toSide(x / BOARD_WIDTH), y / BOARD_DEPTH) + density - 0.035;
      for (const pocket of pockets) {
        const dx = (x - pocket.x) / pocket.radius;
        const dy = (y - pocket.y) / (pocket.radius * 0.56);
        fill += Math.max(0, 1 - dx * dx - dy * dy) * pocket.fill;
      }
      if (sample() > fill) continue;
      if (boundedCoin(x, y) || boundedCoin(baseX + warpX * 0.55, baseY + warpY * 0.40)) continue;
      boundedCoin(baseX, baseY);
    }
  }
}

export function createBoard(seed: number, kind?: BoardKind, legacy = false,
  motion: PusherSnapshot['motion'] | 'legacy' = SUPPORTED_LIP_MOTION): BoardInstance {
  let random = (seed >>> 0) || 0xa8b7245d;
  function sample(): number {
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    return (random >>> 0) / 0x100000000;
  }

  const boardKind = kind ?? BOARD_KINDS[Math.floor(sample() * BOARD_KINDS.length)];
  const template = TEMPLATES[boardKind];
  const mirror = sample() < 0.5;
  const toSide = (x: number) => mirror ? 1 - x : x;
  const supported = !legacy && motion === SUPPORTED_LIP_MOTION;
  const leftWall = mirror ? template.rightWall : template.leftWall;
  const rightWall = mirror ? template.leftWall : template.rightWall;
  const features = template.features.filter((feature) => legacy || feature.kind !== 'block')
    .map((feature) => ({ ...feature, x: toSide(feature.x) }));
  const fixtures = legacy ? [] : BATTLE_FIXTURES[boardKind].map((feature, index) => {
    const positioned = supported ? supportedFixture(boardKind, feature) : feature;
    return {
      ...positioned, id: index + 1, x: toSide(positioned.x),
      ...(positioned.angle !== undefined && { angle: mirror ? -positioned.angle : positioned.angle }),
    };
  });
  features.push(...fixtures);

  for (const [x, start] of [[0.012, leftWall], [0.988, rightWall]]) {
    if (start < 0.95) {
      const width = boardKind === 'spill' ? 0.37 : 0.024;
      features.push({ kind: 'spill', x: x < 0.5 ? width / 2 : 1 - width / 2,
        y: (start + 0.95) / 2, width, height: 0.95 - start });
    }
  }

  const coins: PusherSnapshot['coins'] = [];
  const pieces: NonNullable<PusherSnapshot['pieces']> = [];
  const clustered = !legacy && motion === PARK_FORWARD_MOTION;
  let id = 1;
  const prizes = template.prizes.map((prize) => {
    const guarded = !legacy && prize.piece === 'tower';
    const x = toSide(prize.x + (sample() - 0.5) * 0.024);
    const keySetback = supported ? (prize.x > 0.5 ? 0.030 : 0.009) : 0.075;
    const depth = guarded ? 0.805 : !legacy && prize.piece === 'key' ? prize.y - keySetback : prize.y;
    const y = depth + (sample() - 0.5) * 0.015;
    const value = guarded ? (isPremiumTower(seed) ? PREMIUM_TOWER_VALUE : 6) : prize.value;
    return { ...prize, x, y, value };
  });

  for (const prize of prizes) {
    coins.push([id, prize.x * BOARD_WIDTH, prize.y * BOARD_DEPTH, 0, 0, 0, 0]);
    pieces.push({ id, piece: prize.piece, value: prize.value });
    id += 1;
  }

  function addCoin(x: number, y: number): boolean {
    if (features.some((feature) => {
      if (feature.kind === 'spill') return feature.width > 0.05
        && Math.abs(x - feature.x) < feature.width / 2 + 0.015 && y > feature.y - feature.height / 2 - 0.015;
      const dx = (x - feature.x) * BOARD_WIDTH;
      const dy = (y - feature.y) * BOARD_DEPTH;
      const cos = Math.cos(feature.angle ?? 0);
      const sin = Math.sin(feature.angle ?? 0);
      return Math.abs(dx * cos + dy * sin) < feature.width * BOARD_WIDTH / 2 + COIN_RADIUS + 0.008
        && Math.abs(dy * cos - dx * sin) < feature.height * BOARD_DEPTH / 2 + COIN_RADIUS + 0.008;
    })) return false;
    if (prizes.some((prize) => Math.hypot((x - prize.x) * BOARD_WIDTH, (y - prize.y) * BOARD_DEPTH)
      < prizeClearance[prize.piece] + COIN_RADIUS)) return false;
    if (coins.some((coin) => Math.hypot(x * BOARD_WIDTH - coin[1], y * BOARD_DEPTH - coin[2]) < COIN_RADIUS * 2 + 0.0005)) return false;
    coins.push([id++, x * BOARD_WIDTH, y * BOARD_DEPTH, 0, 0, sample() * Math.PI, 0]);
    return true;
  }

  if (supported) {
    seedSupportedBed(boardKind, template, sample, toSide, addCoin);
  } else if (clustered) {
    seedClusteredBed(boardKind, template, sample, toSide, addCoin);
  } else {
    for (const x of template.pressureLanes ?? []) {
      const front = 1.96 + (sample() - 0.5) * 0.02;
      for (let row = 0; row < 8; row += 1) addCoin(toSide(x), (front - row * 0.1329) / BOARD_DEPTH);
    }

    // Old unopened spins must still derive the same saved board from their seed.
    const density = (sample() - 0.5) * 0.14;
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 23; col += 1) {
        const x = (0.142 + col * 0.137 + (row % 2) * 0.025 + (sample() - 0.5) * 0.004) / BOARD_WIDTH;
        const y = (0.974 + row * 0.136 + (sample() - 0.5) * 0.004) / BOARD_DEPTH;
        if (sample() > template.fill(toSide(x), y) + density) continue;
        addCoin(x, y);
      }
    }
  }

  const snapshot: PusherSnapshot = {
    version: 1, phase: 0, remainderMs: 0, random: random >>> 0, nextId: id,
    pending: [], coins, pieces, layout: { kind: boardKind, features, leftWall, rightWall },
    ...(clustered && { motion: PARK_FORWARD_MOTION }),
    ...(supported && { motion: SUPPORTED_LIP_MOTION }),
    ...(!legacy && { battle: {
      tick: 0, charges: 0, vaultOpened: false, struckCoins: 0,
      fixtures: fixtures.map(({ id }) => ({ id, hits: 0, cooldown: 0, spent: false })),
    } }),
  };
  return { kind: boardKind, snapshot, features };
}
