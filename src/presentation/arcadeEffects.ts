import { Container, Graphics, Text, type Texture } from 'pixi.js';
import { GlowFilter } from 'pixi-filters/glow';
import {
  createPixiParticleEffect,
  type CreatePixiParticleEffectOptions,
} from '../vendor/geminant-particles/index.js';
import { pixelTexture } from '../assets/pixel/cabinetArt';
import { DESIGN_WIDTH } from '../config/layout';
import { translate } from '../services/localization';
import { createPixelFx } from './pixelFx';
import type { BattleEvent } from '../game/physics/pusher';
import { createSlotWinLabels, type SlotWinLine } from './slotWinLabels';
import { createCabinetContactMarks } from './cabinetContactMarks';
import { drawFixtureImpact, type FixtureImpactSize } from './fixtureImpactArt';

type Position = Readonly<{ x: number; y: number }>;
export type SlotWinGrade = 'small' | 'medium' | 'big' | 'jackpot';
export type SlotWinFrame = { age: number; fade: number; grade: SlotWinGrade; lineBeatMs: number };
type SlotWinCues = {
  ribbon(): void;
  line(index: number): void;
  result(): void;
  amountImpact(): void;
};
type SlotCelebration = SlotWinFrame & {
  amount: number;
  lines: readonly SlotWinLine[];
  cells: { point: Position; lineIndex: number }[];
  nextLine: number;
  resultPlayed: boolean;
  amountImpactPlayed: boolean;
  cues: SlotWinCues;
};
type SlotRibbonRun = {
  grade: SlotWinGrade;
  age: number;
  nextFall: number;
  nextLaunch: number;
  amountBurstAt?: number;
};
type BurstOptions = Omit<CreatePixiParticleEffectOptions, 'texture' | 'main'> & {
  main: NonNullable<CreatePixiParticleEffectOptions['main']>;
};

const UP = -Math.PI / 2;
const HATCH = { x: 540, y: 927 };
const COLLECTOR = { x: 540, y: 1495 };
const PARTICLE_DENSITY = 10;
const CAPACITY = 72;
const EMIT_LIMIT = 24;
const PUSH_CUE_MS = 340;
const PRIZE_CUE_MS = 420;
const PAYOUT_CUE_MS = 1160;
const SLOT_LINE_BEAT_MS = 92;
const SLOT_RESULT_DELAY_MS = 125;
const SLOT_COUNT_UP_MS = 300;
const SLOT_COUNT_STEP_MS = 20;
const SLOT_REWARD_Y = 777;
const RIBBON_START_MS = 75;
const RISING_RIBBON_START_MS = 160;
const RIBBON_SPAWN_LANES = 11;
const FALLING_RIBBON_COUNT_MULTIPLIER = 2;
const RISING_RIBBON_COUNT_MULTIPLIER = 4;
const MAX_ACTIVE_RIBBONS = 420;
const RIBBON_DURATION_MULTIPLIER = 2;
const RISING_RIBBON_SCHEDULE_MULTIPLIER = RIBBON_DURATION_MULTIPLIER * 2;
const WIN_RIBBON_DENSITY = 2;
const RISING_RIBBON_DENSITY = 8;
const RIBBON_TINT = { gold: 0xffca3d, coral: 0xff8852, cream: 0xfff1c5 } as const;
const RIBBON_BURST = { big: 5, jackpot: 7, arrival: 5 } as const;
const REEL_RIBBON_BURST = { small: 10, medium: 14, big: 18, jackpot: 24 } as const;
const RIBBON_LAUNCH_ORDER = [0, 1, 2, 5, 3, 0, 1, 2, 6, 4] as const;
const RISING_RIBBON_LIFETIME = 3.2;
type Attack = BattleEvent['kind'];

function ribbonSchedule(baseCount: number, baseInterval: number, density = WIN_RIBBON_DENSITY,
  durationMultiplier = RIBBON_DURATION_MULTIPLIER) {
  const count = baseCount * density;
  const span = (baseCount - 1) * baseInterval * durationMultiplier;
  return { count, span };
}

const SLOT_STYLE = {
  small: { life: 1260, color: 0xeaa34f, core: 0xffe6af, glow: 0,
    ribbonSpan: 760, falling: ribbonSchedule(3, 75, 1), rising: { count: 0, span: 0 } },
  medium: { life: 1620, color: 0xe3bf69, core: 0xffedbb, glow: 0.8,
    ribbonSpan: 790, falling: ribbonSchedule(10, 55, 1), rising: { count: 0, span: 0 } },
  big: { life: 1900, color: 0xffba4e, core: 0xffedba, glow: 1.45,
    ribbonSpan: 865, falling: ribbonSchedule(27, 62),
    rising: ribbonSchedule(9, 86, RISING_RIBBON_DENSITY, RISING_RIBBON_SCHEDULE_MULTIPLIER) },
  jackpot: { life: 2400, color: 0xffc75f, core: 0xfff5d4, glow: 2.2,
    ribbonSpan: 925, falling: ribbonSchedule(53, 42),
    rising: ribbonSchedule(12, 74, RISING_RIBBON_DENSITY, RISING_RIBBON_SCHEDULE_MULTIPLIER) },
} as const;

const unitInterval = (value: number) => Math.max(0, Math.min(1, value));
const slotRewardAt = (lineCount: number) => 82 + Math.min(2, lineCount - 1) * 48;

function createJackpotHeader() {
  const header = new Graphics({ label: 'gold jackpot marquee', eventMode: 'none', visible: false });
  header.position.set(DESIGN_WIDTH / 2, 193);
  header.chamferRect(-357, -28, 714, 61, 26).fill('#251810')
    .chamferRect(-353, -33, 706, 60, 25).fill('#e5b260')
    .chamferRect(-344, -28, 688, 50, 21).fill('#78461f')
    .chamferRect(-338, -24, 676, 42, 17).fill('#b3712c')
    .rect(-315, -26, 630, 3).fill('#fff1bc');
  for (const direction of [-1, 1]) {
    for (const x of [126, 208, 293]) {
      const at = direction * x;
      header.chamferRect(at - 12, -15, 24, 24, 6).fill('#744016')
        .chamferRect(at - 9, -13, 18, 18, 5).fill('#ffbf54')
        .rect(at - 4, -11, 7, 4).fill('#fff0ba');
    }
    const dx = direction * 88;
    for (const y of [-20, -1, 15]) {
      header.moveTo(direction * 61, 5).lineTo(dx, y)
        .stroke({ color: '#ffe0a0', width: 3 });
    }
  }
  header.chamferRect(-66, -53, 132, 87, 23).fill('#422418')
    .chamferRect(-62, -51, 124, 77, 21).fill('#f0c278')
    .chamferRect(-55, -45, 110, 65, 16).fill('#78441e')
    .poly([-38, -34, -21, -20, 0, -44, 21, -20, 38, -34, 30, 7, -30, 7]).fill('#ffd06d')
    .poly([-29, -25, -19, -14, 0, -34, 19, -14, 29, -25, 23, -1, -23, -1]).fill('#ffe8aa')
    .rect(-29, 10, 58, 4).fill('#ffdb89');
  return header;
}

function traceSlotLine(graphic: Graphics, line: readonly Position[], progress: number, color: number, alpha: number,
  width: number): void {
  const travel = unitInterval(progress) * (line.length - 1);
  for (let index = 0; index < line.length - 1 && index < travel; index += 1) {
    const from = line[index];
    const to = line[index + 1];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const enter = 0.40;
    const leave = enter + unitInterval(travel - index) * 0.20;
    graphic.moveTo(from.x + dx * enter, from.y + dy * enter)
      .lineTo(from.x + dx * leave, from.y + dy * leave)
      .stroke({ color, width, alpha });
  }
}

const ATTACK_STYLE = {
  strike: { color: 0xffcd77, core: 0xfff2c0, life: 355, sparks: 20, spread: 1.6, direction: Math.PI / 2, seed: 71 },
  bounce: { color: 0xb8ab6d, core: 0xffdc96, life: 400, sparks: 16, spread: 4.4, direction: Math.PI / 2, seed: 37 },
  magnet: { color: 0xeaa546, core: 0xffebbc, life: 550, sparks: 0, spread: 0, direction: 0, seed: 91 },
  vent: { color: 0xec5a58, core: 0xffa580, life: 540, sparks: 22, spread: 1.9, direction: 0, seed: 63 },
  break: { color: 0xfbb56d, core: 0xfff0ad, life: 580, sparks: 0, spread: 0, direction: 0, seed: 101 },
  vault: { color: 0xffc24e, core: 0xffffcc, life: 720, sparks: 24, spread: Math.PI * 2, direction: 0, seed: 121 },
} as const;

const DUST: BurstOptions = {
  main: { startLifetime: 0.21, randomSeed: 19, startSpeed: { min: 52, max: 146 },
    startScale: { min: 0.65, max: 1.15 }, startAlpha: 0.64, startTint: 0xc3a88d },
  shape: { shapeType: 'rectangle', width: 26, height: 4, directionRadians: UP, spreadRadians: Math.PI * 1.25 },
  forceOverLifetime: { y: 390 },
  colorOverLifetime: { endTint: 0x816765, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.55 },
};

const RELEASE: BurstOptions = {
  main: { startLifetime: 0.47, randomSeed: 71, startSpeed: { min: 145, max: 390 },
    startScale: { min: 1.7, max: 3.3 }, startAlpha: 0.98, startTint: 0xffdc96 },
  shape: { shapeType: 'rectangle', width: 160, height: 6, directionRadians: Math.PI / 2, spreadRadians: Math.PI * 0.88 },
  forceOverLifetime: { y: 260 },
  colorOverLifetime: { endTint: 0xb7653a, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.5 },
};

const PAYLINE: BurstOptions = {
  main: { startLifetime: 0.38, randomSeed: 11, startSpeed: { min: 130, max: 276 },
    startScale: { min: 1, max: 2.25 }, startTint: 0xffe093 },
  shape: { shapeType: 'circle', radius: 18, directionRadians: UP, spreadRadians: Math.PI * 0.94 },
  forceOverLifetime: { y: 270 },
  colorOverLifetime: { endTint: 0xef9156, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.45 },
};

const WIN_RIBBON: BurstOptions = {
  main: {
    startLifetime: 1.72 * RIBBON_DURATION_MULTIPLIER,
    startSpeed: { min: 215, max: 330 },
    startRotationRadians: { min: -1.25, max: 1.25 }, startScale: { min: 0.75, max: 2.65 },
    startTint: RIBBON_TINT.gold, randomSeed: 211,
  },
  shape: { shapeType: 'rectangle', width: 96, height: 46, directionRadians: Math.PI / 2, spreadRadians: Math.PI * 0.28 },
  forceOverLifetime: { y: 245 / RIBBON_DURATION_MULTIPLIER ** 2 },
  rotationOverLifetime: { angularSpeedRadians: 1.85 / RIBBON_DURATION_MULTIPLIER },
  colorOverLifetime: { endAlphaFactor: 0.15 },
  sizeOverLifetime: { endScaleFactor: 0.84 },
};

const JACKPOT: BurstOptions = {
  main: { startLifetime: 0.52, randomSeed: 59, startSpeed: { min: 165, max: 333 },
    startScale: { min: 1.05, max: 2.55 }, startTint: 0xfff5d5 },
  shape: { shapeType: 'circle', radius: 23, directionRadians: UP, spreadRadians: Math.PI * 1.15 },
  forceOverLifetime: { y: 330 },
  colorOverLifetime: { endTint: 0xff985a, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.48 },
};

const EMBERS: BurstOptions = {
  main: { startLifetime: 0.56, randomSeed: 97, startSpeed: { min: 138, max: 315 },
    startScale: { min: 0.95, max: 1.65 }, startRotationRadians: { min: -0.95, max: 0.95 }, startTint: 0xffab64 },
  shape: { shapeType: 'rectangle', width: 50, height: 6, directionRadians: UP, spreadRadians: Math.PI * 1.78 },
  forceOverLifetime: { y: 465 },
  colorOverLifetime: { endTint: 0xe34a5b, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.5 },
  rotationOverLifetime: { angularSpeedRadians: 2 },
};

const COLLECT: BurstOptions = {
  main: { startLifetime: 0.42, randomSeed: 31, startSpeed: { min: 138, max: 295 },
    startScale: { min: 1.1, max: 2.45 }, startTint: 0xffda8c },
  shape: { shapeType: 'rectangle', width: 60, height: 8, directionRadians: UP, spreadRadians: Math.PI * 1.42 },
  forceOverLifetime: { y: 305 },
  colorOverLifetime: { endTint: 0xb86a37, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.55 },
};

const WALLET: BurstOptions = {
  main: { startLifetime: 0.46, randomSeed: 81, startSpeed: { min: 110, max: 240 },
    startScale: { min: 1.3, max: 2.9 }, startTint: 0xffefbd, startAlpha: 0.98 },
  shape: { shapeType: 'circle', radius: 18, directionRadians: UP, spreadRadians: Math.PI * 2 },
  forceOverLifetime: { y: 135 },
  colorOverLifetime: { endTint: 0xffb54f, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.35 },
};

const TRAIL: BurstOptions = {
  main: { startLifetime: 0.23, randomSeed: 16, startSpeed: { min: 22, max: 86 },
    startScale: { min: 0.9, max: 1.65 }, startTint: 0xffd58a, startAlpha: 0.92 },
  shape: { shapeType: 'circle', radius: 9, directionRadians: Math.PI / 2, spreadRadians: Math.PI },
  colorOverLifetime: { endTint: 0xce8950, endAlphaFactor: 0 },
  sizeOverLifetime: { endScaleFactor: 0.25 },
};

function spillOptions(direction: -1 | 1): BurstOptions {
  return {
    main: { startLifetime: 0.23, randomSeed: 103, startSpeed: { min: 65, max: 155 },
      startScale: { min: 0.65, max: 1.15 }, startTint: 0xc68765, startAlpha: 0.64 },
    shape: { shapeType: 'rectangle', width: 8, height: 12,
      directionRadians: direction < 0 ? Math.PI * 0.92 : Math.PI * 0.08, spreadRadians: 0.32 },
    forceOverLifetime: { y: 165 },
    colorOverLifetime: { endTint: 0x3d2b1e, endAlphaFactor: 0 },
    sizeOverLifetime: { endScaleFactor: 0.32 },
  };
}

export function createArcadeEffects(
  parent: Container, texture: Texture, boardParent: Container, reserveParent: Container,
  reelCelebration: { layer: Container; resultLayer: Container; outlet: Position; reelOutlets: readonly [Position, Position] },
) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pixelFx = createPixelFx(parent, boardParent);
  const contactMarks = createCabinetContactMarks(parent, boardParent, motion);
  const chip = pixelTexture('cabinet metal chip', 9, 5, (p) => {
    p.pattern([
      '...mmm...',
      '.mmhhmm..',
      'mhhhhhhmm',
      '.llhhhml.',
      '...lll...',
    ], { l: '#655c54', m: '#a29685', h: '#ffffff' }, 0, 0);
  });
  const star = pixelTexture('jackpot stepped star', 13, 13, (p) => {
    p.pattern([
      '......m......',
      '......m......',
      '.....mhm.....',
      '.....mhm.....',
      '....mhhhm....',
      '..mmhhhhhmm..',
      'mmhhhhhhhhhmm',
      '..mmhhhhhmm..',
      '....mhhhm....',
      '.....mhm.....',
      '.....mhm.....',
      '......m......',
      '......m......',
    ], { m: '#b3a38b', h: '#ffffff' }, 0, 0);
  });
  const ribbon = pixelTexture('folded bakery celebration ribbon', 13, 30, (p) => {
    p.poly('#946e55', [[0, 1], [8, 0], [13, 6], [10, 13], [6, 17], [6, 21], [12, 26], [7, 30],
      [2, 26], [0, 21], [2, 15], [7, 9], [6, 6]]);
    p.poly('#fff7e4', [[0, 1], [8, 0], [13, 6], [9, 11], [7, 9], [6, 6], [2, 5]]);
    p.poly('#d7b79e', [[9, 10], [10, 13], [6, 17], [6, 21], [2, 25], [0, 21], [2, 15]]);
    p.poly('#fff0d9', [[6, 21], [12, 26], [7, 29], [2, 25]]);
    p.poly('#fffdf2', [[2, 2], [7, 1], [9, 3], [3, 4]]);
  });

  function burst(stamp: Texture, options: BurstOptions, target = parent, capacity = CAPACITY, countMultiplier = PARTICLE_DENSITY) {
    const maxParticles = capacity * countMultiplier;
    const maxBirthsPerUpdate = EMIT_LIMIT * countMultiplier;
    const { system, container } = createPixiParticleEffect({
      ...options,
      texture: stamp,
      main: { ...options.main, maxParticles, maxBirthsPerUpdate },
    });
    container.eventMode = 'none';
    target.addChild(container);
    system.play();
    return {
      get active() { return system.particleCount > 0; },
      get count() { return system.particleCount; },
      emit(at: Position, count: number, limit = maxBirthsPerUpdate) {
        const budget = Math.min(limit, maxBirthsPerUpdate, maxParticles - system.particleCount);
        const scaled = Math.max(1, Math.round(count * (motion.matches ? 0.36 : 1))) * countMultiplier;
        if (budget > 0) {
          // Origin is applied on birth, so existing sparks continue where they were emitted.
          system.setOrigin(at.x, at.y);
          system.emit(Math.min(budget, scaled));
        }
      },
      update(seconds: number) {
        if (system.particleCount) system.update(seconds);
      },
      clear() {
        system.reset();
        system.play();
      },
      destroy() { system.destroy(); },
    };
  }

  const dust = burst(chip, DUST);
  const landDust = burst(chip, DUST, boardParent);
  const coinImpact = burst(texture, {
    ...COLLECT,
    main: { ...COLLECT.main, startLifetime: 0.29, startSpeed: { min: 146, max: 278 } },
    shape: { shapeType: 'rectangle', width: 36, height: 4, directionRadians: UP, spreadRadians: Math.PI * 1.6 },
  }, boardParent);
  const release = burst(chip, RELEASE);
  const payline = burst(texture, PAYLINE);
  const reelSparks = burst(star, {
    ...PAYLINE,
    main: { ...PAYLINE.main, startLifetime: 0.32, randomSeed: 177, startScale: { min: 0.8, max: 1.55 } },
    shape: { shapeType: 'circle', radius: 18, directionRadians: UP, spreadRadians: Math.PI * 1.4 },
  }, reelCelebration.layer, 60);
  const ribbonLayer = new Container({ label: 'slot win ribbons', eventMode: 'none', visible: false });
  const goldRibbon = burst(ribbon, WIN_RIBBON, ribbonLayer, CAPACITY, FALLING_RIBBON_COUNT_MULTIPLIER);
  const redRibbon = burst(ribbon, {
    ...WIN_RIBBON,
    main: { ...WIN_RIBBON.main, startTint: RIBBON_TINT.coral, randomSeed: 227 },
    rotationOverLifetime: { angularSpeedRadians: -1.65 / RIBBON_DURATION_MULTIPLIER },
  }, ribbonLayer, CAPACITY, FALLING_RIBBON_COUNT_MULTIPLIER);
  const creamRibbon = burst(ribbon, {
    ...WIN_RIBBON,
    main: { ...WIN_RIBBON.main, startTint: RIBBON_TINT.cream, randomSeed: 241 },
    rotationOverLifetime: { angularSpeedRadians: 1.25 / RIBBON_DURATION_MULTIPLIER },
  }, ribbonLayer, CAPACITY, FALLING_RIBBON_COUNT_MULTIPLIER);
  const middleLauncherY = reelCelebration.outlet.y + 110;
  const ribbonLaunchers = [
    { origin: { x: 96, y: 714 }, tint: RIBBON_TINT.gold, direction: UP + 0.57, lateralForce: -220, seed: 257, spin: 2.05 },
    { origin: { x: DESIGN_WIDTH - 96, y: 714 }, tint: RIBBON_TINT.coral, direction: UP - 0.57, lateralForce: 220, seed: 263, spin: -2.05 },
    { origin: reelCelebration.outlet, tint: RIBBON_TINT.cream, direction: UP, lateralForce: 0, seed: 269, spin: 1.55 },
    { origin: { x: DESIGN_WIDTH / 3, y: middleLauncherY }, tint: RIBBON_TINT.coral,
      direction: UP + 0.9, lateralForce: -365, spread: 0.36, seed: 271, spin: -1.72 },
    { origin: { x: DESIGN_WIDTH * 2 / 3, y: middleLauncherY }, tint: RIBBON_TINT.gold,
      direction: UP - 0.9, lateralForce: 365, spread: 0.36, seed: 277, spin: 1.72 },
    { origin: reelCelebration.reelOutlets[0], tint: RIBBON_TINT.gold,
      direction: UP + 1.1, lateralForce: -365, spread: 0.25, seed: 281, spin: 1.72 },
    { origin: reelCelebration.reelOutlets[1], tint: RIBBON_TINT.coral,
      direction: UP - 1.1, lateralForce: 365, spread: 0.25, seed: 283, spin: -1.72 },
  ];
  const launchRounds = Math.ceil(SLOT_STYLE.jackpot.rising.count / RIBBON_LAUNCH_ORDER.length);
  const launchCounts = ribbonLaunchers.map(() => 0);
  const risingRibbons = ribbonLaunchers.map(({ origin, tint, direction, lateralForce, spread = 0.52, seed, spin }, index) => {
    const launchesPerRound = RIBBON_LAUNCH_ORDER.filter((port) => port === index).length;
    const burstCapacity = index < 2 ? RIBBON_BURST.jackpot + RIBBON_BURST.arrival : 0;
    return {
      origin,
      effect: burst(ribbon, {
        ...WIN_RIBBON,
        main: { ...WIN_RIBBON.main, startLifetime: RISING_RIBBON_LIFETIME,
          startSpeed: { min: 580, max: 810 },
          startScale: { min: 0.9, max: 3.05 }, startTint: tint, randomSeed: seed },
        shape: { shapeType: 'rectangle', width: 70, height: 25, directionRadians: direction, spreadRadians: Math.PI * spread },
        forceOverLifetime: { x: lateralForce, y: 430 },
        rotationOverLifetime: { angularSpeedRadians: spin / RIBBON_DURATION_MULTIPLIER },
      }, ribbonLayer, launchRounds * launchesPerRound + burstCapacity, RISING_RIBBON_COUNT_MULTIPLIER),
    };
  });
  const reelRibbonCenter = { x: DESIGN_WIDTH / 2, y: reelCelebration.reelOutlets[0].y };
  const reelRibbonBurst = Object.values(RIBBON_TINT).map((tint, index) => burst(ribbon, {
    ...WIN_RIBBON,
    main: { ...WIN_RIBBON.main, startLifetime: 2.25, startTint: tint, randomSeed: 307 + index,
      startSpeed: { min: 245, max: 555 }, startScale: { min: 0.8, max: 2.8 } },
    shape: { shapeType: 'circle', radius: 16, directionRadians: UP, spreadRadians: Math.PI * 2 },
    forceOverLifetime: { y: 265 },
    rotationOverLifetime: { angularSpeedRadians: index === 1 ? -2.2 : 1.9 },
    colorOverLifetime: { endAlphaFactor: 0 },
  }, ribbonLayer, CAPACITY, 1));
  const collect = burst(texture, COLLECT);
  const chipImpact = burst(chip, {
    ...COLLECT,
    main: { ...COLLECT.main, randomSeed: 49, startTint: 0xf0ae65 },
    shape: { shapeType: 'rectangle', width: 86, height: 4, directionRadians: UP, spreadRadians: Math.PI * 1.8 },
  });
  const ballImpact = burst(texture, {
    ...COLLECT,
    main: { ...COLLECT.main, randomSeed: 53, startLifetime: 0.49, startTint: 0xd6d8b3 },
    shape: { shapeType: 'circle', radius: 14, directionRadians: UP, spreadRadians: Math.PI * 0.92 },
    colorOverLifetime: { endTint: 0x829173, endAlphaFactor: 0 },
  });
  const boardEmbers = burst(chip, EMBERS, boardParent);
  const jackpot = burst(star, JACKPOT);
  const wallet = burst(star, WALLET);
  const trail = burst(chip, TRAIL);
  const spillLeft = burst(chip, spillOptions(-1));
  const spillRight = burst(chip, spillOptions(1));
  const socketHit = burst(texture, {
    main: { startLifetime: 0.16, randomSeed: 43, startSpeed: { min: 85, max: 173 },
      startScale: { min: 0.56, max: 1.18 }, startTint: 0xfff0bc },
    shape: { shapeType: 'rectangle', width: 24, height: 7, directionRadians: UP, spreadRadians: Math.PI * 1.4 },
    colorOverLifetime: { endTint: 0xc97c59, endAlphaFactor: 0 },
    sizeOverLifetime: { endScaleFactor: 0.4 },
  }, reserveParent);
  const reserveCascade = burst(texture, {
    main: { startLifetime: 0.38, randomSeed: 89, startSpeed: { min: 87, max: 204 },
      startScale: { min: 0.7, max: 1.8 }, startTint: 0x9df9ec },
    shape: { shapeType: 'rectangle', width: 40, height: 12, directionRadians: UP, spreadRadians: Math.PI * 1.5 },
    colorOverLifetime: { endTint: 0xaf83f7, endAlphaFactor: 0 },
    sizeOverLifetime: { endScaleFactor: 0.48 },
  }, reserveParent);
  const reserveCrown = burst(star, {
    main: { startLifetime: 0.46, randomSeed: 107, startSpeed: { min: 105, max: 219 },
      startScale: { min: 0.53, max: 1.34 }, startTint: 0xfff4c8 },
    shape: { shapeType: 'circle', radius: 16, directionRadians: UP, spreadRadians: Math.PI * 2 },
    colorOverLifetime: { endTint: 0xffa64e, endAlphaFactor: 0 },
    sizeOverLifetime: { endScaleFactor: 0.27 },
  }, reserveParent);
  const attacks = new Map((Object.keys(ATTACK_STYLE) as Attack[]).filter((kind) => ATTACK_STYLE[kind].sparks > 0).map((kind) => {
    const style = ATTACK_STYLE[kind];
    return [kind, burst(kind === 'vault' ? star : chip, {
      main: {
        startLifetime: style.life / 1000 * 1.35, randomSeed: style.seed,
        startSpeed: { min: 175, max: 460 }, startScale: { min: 1, max: kind === 'vault' ? 3.8 : 2.5 },
        startTint: style.core, startAlpha: 0.95, startRotationRadians: { min: -1.6, max: 1.6 },
      },
      shape: { shapeType: 'circle', radius: 15, directionRadians: style.direction, spreadRadians: style.spread },
      forceOverLifetime: { y: kind === 'strike' ? 430 : 220 },
      colorOverLifetime: { endAlphaFactor: 0, endTint: style.color },
      sizeOverLifetime: { endScaleFactor: 0.48 },
      rotationOverLifetime: { angularSpeedRadians: 5 },
    }, boardParent)] as const;
  }));
  const ventLeft = burst(chip, {
    main: { startLifetime: 0.42, randomSeed: 69, startSpeed: { min: 150, max: 434 },
      startScale: { min: 1, max: 2.65 }, startTint: 0xff9a73 },
    shape: { shapeType: 'circle', radius: 15, directionRadians: Math.PI, spreadRadians: 1.55 },
    forceOverLifetime: { y: 280 },
    colorOverLifetime: { endAlphaFactor: 0, endTint: 0xcd425a },
  }, boardParent);
  const gateChips = [-1, 1].map(side => ({
    side,
    effect: burst(chip, {
      main: { startLifetime: 0.46, randomSeed: 101 + side, startSpeed: { min: 165, max: 388 },
        startScale: { min: 1.65, max: 3.25 }, startTint: 0xeaa660 },
      shape: { shapeType: 'rectangle', width: 23, height: 13, directionRadians: side < 0 ? Math.PI : 0, spreadRadians: 1.52 },
      forceOverLifetime: { y: 376 },
      colorOverLifetime: { endTint: 0x9a5234, endAlphaFactor: 0 },
      rotationOverLifetime: { angularSpeedRadians: 8 * side },
    }, boardParent),
  }));
  const fallingRibbons = [goldRibbon, redRibbon, creamRibbon];
  const ribbons = [...fallingRibbons, ...risingRibbons.map(({ effect }) => effect), ...reelRibbonBurst];
  const bursts = [dust, landDust, coinImpact, release, payline, reelSparks, ...ribbons,
    collect, chipImpact, ballImpact, boardEmbers, jackpot, wallet, trail,
    spillLeft, spillRight, socketHit, reserveCascade, reserveCrown, ...attacks.values(), ventLeft,
    ...gateChips.map(({ effect }) => effect)];
  const slotAccent = new Graphics({ label: 'slot payline celebration' });
  const slotReward = new Container({ label: 'slot win amount', eventMode: 'none', visible: false });
  const slotRewardPlate = new Graphics();
  const slotRewardShine = new Graphics();
  const slotRewardText = new Text({
    style: { fontFamily: ['Consolas', 'monospace'], fontSize: 68, fontWeight: '900', fill: '#fff3c7',
      stroke: { color: '#4b2415', width: 7 } },
  });
  slotRewardText.anchor.set(0.5);
  slotReward.addChild(slotRewardPlate, slotRewardShine, slotRewardText);
  const jackpotHeader = createJackpotHeader();
  const mechanicalMark = new Graphics({ label: 'coin entry and empty push signal', eventMode: 'none' });
  const prizeMark = new Graphics({ label: 'tray prize contact mark', eventMode: 'none' });
  const payoutMark = new Graphics({ label: 'tray payout rays', eventMode: 'none' });
  const stopMarks = Array.from({ length: 3 }, () => ({
    graphic: new Graphics({ label: 'reel stop lights', eventMode: 'none' }), remaining: 0,
  }));
  const keyMarks = [false, true].map((pair) => ({
    graphic: new Graphics({ label: 'key socket light trail', eventMode: 'none' }),
    pair, age: 0, path: null as { from: Position; to: Position } | null,
  }));
  let towerEncore: { at: Position; delay: number } | undefined;
  parent.addChild(...stopMarks.map(({ graphic }) => graphic), ...keyMarks.map(({ graphic }) => graphic));
  const amountText = new Text({
    label: 'tray payout amount', eventMode: 'none', visible: false,
    style: {
      fontFamily: ['Consolas', 'monospace'], fontSize: 88, fontWeight: '900', fill: '#ffdf8c',
      stroke: { color: '#352015', width: 12 },
    },
  });
  amountText.anchor.set(0.5);
  parent.addChild(mechanicalMark, prizeMark, payoutMark, amountText);
  let mechanicalLife = 0;
  let prizeLife = 0;
  let amountAge = 0;
  let amountY = 0;
  let amountScale = 1;
  let emptyPush = false;
  let collectBurstRemaining = 0;
  slotAccent.eventMode = 'none';
  slotAccent.visible = false;
  parent.addChild(slotAccent);
  reelCelebration.resultLayer.addChild(ribbonLayer, jackpotHeader, slotReward);
  const slotLabels = createSlotWinLabels(reelCelebration.resultLayer);
  const slotGlow = new GlowFilter({ distance: 9, outerStrength: 1.5, color: 0xffd58b, quality: 0.15 });
  const slotFilters = [slotGlow];
  let slotCelebration: SlotCelebration | undefined;
  let slotRibbons: SlotRibbonRun | undefined;
  const waves: Array<{ kind: Attack; origin: Position; power: number; age: number; releasing: boolean;
    gateHits?: number; fixture?: FixtureImpactSize; graphic: Graphics }> = [];

  function stopSlotCelebration(): void {
    slotCelebration = undefined;
    slotAccent.filters = null;
    slotAccent.clear();
    slotAccent.visible = false;
    slotReward.visible = false;
    jackpotHeader.visible = false;
    slotLabels.clear();
  }

  function clearRibbons(): void {
    slotRibbons = undefined;
    for (const effect of ribbons) if (effect.active) effect.clear();
    ribbonLayer.visible = false;
  }

  function emitRibbon(effect: (typeof ribbons)[number], at: Position, count: number): void {
    const active = ribbons.reduce((total, ribbon) => total + ribbon.count, 0);
    effect.emit(at, count, MAX_ACTIVE_RIBBONS - active);
  }

  function startSlotRibbons(grade: SlotWinGrade, lineCount: number): void {
    if (motion.matches) return;
    slotRibbons = { grade, age: 0, nextFall: 0, nextLaunch: 0,
      amountBurstAt: grade === 'big' || grade === 'jackpot' ? slotRewardAt(lineCount) + SLOT_COUNT_UP_MS : undefined };
    for (const effect of reelRibbonBurst) emitRibbon(effect, reelRibbonCenter, REEL_RIBBON_BURST[grade]);
    ribbonLayer.visible = ribbons.some((effect) => effect.active);
  }

  function dropWinRibbon(index: number, span: number): void {
    if (motion.matches) return;
    // Visit separated points across the cabinet before returning to the same lane.
    const lane = (index * 4 + 5) % RIBBON_SPAWN_LANES;
    const offset = (lane + 0.5) / RIBBON_SPAWN_LANES - 0.5;
    const x = DESIGN_WIDTH / 2 + offset * span;
    const y = 9 + (index % 4) * 8;
    const effect = fallingRibbons[(index + Math.floor(index / fallingRibbons.length)) % fallingRibbons.length];
    emitRibbon(effect, { x, y }, 1);
  }

  function drawSlotCelebration(celebration: SlotCelebration): void {
    const { age, grade, lines, cells, amount } = celebration;
    const style = SLOT_STYLE[grade];
    const reduced = motion.matches;
    const fade = unitInterval((style.life - age) / (style.life * 0.38));
    celebration.fade = fade;
    slotAccent.clear();
    if (style.glow && !reduced) {
      slotGlow.color = style.color;
      slotGlow.outerStrength = style.glow * fade;
      slotAccent.filters = slotFilters;
    } else slotAccent.filters = null;

    for (const { point, lineIndex } of cells) {
      const { x, y } = point;
      const cellAge = age - lineIndex * SLOT_LINE_BEAT_MS;
      const appear = reduced ? 1 : unitInterval((cellAge + 10) / 31);
      const light = fade * appear;
      if (light <= 0) continue;
      const glint = reduced ? 0 : unitInterval(1 - Math.abs(cellAge - 40) / 58);
      slotAccent.chamferRect(x - 123, y - 64, 246, 128, 14)
        .fill({ color: style.color, alpha: light * (0.04 + glint * 0.06) })
        .stroke({ color: style.color, width: 7 + glint * 7, alpha: light * 0.91 })
        .rect(x - 85, y - 61, 170, 3).fill({ color: style.core, alpha: light * (0.28 + glint * 0.64) });
      for (const lampX of [x - 97, x + 97]) {
        slotAccent.chamferRect(lampX - 6, y - 60, 12, 12, 3)
          .chamferRect(lampX - 6, y + 48, 12, 12, 3)
          .fill({ color: style.core, alpha: light * 0.95 });
      }
      if (!reduced && grade !== 'small' && cellAge >= 25 && cellAge < 322) {
        const spread = unitInterval((cellAge - 25) / 297);
        const radiusX = 95 + 41 * spread;
        const radiusY = 49 + 29 * spread;
        slotAccent.chamferRect(x - radiusX, y - radiusY, radiusX * 2, radiusY * 2, 13)
          .stroke({ color: grade === 'medium' ? 0x9bd9a7 : style.core, width: 5, alpha: (1 - spread) ** 2 * fade });
        if (grade === 'big' || grade === 'jackpot') {
          for (const side of [-1, 1]) {
            slotAccent.rect(x + side * (110 + 23 * spread) - 4, y - 20, 8, 40)
              .fill({ color: style.core, alpha: (1 - spread) * 0.75 });
          }
        }
      }
    }
    slotLabels.draw(lines.length, age, SLOT_LINE_BEAT_MS, fade, reduced);
    const rewardAge = age - slotRewardAt(lines.length);
    slotReward.alpha = unitInterval((style.life - age) / 315) * (reduced ? 1 : unitInterval((rewardAge + 12) / 43));
    const countTime = Math.floor(Math.max(0, rewardAge) / SLOT_COUNT_STEP_MS) * SLOT_COUNT_STEP_MS;
    const countProgress = reduced ? 1 : unitInterval(countTime / SLOT_COUNT_UP_MS);
    const displayAmount = Math.max(1, Math.floor(amount * (1 - (1 - countProgress) ** 2)));
    const text = translate('game:slot.rewardAmount', { amount: displayAmount });
    if (slotRewardText.text !== text) slotRewardText.text = text;
    const impactAge = rewardAge - SLOT_COUNT_UP_MS;
    const impact = !reduced && impactAge >= 0 ? unitInterval(1 - impactAge / 138) : 0;
    const settle = impact ? Math.sin(impactAge * Math.PI / 53) * impact : 0;
    const heavy = grade === 'big' || grade === 'jackpot';
    const drop = reduced ? 0 : (1 - unitInterval((rewardAge + 12) / (heavy ? 112 : 75))) ** 2;
    slotReward.y = SLOT_REWARD_Y - (heavy ? 67 : 26) * drop + settle * (heavy ? 16 : 8);
    slotReward.scale.set(1 + (heavy ? 0.34 : 0.17) * drop + settle * (heavy ? 0.08 : 0.035));
    slotRewardShine.alpha = impact * 0.85;
    if (grade === 'jackpot') {
      const unfold = reduced ? 1 : unitInterval(age / 185);
      jackpotHeader.alpha = unfold * fade;
      jackpotHeader.scale.set(0.34 + 0.66 * (1 - (1 - unfold) ** 3), 1);
    }
    if (reduced) return;

    lines.forEach(({ points }, index) => {
      const time = age - index * SLOT_LINE_BEAT_MS;
      if (time < 0) return;
      const strength = grade === 'small' ? 9 : grade === 'jackpot' ? 16 : 12;
      const lineLight = fade * (0.54 + 0.46 * unitInterval(1 - Math.abs(time - 90) / 110));
      traceSlotLine(slotAccent, points, time / 130, style.color, lineLight, strength);
      traceSlotLine(slotAccent, points, (time - 16) / 130, style.core, lineLight, 4);
    });
  }

  function updateSlotRibbons(ms: number): void {
    if (!slotRibbons) return;
    const run = slotRibbons;
    const { falling, rising, ribbonSpan } = SLOT_STYLE[run.grade];
    run.age += ms;
    while (run.nextFall < falling.count
      && RIBBON_START_MS + Math.round(falling.span * run.nextFall / (falling.count - 1)) <= run.age) {
      dropWinRibbon(run.nextFall++, ribbonSpan);
    }
    // Give the central burst its own beat before the seven fans begin.
    const firstLaunch = run.nextLaunch;
    while (run.nextLaunch < rising.count
      && RISING_RIBBON_START_MS + Math.round(rising.span * run.nextLaunch / (rising.count - 1)) <= run.age) {
      run.nextLaunch++;
    }
    if (run.nextLaunch > firstLaunch && !motion.matches) {
      // Batch the births from each launcher to avoid syncing its particle container for each launch.
      launchCounts.fill(0);
      for (let launch = firstLaunch; launch < run.nextLaunch; launch++) {
        launchCounts[RIBBON_LAUNCH_ORDER[launch % RIBBON_LAUNCH_ORDER.length]]++;
      }
      for (const [port, { origin, effect }] of risingRibbons.entries()) {
        for (let remaining = launchCounts[port]; remaining > 0; remaining -= EMIT_LIMIT) {
          emitRibbon(effect, origin, Math.min(remaining, EMIT_LIMIT));
        }
      }
    }
    if (run.amountBurstAt !== undefined && run.age >= run.amountBurstAt) {
      run.amountBurstAt = undefined;
      if (!motion.matches && (run.grade === 'big' || run.grade === 'jackpot')) {
        for (const { origin, effect } of risingRibbons.slice(0, 2)) emitRibbon(effect, origin, RIBBON_BURST[run.grade]);
      }
    }
    if (run.nextFall === falling.count && run.nextLaunch === rising.count) slotRibbons = undefined;
  }

  function updateSlotCelebration(ms: number): void {
    if (!slotCelebration) return;
    const celebration = slotCelebration;
    const { life } = SLOT_STYLE[celebration.grade];
    celebration.age += ms;
    if (celebration.age >= life) {
      stopSlotCelebration();
      return;
    }
    while (celebration.nextLine < celebration.lines.length
      && celebration.age >= celebration.nextLine * SLOT_LINE_BEAT_MS) {
      const index = celebration.nextLine++;
      celebration.cues.line(index);
      if (!motion.matches) {
        for (const point of celebration.lines[index]!.points) {
          reelSparks.emit({ x: point.x + 61, y: point.y - 51 }, celebration.grade === 'small' ? 5 : 8);
        }
      }
    }
    if (!celebration.resultPlayed && celebration.age >= (celebration.lines.length - 1) * SLOT_LINE_BEAT_MS + SLOT_RESULT_DELAY_MS) {
      celebration.resultPlayed = true;
      celebration.cues.result();
    }
    if (!celebration.amountImpactPlayed && celebration.age >= slotRewardAt(celebration.lines.length) + SLOT_COUNT_UP_MS) {
      celebration.amountImpactPlayed = true;
      if (celebration.grade === 'big' || celebration.grade === 'jackpot') {
        celebration.cues.amountImpact();
      }
    }
    drawSlotCelebration(celebration);
  }

  function drawWave(wave: typeof waves[number]): void {
    drawFixtureImpact(wave.graphic, {
      ...wave, life: ATTACK_STYLE[wave.kind].life, direction: wave.origin.x < DESIGN_WIDTH / 2 ? -1 : 1,
      still: motion.matches,
    });
  }

  return {
    ready: pixelFx.ready,
    slotWinFrame(): SlotWinFrame | undefined { return slotCelebration; },
    clearSlotWin() {
      stopSlotCelebration();
      clearRibbons();
      if (reelSparks.active) reelSparks.clear();
    },
    stop(at: Position, reelIndex: number, showDust: boolean) {
      const mark = stopMarks[reelIndex];
      const final = reelIndex === stopMarks.length - 1;
      mark.remaining = motion.matches ? 128 : final ? 240 : 155;
      mark.graphic.clear()
        .chamferRect(at.x - 138, at.y - 248, 276, 496, 16)
        .stroke({ width: final ? 8 : 5, color: final ? '#ecad67' : '#a56c43' })
        .rect(at.x - 108, at.y - 245, 216, 4)
        .rect(at.x - 108, at.y + 241, 216, 4).fill(final ? '#ffe0a1' : '#dfaa72');
      if (final) {
        const latchColor = motion.matches ? '#b78b62' : '#f4ce9b';
        mark.graphic
          .chamferRect(112, at.y - 247, 856, 494, 16).stroke({ width: 5, color: latchColor })
          .rect(143, at.y + 242, 218, 5).rect(431, at.y + 242, 218, 5)
          .rect(719, at.y + 242, 218, 5).fill(latchColor);
      }
      mark.graphic.alpha = 1;
      if (showDust && !motion.matches) {
        dust.emit({ x: at.x - 82, y: at.y + 222 }, 3);
        dust.emit({ x: at.x + 82, y: at.y + 222 }, final ? 7 : 4);
      }
    },
    win(grade: SlotWinGrade, lines: readonly SlotWinLine[], amount: number, cues: SlotWinCues) {
      stopSlotCelebration();
      slotRibbons = undefined;
      const winning = lines.filter(({ points }) => points.length > 0);
      if (!winning.length) return;
      const cellsByPosition = new Map<string, SlotCelebration['cells'][number]>();
      for (const [lineIndex, line] of winning.entries()) {
        for (const point of line.points) {
          const key = `${point.x}-${point.y}`;
          if (cellsByPosition.has(key)) continue;
          cellsByPosition.set(key, { lineIndex, point });
        }
      }
      const cells = [...cellsByPosition.values()];
      slotCelebration = {
        age: 0, fade: 1, grade, amount, lineBeatMs: SLOT_LINE_BEAT_MS, lines: winning, cells,
        nextLine: 0, resultPlayed: false, amountImpactPlayed: false, cues,
      };
      slotLabels.show(winning, SLOT_STYLE[grade].color, SLOT_STYLE[grade].core);
      slotAccent.visible = true;
      jackpotHeader.visible = grade === 'jackpot';
      slotRewardText.style.fontSize = grade === 'jackpot' ? 80 : 68;
      slotRewardText.text = translate('game:slot.rewardAmount', { amount });
      const plaqueWidth = Math.max(grade === 'jackpot' ? 438 : 332, slotRewardText.width + 120);
      const left = -plaqueWidth / 2;
      const coinX = left + 41;
      slotRewardPlate.clear()
        .chamferRect(left - 5, -42, plaqueWidth + 10, 94, 23).fill('#21140d')
        .chamferRect(left, -45, plaqueWidth, 89, 21).fill('#f0c078')
        .chamferRect(left + 6, -39, plaqueWidth - 12, 77, 16).fill('#6f321a')
        .chamferRect(left + 11, -34, plaqueWidth - 22, 66, 12).fill(grade === 'jackpot' ? '#ab631f' : '#934722')
        .rect(left + 27, -42, plaqueWidth - 54, 3).fill('#ffeabb')
        .chamferRect(coinX - 22, -23, 44, 45, 13).fill('#4d2916')
        .chamferRect(coinX - 19, -24, 38, 39, 10).fill('#ffc667')
        .chamferRect(coinX - 14, -19, 28, 29, 7).fill('#be7429')
        .rect(coinX - 3, -15, 6, 19).fill('#ffedac');
      slotRewardShine.clear()
        .chamferRect(left, -45, plaqueWidth, 89, 21).stroke({ color: '#fff0bd', width: 6 });
      slotRewardText.x = 29;
      slotReward.position.set(DESIGN_WIDTH / 2, SLOT_REWARD_Y);
      slotReward.visible = true;
      if (!motion.matches) {
        startSlotRibbons(grade, winning.length);
        cues.ribbon();
      }
      updateSlotCelebration(0);
    },
    release(count: number, at = HATCH) {
      if (count <= 0) return;
      emptyPush = false;
      mechanicalMark.clear()
        .rect(at.x - 95, at.y - 12, 190, 15).fill('#a7592e')
        .rect(at.x - 78, at.y - 12, 156, 8).fill('#f4ab58')
        .rect(at.x - 53, at.y - 12, 106, 4).fill('#ffe3a7')
        .rect(at.x - 88, at.y + 10, 16, 5)
        .rect(at.x + 72, at.y + 10, 16, 5).fill('#d98b45');
      mechanicalMark.y = 0;
      mechanicalMark.alpha = 1;
      mechanicalLife = PUSH_CUE_MS;
      contactMarks.add('hatch', at);
      release.emit(at, Math.min(24, 17 + count * 2));
    },
    reserveLand(at: Position) {
      if (!motion.matches) socketHit.emit({ x: at.x, y: at.y - 14 }, 4);
    },
    reserveFinish(count: number, first: Position, last: Position) {
      if (motion.matches || count < 8) return;
      const y = (first.y + last.y) / 2;
      if (count >= 12) reserveCrown.emit({ x: (first.x + last.x) / 2, y }, 20);
      const inset = 70;
      reserveCascade.emit({ x: first.x + inset, y }, count >= 12 ? 12 : 8);
      reserveCascade.emit({ x: last.x - inset, y }, count >= 12 ? 12 : 8);
    },
    land(at: Position, intensity = 1) {
      landDust.emit(at, 2 + 5 * Math.max(0, Math.min(1, intensity)));
    },
    coinLand(at: Position, first: boolean) {
      coinImpact.emit(at, first ? 24 : 10);
      contactMarks.add(first ? 'landing' : 'followLanding', at);
      if (first) {
        coinImpact.emit({ x: at.x - 68, y: at.y }, 9);
        coinImpact.emit({ x: at.x + 68, y: at.y }, 9);
        if (!motion.matches) pixelFx.emit('strike', at);
      }
    },
    plateEdge(at: Position) {
      contactMarks.add('plate', at);
    },
    coinContact(at: Position, railAngle?: number) {
      if (railAngle !== undefined) contactMarks.add('railScrape', at, railAngle);
      if (!motion.matches) coinImpact.emit(at, 5);
    },
    railStop(left: Position, right: Position) {
      contactMarks.add('rail', left, 1);
      contactMarks.add('rail', right, -1);
      if (!motion.matches) {
        landDust.emit(left, 7);
        landDust.emit(right, 7);
      }
    },
    emptyBatch(at: Position) {
      emptyPush = true;
      mechanicalMark.clear()
        .rect(at.x - 91, at.y - 6, 55, 7)
        .rect(at.x + 36, at.y - 6, 55, 7).fill('#c08962')
        .rect(at.x - 70, at.y - 16, 29, 4)
        .rect(at.x + 41, at.y - 16, 29, 4).fill('#825b40');
      mechanicalMark.y = 0;
      mechanicalMark.alpha = 1;
      mechanicalLife = PUSH_CUE_MS;
      if (!motion.matches) landDust.emit(at, 10);
    },
    prize(kind: 'chip' | 'ball', at: Position) {
      contactMarks.add(kind, at);
      const signal = prizeMark.clear();
      const { x, y } = at;
      if (kind === 'chip') {
        signal.rect(x - 86, y - 6, 66, 8).rect(x + 20, y - 6, 66, 8).fill('#eab780')
          .rect(x - 65, y - 19, 47, 5).rect(x + 18, y - 19, 47, 5).fill('#fff0c3');
        chipImpact.emit(at, 24);
      } else {
        signal.rect(x - 59, y - 12, 12, 10).rect(x - 47, y - 28, 14, 9)
          .rect(x - 33, y - 41, 20, 8).rect(x - 13, y - 48, 25, 7)
          .rect(x + 12, y - 40, 17, 7).rect(x + 29, y - 27, 13, 8)
          .rect(x + 42, y - 14, 11, 9).fill('#d3d9b6');
        ballImpact.emit(at, 24);
      }
      prizeMark.alpha = 1;
      prizeLife = PRIZE_CUE_MS;
    },
    collect(contacts: readonly Position[]) {
      if (contacts.length === 0) return;
      const marks: Position[] = [];
      for (const at of contacts) {
        if (marks.every(mark => Math.abs(mark.x - at.x) >= 46)) marks.push(at);
        if (marks.length >= 4) break;
      }
      for (const at of marks) contactMarks.add('tray', at);
      if (collectBurstRemaining > 0) {
        for (const at of marks) if (!motion.matches) collect.emit(at, 3);
        return;
      }
      collectBurstRemaining = 145;
      for (const at of marks) collect.emit(at, Math.min(24, 10 + Math.ceil(contacts.length / marks.length) * 4));
      if (!motion.matches) pixelFx.emit('collect', marks[0]!);
    },
    finish(total: number, count: number, at = COLLECTOR) {
      if (total <= 0) return;
      amountText.text = '+' + total;
      amountY = at.y - 47;
      amountText.position.set(Math.round(at.x), Math.round(amountY));
      amountText.alpha = 1;
      amountText.visible = true;
      amountAge = 0;
      amountText.scale.set(1);
      amountScale = Math.min(1, 380 / Math.max(1, amountText.width));
      amountText.scale.set(amountScale);
      payoutMark.clear()
        .poly([at.x - 98, at.y - 15, at.x - 215, at.y - 54, at.x - 196, at.y - 77])
        .poly([at.x + 98, at.y - 15, at.x + 215, at.y - 54, at.x + 196, at.y - 77]).fill('#eaaa5a')
        .rect(at.x - 202, at.y - 18, 58, 6).rect(at.x + 144, at.y - 18, 58, 6).fill('#ffe4a3');
      payoutMark.alpha = motion.matches ? 0.4 : 1;
      collect.emit(at, 24);
      payline.emit(at, Math.min(24, 15 + count));
      if (!motion.matches) {
        pixelFx.emit('collect', at);
        pixelFx.emit('collect', { x: at.x - 118, y: at.y + 8 });
        pixelFx.emit('collect', { x: at.x + 118, y: at.y + 8 });
        if (count >= 15) pixelFx.emit('jackpot', { x: at.x, y: at.y - 125 });
      }
    },
    spill(at: Position, direction: -1 | 1) {
      contactMarks.add('spill', at, direction);
      if (!motion.matches) (direction < 0 ? spillLeft : spillRight).emit(at, 6);
    },
    wallet(at: Position, finished: boolean) {
      wallet.emit(at, finished ? 24 : 16);
      if (finished && !motion.matches) pixelFx.emit('wallet', at);
    },
    jackpotArrival(at: Position) {
      wallet.emit(at, 24);
      if (motion.matches) return;
      pixelFx.emit('wallet', at);
      jackpot.emit(at, 24);
      for (const { origin, effect } of risingRibbons.slice(0, 2)) emitRibbon(effect, origin, RIBBON_BURST.arrival);
    },
    trail(at: Position, strength: number) {
      if (!motion.matches) trail.emit(at, strength >= 1.5 ? 8 : 5);
    },
    keyReward(from: Position, to: Position, pair: boolean) {
      const mark = keyMarks[pair ? 1 : 0];
      mark.path = { from, to };
      mark.age = 0;
      collect.emit(from, pair ? 20 : 9);
      if (pair && !motion.matches) pixelFx.emit('collect', from);
    },
    towerReward(at: Position, premium: boolean) {
      contactMarks.add(premium ? 'premiumTower' : 'tower', at);
      jackpot.emit(at, premium ? 24 : 16);
      collect.emit(at, premium ? 19 : 10);
      if (!motion.matches) {
        pixelFx.emit('collect', at);
        if (premium) towerEncore = { at, delay: 230 };
      }
    },
    battle(kind: Attack, at: Position, strength: number, gateHits?: number, fixture?: FixtureImpactSize) {
      const style = ATTACK_STYLE[kind];
      const power = Math.max(0.66, Math.min(1.25, 0.75 + strength * 0.2));
      const delayed = kind === 'vent' || kind === 'break' || kind === 'vault';
      if (!motion.matches && !delayed && kind !== 'magnet') {
        attacks.get(kind)?.emit(at, Math.round(style.sparks * power * 0.75));
        if (gateHits === undefined) pixelFx.emit(kind, at);
      }
      if (waves.length >= 11) waves.shift()!.graphic.destroy();
      const graphic = new Graphics({ label: `pusher ${kind} arc`, eventMode: 'none' });
      graphic.position.set(at.x, at.y);
      if (kind === 'break' || gateHits !== undefined) graphic.rotation = fixture?.angle ?? 0;
      boardParent.addChild(graphic);
      const wave = { kind, origin: at, power, age: 0, graphic, releasing: strength > 1, gateHits, fixture };
      waves.push(wave);
      drawWave(wave);
    },
    update(ms: number, plateFrontY?: number) {
      for (const effect of bursts) effect.update(ms / 1000);
      pixelFx.update(ms / 1000);
      contactMarks.update(ms, plateFrontY);
      collectBurstRemaining = Math.max(0, collectBurstRemaining - ms);
      updateSlotRibbons(ms);
      updateSlotCelebration(ms);
      ribbonLayer.visible = ribbons.some((effect) => effect.active);
      for (const mark of stopMarks) {
        if (mark.remaining <= 0) continue;
        mark.remaining = Math.max(0, mark.remaining - ms);
        mark.graphic.alpha = unitInterval(mark.remaining / 160);
      }
      for (const mark of keyMarks) {
        if (!mark.path) continue;
        mark.age += ms;
        const { from, to } = mark.path;
        const flightMs = motion.matches ? 0 : 320;
        const graphic = mark.graphic.clear();
        if (mark.age < flightMs) {
          const t = mark.age / flightMs;
          for (let i = 0; i < 6; i++) {
            const p = unitInterval(t - i * 0.045);
            const x = from.x + (to.x - from.x) * p - Math.sin(Math.PI * p) * 75;
            const y = from.y + (to.y - from.y) * p;
            graphic.rect(Math.round(x) - 4, Math.round(y) - 4, 8, 8)
              .fill({ color: '#ffe1a0', alpha: 1 - i * 0.14 });
          }
        } else {
          const fade = unitInterval(1 - (mark.age - flightMs) / 280);
          const radius = mark.pair ? 34 : 23;
          graphic.chamferRect(to.x - radius, to.y - 25, radius * 2, 50, 7)
            .stroke({ color: '#ffd081', width: 5, alpha: fade });
          if (!fade) mark.path = null;
        }
      }
      if (towerEncore) {
        towerEncore.delay -= ms;
        if (towerEncore.delay <= 0) {
          jackpot.emit(towerEncore.at, 24);
          pixelFx.emit('jackpot', { x: towerEncore.at.x, y: towerEncore.at.y - 94 });
          towerEncore = undefined;
        }
      }
      if (mechanicalLife > 0) {
        mechanicalLife = Math.max(0, mechanicalLife - ms);
        const progress = 1 - mechanicalLife / PUSH_CUE_MS;
        mechanicalMark.alpha = unitInterval(mechanicalLife / 185);
        if (emptyPush && !motion.matches) mechanicalMark.y = -Math.round(Math.sin(progress * Math.PI) * 14);
      }
      if (prizeLife > 0) {
        prizeLife = Math.max(0, prizeLife - ms);
        prizeMark.alpha = unitInterval(prizeLife / 235);
      }
      if (amountText.visible) {
        amountAge += ms;
        amountText.visible = amountAge < PAYOUT_CUE_MS;
        amountText.alpha = unitInterval((PAYOUT_CUE_MS - amountAge) / 290);
        payoutMark.alpha = unitInterval((580 - amountAge) / 300) * (motion.matches ? 0.4 : 1);
        if (!motion.matches) {
          amountText.y = Math.round(amountY - Math.min(amountAge / 580, 1) * 46);
          amountText.scale.set(amountScale * (1 + 0.3 * unitInterval(1 - Math.abs(amountAge - 120) / 120)));
        }
      }
      for (let i = waves.length - 1; i >= 0; i--) {
        const wave = waves[i];
        const before = wave.age;
        wave.age += ms;
        if (!motion.matches) {
          if (wave.kind === 'break' && before < 128 && wave.age >= 128) {
            const half = (wave.fixture?.width ?? 165) * 0.21;
            const angle = wave.fixture?.angle ?? 0;
            for (const { side, effect } of gateChips) {
              effect.emit({ x: wave.origin.x + side * half * Math.cos(angle),
                y: wave.origin.y + side * half * Math.sin(angle) }, 16);
            }
          } else if (wave.kind === 'vent' && before < 75 && wave.age >= 75) {
            const left = wave.origin.x < DESIGN_WIDTH / 2;
            (left ? ventLeft : attacks.get('vent'))?.emit(wave.origin, 24);
            pixelFx.emit(left ? 'ventLeft' : 'vent', wave.origin);
          } else if (wave.kind === 'vault' && before < 74 && wave.age >= 74) {
            attacks.get('vault')?.emit(wave.origin, 24);
            boardEmbers.emit(wave.origin, 21);
            pixelFx.emit('vault', wave.origin);
          }
        }
        if (wave.age >= ATTACK_STYLE[wave.kind].life) {
          wave.graphic.destroy();
          waves.splice(i, 1);
        } else drawWave(wave);
      }
    },
    destroy() {
      stopSlotCelebration();
      slotAccent.destroy();
      slotLabels.destroy();
      slotReward.destroy({ children: true });
      jackpotHeader.destroy();
      mechanicalMark.destroy();
      prizeMark.destroy();
      payoutMark.destroy();
      for (const { graphic } of [...stopMarks, ...keyMarks]) graphic.destroy();
      amountText.destroy();
      slotGlow.destroy();
      for (const { graphic } of waves) graphic.destroy();
      waves.length = 0;
      for (const effect of bursts) effect.destroy();
      ribbonLayer.destroy();
      pixelFx.destroy();
      contactMarks.destroy();
      chip.destroy(true);
      star.destroy(true);
      ribbon.destroy(true);
    },
  };
}
