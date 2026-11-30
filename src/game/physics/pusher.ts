import RAPIER from '@dimforge/rapier2d-compat';
import { BOARD_DEPTH as DEPTH, BOARD_WIDTH as WIDTH, COIN_RADIUS as RADIUS, type BoardFeature, type BoardLayout, type PieceKind } from './boardLayouts.ts';
import { BattlePhysics, isBattleFeature, openingStrike, type BattleEvent } from './battlePhysics.ts';
import type { PlannedCoin, PusherCoin, PusherExit, PusherReleaseSlot, PusherSnapshot, StoredCoin, StoredPiece } from './pusherState.ts';
import { BOARD_BACK, BOARD_TRAVEL, LIP_TRAVEL, MAX_ADVANCE_MS, STEP_MS, STROKE_TICKS, SUPPORTED_LIP_MOTION, TICK_RATE, parkedSettleTick, plateFront, type PusherMotion } from './pusherTiming.ts';

export type { BattleEvent, BattleSnapshot } from './battlePhysics.ts';
export type { PusherCoin, PusherExit, PusherReleaseSlot, PusherSnapshot } from './pusherState.ts';
export { COVER_TICK_MS, INSERT_FALL_MS, MAX_ADVANCE_MS, PARK_FORWARD_MOTION, PUSH_AFTER_DROP_MS, SUPPORTED_LIP_MOTION, insertFallMs, insertLandsAt, parkedInsertSettleAt, type PusherMotion } from './pusherTiming.ts';

const FRONT = 1.98;
const SIDE_OPENING = 1.65;
const BOARD_HALF_DEPTH = 0.19;
const RELEASE_Y = 0.57;
const RELEASE_SPEED = 0.8;
const BOARD_RELEASE_Y = 0.79;
const BOARD_RELEASE_SPEED = 1.74;
const LIP_RELEASE_Y = 0.60;
const LIP_RELEASE_SPEED = 0.40;
const LIP_MIN_BRIDGE = 0.010;
const LIP_MAX_BRIDGE = 0.033;
const LIP_CONTACT_SLOP = 0.0015;
const CAPACITY = 265;
const COVERED_TARGET = 165;
const COVERED_PRESSURE_FROM = 184;
const COVERED_PRESSURE_STEP = 4;
const MAX_STAKE = 20;
const DEFAULT_SEED = 0x5f1a8973;
const nudgePulseStrengths = [
  { x: 1, y: 1 }, { x: 0.66, y: 0.65 }, { x: 0.88, y: 0.45 }, { x: 0.58, y: 0.30 },
];

const geometry = {
  coinRadiusX: RADIUS / WIDTH,
  coinRadiusY: RADIUS / DEPTH,
  frontY: FRONT / DEPTH,
  releaseY: RELEASE_Y / DEPTH,
  releaseSpeedY: RELEASE_SPEED / DEPTH,
  sideStartY: SIDE_OPENING / DEPTH,
  pusherBackY: BOARD_BACK / DEPTH,
  pusherFrontY: (BOARD_BACK + BOARD_TRAVEL) / DEPTH,
} as const;

type CoinRegion = 'rear' | 'middle' | 'front';

export interface CoveredTurn {
  before: number;
  after: number;
  removed: number;
  added: number;
  regions: Record<CoinRegion, { removed: number; added: number; shifted: number }>;
}

interface CoinRecord {
  body: RAPIER.RigidBody;
  view: PusherCoin;
}

let rapierReady: Promise<void> | undefined;

function region(y: number): CoinRegion {
  if (y > 1.47) return 'front';
  return y > 0.97 ? 'middle' : 'rear';
}

function edgeEntry(before: number, after: number, edge: number, direction = 1): number {
  const end = (after - edge) * direction;
  if (end < 0) return Infinity;
  const start = (before - edge) * direction;
  return start < 0 ? -start / (end - start) : 0;
}

function createTable(snapshot?: PusherSnapshot) {
  const layout = snapshot?.layout;
  // Coordinates are in meters. Positive Y points toward the open front edge.
  const world = new RAPIER.World({ x: 0, y: 0 });
  world.timestep = 1 / TICK_RATE;
  const railDirections = new Map<number, number>();

  const wallHalfWidth = 0.09;
  const walls = [
    { x: -wallHalfWidth, end: layout ? layout.leftWall * DEPTH : SIDE_OPENING },
    { x: WIDTH + wallHalfWidth, end: layout ? layout.rightWall * DEPTH : SIDE_OPENING },
  ];
  for (const { x, end } of walls) {
    const rail = world.createCollider(RAPIER.ColliderDesc.cuboid(wallHalfWidth, end / 2)
      .setTranslation(x, end / 2).setFriction(0.32));
    railDirections.set(rail.handle, Math.PI / 2);
  }
  for (const feature of layout?.features ?? []) {
    if (feature.kind === 'spill' || isBattleFeature(feature)) continue;
    const rail = world.createCollider(RAPIER.ColliderDesc.cuboid(feature.width * WIDTH / 2, feature.height * DEPTH / 2)
      .setTranslation(feature.x * WIDTH, feature.y * DEPTH).setFriction(0.30));
    if (feature.kind !== 'block') railDirections.set(rail.handle, feature.height * DEPTH > feature.width * WIDTH ? Math.PI / 2 : 0);
  }

  const plate = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(WIDTH / 2, plateFront(snapshot?.phase ?? 0, snapshot?.motion, snapshot?.motorCoins) - BOARD_HALF_DEPTH));
  world.createCollider(RAPIER.ColliderDesc.cuboid(WIDTH / 2, BOARD_HALF_DEPTH)
    .setFriction(0.24), plate);
  return { world, plate, railDirections };
}

function pieceCollider(piece: PieceKind): RAPIER.ColliderDesc {
  switch (piece) {
    case 'chip': return RAPIER.ColliderDesc.roundCuboid(0.069, 0.058, 0.010).setDensity(0.8).setFriction(0.24);
    case 'ball': return RAPIER.ColliderDesc.ball(0.099).setDensity(0.65).setFriction(0.16).setRestitution(0.28);
    case 'key': return RAPIER.ColliderDesc.roundCuboid(0.088, 0.035, 0.011).setDensity(0.62).setFriction(0.23);
    case 'tower': return RAPIER.ColliderDesc.ball(0.161).setDensity(1.45).setFriction(0.35);
    case 'coin': return RAPIER.ColliderDesc.ball(RADIUS).setFriction(0.3).setRestitution(0.035);
  }
}

const pieceDrag: Record<PieceKind, number> = { coin: 4.2, chip: 3.8, ball: 2.3, key: 3.0, tower: 5.8 };

function frontReach(angle: number, piece: PieceKind = 'coin'): number {
  switch (piece) {
    case 'ball': return 0.099;
    case 'tower': return 0.161;
    case 'chip': return 0.069 * Math.abs(Math.sin(angle)) + 0.058 * Math.abs(Math.cos(angle)) + 0.010;
    case 'key': return 0.088 * Math.abs(Math.sin(angle)) + 0.035 * Math.abs(Math.cos(angle)) + 0.011;
    case 'coin': return RADIUS;
  }
}

function lipOverhang(y: number, angle: number, piece?: PieceKind): number {
  const reach = frontReach(angle, piece);
  return Math.max(0, Math.min(1, 1 + (y - FRONT) / reach));
}

export class Pusher {
  readonly geometry = geometry;
  private world: RAPIER.World;
  private plate: RAPIER.RigidBody;
  private railDirections: Map<number, number>;
  private readonly bodies = new Map<number, CoinRecord>();
  private readonly pending = new Map<number, PlannedCoin>();
  private readonly views: PusherCoin[] = [];
  private nudgeTargets: { id: number; x: number; y: number }[] = [];
  private phase = 0;
  private motionMode?: PusherMotion;
  private motorCoins = 0;
  private remainderMs = 0;
  private random: number;
  private nextId = 1;
  private layout?: BoardLayout;
  private battle?: BattlePhysics;
  private visibleFeatures: readonly BoardFeature[] = [];
  private leftExitX = 0;
  private rightExitX = 1;

  private constructor(snapshot: PusherSnapshot | undefined, seed: number) {
    this.random = (seed >>> 0) || DEFAULT_SEED;
    ({ world: this.world, plate: this.plate, railDirections: this.railDirections } = createTable(snapshot));
    if (snapshot?.version === 1) this.restoreContents(snapshot);
    else this.seedBed();
  }

  static async create(snapshot?: PusherSnapshot, seed = DEFAULT_SEED): Promise<Pusher> {
    rapierReady ??= RAPIER.init();
    await rapierReady;
    return new Pusher(snapshot, seed);
  }

  get coins(): readonly PusherCoin[] {
    return this.views;
  }

  // Read the last solver step for brief visual sparks, with no effect on the board.
  sampleCoinContacts(): readonly { x: number; y: number; railAngle?: number }[] {
    const points: { x: number; y: number; railAngle?: number }[] = [];
    for (const { body, view } of this.bodies.values()) {
      if (view.piece && view.piece !== 'coin') continue;
      if (body.isSleeping()) continue;
      const velocity = body.linvel();
      if (velocity.x ** 2 + velocity.y ** 2 < 0.28) continue;
      const collider = body.collider(0);
      this.world.contactPairsWith(collider, (other) => {
        if (points.length >= 2) return;
        const id = other.parent()?.userData;
        const neighbor = typeof id === 'number' ? this.bodies.get(id) : undefined;
        const rail = this.railDirections.get(other.handle);
        if (rail === undefined && (!neighbor || (neighbor.view.piece && neighbor.view.piece !== 'coin'))) return;
        this.world.contactPair(collider, other, (manifold) => {
          if (points.length >= 2 || !manifold.numSolverContacts() || !manifold.numContacts()) return;
          if (manifold.contactImpulse(0) <= 0.0035) return;
          const point = manifold.solverContactPoint(0);
          const x = point.x / WIDTH;
          const y = point.y / DEPTH;
          if (points.every(at => Math.abs(at.x - x) + Math.abs(at.y - y) > 0.065)) {
            const railAngle = rail === undefined ? undefined
              : rail + (velocity.x * Math.cos(rail) + velocity.y * Math.sin(rail) < 0 ? Math.PI : 0);
            points.push({ x, y, railAngle });
          }
        });
      });
      if (points.length >= 2) break;
    }
    return points;
  }

  get features(): readonly BoardFeature[] {
    return this.visibleFeatures;
  }

  get vaultFeature(): Readonly<BoardFeature> | undefined {
    return this.layout?.features.find((feature) => feature.kind === 'vault');
  }

  get vaultChargeLights(): number {
    return this.layout?.kind === 'tower' ? this.battle?.vaultChargeLights ?? 0 : 0;
  }

  fixtureHits(id: number): number {
    return this.battle?.fixtureHits(id) ?? 0;
  }

  sideOpeningY(x: number): number {
    return this.layout ? (x < 0.5 ? this.layout.leftWall : this.layout.rightWall) : geometry.sideStartY;
  }

  sideOpeningX(x: number): number {
    return x < 0.5 ? this.leftExitX : this.rightExitX;
  }

  get pusherY(): number {
    return this.motionMode ? (this.plate.translation().y + BOARD_HALF_DEPTH) / DEPTH : plateFront(this.phase) / DEPTH;
  }

  get frontEdgeY(): number { return geometry.frontY; }

  get forwardStopY(): number {
    return (BOARD_BACK + (this.motionMode === SUPPORTED_LIP_MOTION ? LIP_TRAVEL : BOARD_TRAVEL)) / DEPTH;
  }

  get releaseSpeedY(): number {
    return this.releaseSpeed / DEPTH;
  }

  private get releaseSpeed(): number {
    return this.motionMode === SUPPORTED_LIP_MOTION ? LIP_RELEASE_SPEED : this.layout ? BOARD_RELEASE_SPEED : RELEASE_SPEED;
  }

  get motion(): PusherMotion | undefined {
    return this.motionMode;
  }

  get boardKind() { return this.layout?.kind; }

  canPlanRelease(count: number): boolean {
    return Number.isInteger(count) && count >= 1 && count <= MAX_STAKE
      && this.motorCoins === 0
      && this.bodies.size + this.pending.size + count <= CAPACITY;
  }

  planRelease(count: number, aimX = 0.5): PusherReleaseSlot[] {
    if (!this.canPlanRelease(count)) {
      throw new RangeError('Coin release exceeds the available board capacity.');
    }

    const slots: PusherReleaseSlot[] = [];
    for (let i = 0; i < count; i += 1) {
      const spread = this.layout ? 0.014 + (count - 1) * 0.015 : count === 1 ? 0.035 : 0.2;
      const x = Math.min(0.93, Math.max(0.07, aimX + (this.sample() - 0.5) * spread));
      const y = (this.motionMode === SUPPORTED_LIP_MOTION ? LIP_RELEASE_Y : this.layout ? BOARD_RELEASE_Y : RELEASE_Y) / DEPTH;
      const id = this.nextId++;
      this.pending.set(id, { id, x, y, drift: (this.sample() - 0.5) * 0.22 });
      slots.push({ id, x, y });
    }
    if (this.motionMode) {
      this.phase = 0;
      this.motorCoins = count;
    }
    return slots;
  }

  landingPoint(slot: PusherReleaseSlot, remainingMs = 0): PusherCoin {
    const planned = this.pending.get(slot.id) ?? slot;
    const steps = Math.floor((this.remainderMs + Math.max(0, remainingMs) + 1e-9) / STEP_MS);
    const phase = this.motionMode ? this.phase + steps : (this.phase + steps) % STROKE_TICKS;
    const front = plateFront(phase, this.motionMode, this.motorCoins);
    return { id: planned.id, x: planned.x, y: Math.max(planned.y, (front + RADIUS * 1.25) / DEPTH), angle: 0 };
  }

  insertCoin(slot: PusherReleaseSlot): boolean {
    const planned = this.pending.get(slot.id);
    if (!planned) return false;

    const point = this.landingPoint(planned);
    // A landing coin stays under the chute. The contact solver moves the bed
    // if the landing lane is occupied.
    this.addCoin(planned.id, point.x * WIDTH, point.y * DEPTH, planned.drift, this.releaseSpeed, point.angle, 0);
    this.pending.delete(planned.id);
    return true;
  }

  strike(point: PusherCoin, count: number): BattleEvent {
    const applyPulse = this.motionMode !== SUPPORTED_LIP_MOTION;
    return this.battle?.strike(this.bodies, point.x, point.y, count, applyPulse)
      ?? openingStrike(this.bodies, point.x, point.y, count, 0, applyPulse);
  }

  nudge(seed: number, tapX: number, pulse?: number): number {
    if (pulse !== undefined && pulse > 0) return this.applyNudgePulse(pulse);

    let random = (seed >>> 0) || DEFAULT_SEED;
    const sample = () => {
      random ^= random << 13;
      random ^= random >>> 17;
      random ^= random << 5;
      return (random >>> 0) / 0x100000000;
    };
    const targetX = Math.max(0, Math.min(1, tapX));
    const count = 3 + Math.floor(sample() * 6);
    const candidates = [];
    for (const { body, view } of this.bodies.values()) {
      if (view.piece && view.piece !== 'coin') continue;
      const proximity = 1 - Math.abs(view.x - targetX);
      const priority = sample() + 0.35 * proximity + 0.20 * view.y;
      candidates.push({ body, id: view.id, priority });
    }
    const selected = candidates.sort((a, b) => b.priority - a.priority).slice(0, count);
    if (pulse === 0) {
      const inward = targetX < 0.5 ? 1 : -1;
      this.nudgeTargets = selected.map(({ id }) => ({
        id, x: (sample() < 0.25 ? -inward : inward) * (0.20 + sample() * 0.07), y: 0.12 + sample() * 0.06,
      }));
      return this.applyNudgePulse(pulse);
    }
    for (const { body } of selected) {
      const mass = body.mass();
      body.applyImpulse({ x: mass * (sample() - 0.5) * 0.24, y: mass * (0.10 + sample() * 0.10) }, true);
    }
    return selected.length;
  }

  private applyNudgePulse(pulse: number): number {
    const strength = nudgePulseStrengths[pulse];
    if (!strength) return 0;
    let moved = 0;
    for (const target of this.nudgeTargets) {
      const body = this.bodies.get(target.id)?.body;
      if (!body) continue;
      const mass = body.mass();
      body.applyImpulse({ x: mass * target.x * strength.x, y: mass * target.y * strength.y }, true);
      moved += 1;
    }
    if (pulse === nudgePulseStrengths.length - 1) this.nudgeTargets = [];
    return moved;
  }

  advance(deltaMs: number, coverOpen = true, battleEvents?: BattleEvent[]): PusherExit[] {
    const exits: PusherExit[] = [];
    this.remainderMs += Math.min(MAX_ADVANCE_MS, Math.max(0, deltaMs));

    let steps = 0;
    while (this.remainderMs + 1e-9 >= STEP_MS && steps < 6) {
      if (this.motionMode) {
        if (this.motorCoins > 0) this.phase++;
      } else {
        this.phase = (this.phase + 1) % STROKE_TICKS;
      }
      this.plate.setNextKinematicTranslation({
        x: WIDTH / 2,
        y: plateFront(this.phase, this.motionMode, this.motorCoins) - BOARD_HALF_DEPTH,
      });
      if (this.motionMode === SUPPORTED_LIP_MOTION) this.applyLipFriction();
      if (this.battle && battleEvents) {
        const count = battleEvents.length;
        this.battle.step(this.bodies, battleEvents);
        for (let index = count; index < battleEvents.length; index += 1) {
          const kind = battleEvents[index].kind;
          if (kind !== 'break' && kind !== 'vault') continue;
          this.refreshFeatures();
          break;
        }
      } else {
        this.world.step();
      }
      this.syncViewsAndCaptureExits(coverOpen, exits);
      if (this.motorCoins > 0 && this.phase >= parkedSettleTick(this.motorCoins, this.motionMode)) {
        this.phase = 0;
        this.motorCoins = 0;
      }
      this.remainderMs = Math.max(0, this.remainderMs - STEP_MS);
      steps += 1;
    }
    return exits;
  }

  applyCoveredTurn(): CoveredTurn {
    const before = this.bodies.size;
    const summary: CoveredTurn = {
      before,
      after: before,
      removed: 0,
      added: 0,
      regions: {
        rear: { removed: 0, added: 0, shifted: 0 },
        middle: { removed: 0, added: 0, shifted: 0 },
        front: { removed: 0, added: 0, shifted: 0 },
      },
    };

    const candidates = Array.from(this.bodies.values(), ({ body, view }) => {
      const { x, y } = body.translation();
      return { id: view.id, x, y, priority: y + this.sample() * 0.34 };
    }).sort((a, b) => b.priority - a.priority);
    const reserveShortfall = Math.max(0, before + this.pending.size + MAX_STAKE - CAPACITY);
    const crowded = Math.floor(Math.max(0, before - COVERED_PRESSURE_FROM) / COVERED_PRESSURE_STEP);
    const expectedRemoved = 3 + Math.floor(this.sample() * 7) + crowded;
    const removeCount = Math.min(candidates.length, Math.max(reserveShortfall, expectedRemoved));

    for (const candidate of candidates.slice(0, removeCount)) {
      this.removeCoin(candidate.id);
      summary.regions[region(candidate.y)].removed += 1;
      summary.removed += 1;
    }

    const focalX = (0.16 + this.sample() * 0.68) * WIDTH;
    for (const { x, y, id } of candidates.slice(removeCount)) {
      if (Math.abs(x - focalX) > WIDTH * 0.3 || y < 0.78) continue;
      const coin = this.bodies.get(id);
      if (!coin) continue;
      const velocity = coin.body.linvel();
      const pressure = 0.04 + this.sample() * 0.13;
      coin.body.setLinvel({ x: velocity.x + (x - focalX) * pressure * 0.24, y: velocity.y + pressure }, true);
      summary.regions[region(y)].shifted += 1;
    }

    const room = CAPACITY - MAX_STAKE - this.pending.size - this.bodies.size;
    const occupancyAdjustment = Math.trunc((COVERED_TARGET - this.bodies.size) / 12);
    const addCount = Math.max(0, Math.min(room, 3 + Math.floor(this.sample() * 6) + occupancyAdjustment));
    for (let i = 0; i < addCount; i += 1) {
      const targetX = focalX + (this.sample() - 0.5) * WIDTH * 0.5;
      const point = this.freePoint(targetX, RELEASE_Y + this.sample() * 0.25);
      this.addCoin(this.nextId++, point.x, point.y, 0, 0, this.sample() * Math.PI, 0);
      summary.regions[region(point.y)].added += 1;
      summary.added += 1;
    }

    // Settle the covered turn as one batch. These crossings belong to the
    // covered activity even though the player will inherit the surviving bed.
    for (let step = 0; step < 2; step += 1) {
      for (const exit of this.advance(100, false)) {
        summary.regions[region(exit.y * DEPTH)].removed += 1;
        summary.removed += 1;
      }
    }

    summary.after = this.bodies.size;
    return summary;
  }

  snapshot(): PusherSnapshot {
    const pieces: StoredPiece[] = [];
    const coins = Array.from(this.bodies.values(), ({ body, view }): StoredCoin => {
      const position = body.translation();
      const velocity = body.linvel();
      if (view.piece !== undefined && view.value !== undefined) pieces.push({ id: view.id, piece: view.piece, value: view.value });
      return [view.id, position.x, position.y, velocity.x, velocity.y, body.rotation(), body.angvel()];
    });
    return {
      version: 1,
      phase: this.phase,
      ...(this.motionMode && { motion: this.motionMode, motorCoins: this.motorCoins }),
      remainderMs: this.remainderMs,
      random: this.random >>> 0,
      nextId: this.nextId,
      pending: Array.from(this.pending.values(), (slot) => ({ ...slot })),
      coins,
      ...(this.layout && { layout: this.layout }),
      ...(pieces.length > 0 && { pieces }),
      ...(this.battle && { battle: this.battle.snapshot() }),
    };
  }

  canonicalizeTurnStart(): PusherSnapshot {
    const anchor = this.snapshot();
    // Start live play and restore from the same bodies, with identical handles
    // and empty contact caches. The round can then replay from this anchor.
    this.replaceBoard(anchor);
    return anchor;
  }

  replaceBoard(snapshot: PusherSnapshot): void {
    const table = createTable(snapshot);
    this.battle?.destroy();
    this.world.free();
    this.world = table.world;
    this.plate = table.plate;
    this.railDirections = table.railDirections;
    this.bodies.clear();
    this.nudgeTargets = [];
    this.views.length = 0;
    this.pending.clear();
    this.restoreContents(snapshot);
  }

  destroy(): void {
    this.battle?.destroy();
    this.world.free();
    this.railDirections.clear();
    this.bodies.clear();
    this.nudgeTargets = [];
    this.pending.clear();
    this.views.length = 0;
  }

  private sample(): number {
    this.random ^= this.random << 13;
    this.random ^= this.random >>> 17;
    this.random ^= this.random << 5;
    return (this.random >>> 0) / 0x100000000;
  }

  private seedBed(): void {
    const spacing = RADIUS * 2.15;
    for (let row = 0; row < 11; row += 1) {
      const y = 0.61 + row * 0.1336;
      for (let col = 0; col < 22; col += 1) {
        const x = 0.15 + col * spacing + (row % 2) * spacing / 2;
        const fill = row < 4 ? 0.54 : 0.82;
        if (this.sample() > fill) continue;
        this.addCoin(this.nextId++, x + (this.sample() - 0.5) * 0.01,
          y + (this.sample() - 0.5) * 0.01, 0, 0, this.sample() * Math.PI, 0);
      }
    }
  }

  private restoreContents(snapshot: PusherSnapshot): void {
    this.phase = snapshot.phase;
    this.motionMode = snapshot.motion;
    this.motorCoins = snapshot.motorCoins ?? 0;
    this.remainderMs = snapshot.remainderMs;
    this.random = snapshot.random;
    this.nextId = snapshot.nextId;
    this.layout = snapshot.layout;
    this.battle = snapshot.battle && snapshot.layout
      ? new BattlePhysics(this.world, snapshot.layout.features, snapshot.battle) : undefined;
    this.refreshFeatures();
    const leftGutter = this.features.find((feature) => feature.kind === 'spill' && feature.x < 0.5 && feature.width > 0.05);
    const rightGutter = this.features.find((feature) => feature.kind === 'spill' && feature.x > 0.5 && feature.width > 0.05);
    this.leftExitX = leftGutter ? leftGutter.x + leftGutter.width / 2 : 0;
    this.rightExitX = rightGutter ? rightGutter.x - rightGutter.width / 2 : 1;
    for (const slot of snapshot.pending) this.pending.set(slot.id, { ...slot });
    const pieces = new Map(snapshot.pieces?.map((piece) => [piece.id, piece]));
    for (const [id, x, y, vx, vy, angle, spin] of snapshot.coins) {
      this.addCoin(id, x, y, vx, vy, angle, spin, pieces.get(id));
    }
  }

  private refreshFeatures(): void {
    this.visibleFeatures = this.layout?.features.filter((feature) => !isBattleFeature(feature) || !this.battle?.isSpent(feature.id)) ?? [];
  }

  private addCoin(id: number, x: number, y: number, vx: number, vy: number, angle: number, spin: number, metadata?: StoredPiece): void {
    const piece = metadata?.piece ?? 'coin';
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y)
      .setLinvel(vx, vy)
      .setRotation(angle)
      .setAngvel(spin)
      .setLinearDamping(pieceDrag[piece])
      .setAngularDamping(5)
      .setUserData(id));
    this.world.createCollider(pieceCollider(piece), body);

    const view = { id, x: x / WIDTH, y: y / DEPTH, angle, ...(metadata && { piece, value: metadata.value }),
      ...(this.motionMode === SUPPORTED_LIP_MOTION && { tip: lipOverhang(y, angle, piece) }) };
    this.bodies.set(id, { body, view });
    this.views.push(view);
  }

  private removeCoin(id: number): void {
    const coin = this.bodies.get(id);
    if (!coin) return;
    this.world.removeRigidBody(coin.body);
    this.bodies.delete(id);
    const index = this.views.indexOf(coin.view);
    this.views.splice(index, 1);
  }

  private applyLipFriction(): void {
    for (const { body, view } of this.bodies.values()) {
      const overhang = view.tip ?? 0;
      if (overhang <= 0) continue;
      const velocity = body.linvel();
      const speed = Math.hypot(velocity.x, velocity.y);
      if (speed === 0) continue;
      let limit = 0.025 * 4 * overhang * (1 - overhang);
      if (overhang === 1) {
        const { x, y } = body.translation();
        const extension = this.neighborSupport(body, x, y);
        if (y >= FRONT + extension) continue;
        // An inboard contact braces the hanging disc. Its grip reduces as
        // the center approaches the end of that contact-dependent reach.
        limit = 0.055 * (1 - (y - FRONT) / extension);
      }
      const friction = Math.min(speed, limit);
      const impulse = -body.mass() * friction / speed;
      body.applyImpulse({ x: velocity.x * impulse, y: velocity.y * impulse }, false);
    }
  }

  private neighborSupport(body: RAPIER.RigidBody, x: number, y: number): number {
    if (y > FRONT + LIP_MAX_BRIDGE) return 0;
    const collider = body.collider(0);
    let support = 0;
    this.world.contactPairsWith(collider, (other) => {
      const parent = other.parent();
      const coin = typeof parent?.userData === 'number' ? this.bodies.get(parent.userData) : undefined;
      if (!coin) return;
      const at = coin.body.translation();
      if (at.y + frontReach(coin.body.rotation(), coin.view.piece) > FRONT) return;
      const neighborX = at.x / WIDTH;
      if (at.y / DEPTH >= this.sideOpeningY(neighborX) && (neighborX < 0.5
        ? neighborX <= this.sideOpeningX(neighborX) : neighborX >= this.sideOpeningX(neighborX))) return;
      const dy = y - at.y;
      const alignment = dy / Math.hypot(x - at.x, dy);
      const reach = LIP_MIN_BRIDGE + (LIP_MAX_BRIDGE - LIP_MIN_BRIDGE) * alignment;
      this.world.contactPair(collider, other, (manifold) => {
        for (let index = 0; index < manifold.numContacts(); index++) {
          if (manifold.contactDist(index) <= LIP_CONTACT_SLOP) support = Math.max(support, reach);
        }
      });
    });
    return support;
  }

  private syncViewsAndCaptureExits(coverOpen: boolean, exits: PusherExit[]): void {
    const supportedLip = this.motionMode === SUPPORTED_LIP_MOTION;
    for (const [id, { body, view }] of this.bodies) {
      const { x, y } = body.translation();
      const angle = body.rotation();
      const oldX = view.x * WIDTH;
      const oldY = view.y * DEPTH;
      const frontEdge = supportedLip && y >= FRONT ? FRONT + this.neighborSupport(body, x, y) : FRONT;
      const frontTime = edgeEntry(oldY, y, frontEdge);
      const xRatio = x / WIDTH;
      const left = xRatio < 0.5;
      const sideEdge = this.sideOpeningX(xRatio) * WIDTH;
      const sideOpening = this.sideOpeningY(xRatio) * DEPTH;
      const sideTime = Math.max(edgeEntry(oldX, x, sideEdge, left ? -1 : 1), edgeEntry(oldY, y, sideOpening));
      if (frontTime === Infinity && sideTime === Infinity) {
        view.x = x / WIDTH;
        view.y = y / DEPTH;
        view.angle = angle;
        if (supportedLip) view.tip = lipOverhang(y, angle, view.piece);
        continue;
      }

      const side = sideTime < frontTime;
      const crossedAt = Math.min(frontTime, sideTime);
      // A hanging coin can lose its brace while already beyond the newly
      // exposed edge. Its fall begins from this step's pose, not the edge.
      const lostSupport = supportedLip && !side && oldY > frontEdge;
      const exitAt = lostSupport ? 1 : crossedAt;
      const exitY = side ? oldY + (y - oldY) * crossedAt : lostSupport ? y : frontEdge;
      const rotation = angle - view.angle;
      const exitAngle = supportedLip ? view.angle + Math.atan2(Math.sin(rotation), Math.cos(rotation)) * exitAt : angle;
      exits.push({
        ...view,
        x: (side ? sideEdge : oldX + (x - oldX) * exitAt) / WIDTH,
        y: exitY / DEPTH,
        angle: exitAngle,
        kind: side ? 'spill' : coverOpen ? 'player' : 'covered',
        ...(supportedLip && {
          tip: lipOverhang(exitY, exitAngle, view.piece),
          velocity: { x: (x - oldX) * TICK_RATE / WIDTH, y: (y - oldY) * TICK_RATE / DEPTH },
          spin: body.angvel(),
        }),
      });
      this.removeCoin(id);
    }
  }

  private freePoint(targetX: number, targetY: number): { x: number; y: number } {
    const margin = RADIUS + 0.006;
    const minY = plateFront(this.phase, this.motionMode, this.motorCoins) + margin;
    const maxY = Math.min(minY + 0.84, FRONT - margin);
    const x = Math.min(WIDTH - margin, Math.max(margin, targetX));
    const y = Math.max(minY, Math.min(maxY, targetY));
    const positions = Array.from(this.bodies.values(), ({ body }) => body.translation());
    const clearDistance = (RADIUS * 2.02) ** 2;
    let best = { x, y };
    let bestDistance = 0;
    const step = RADIUS * 1.15;
    const maxColumns = Math.ceil(WIDTH / step);
    const maxRows = Math.ceil((maxY - minY) / step);

    // Search near the intended landing, then outward to other table lanes.
    for (let ring = 0; ring <= maxColumns; ring += 1) {
      for (let dy = -Math.min(ring, maxRows); dy <= Math.min(ring, maxRows); dy += 1) {
        const candidateY = y + dy * step;
        if (candidateY < minY || candidateY > maxY) continue;
        const dxStep = Math.abs(dy) === ring || ring === 0 ? 1 : ring * 2;
        for (let dx = -ring; dx <= ring; dx += dxStep) {
          const candidateX = x + dx * step;
          if (candidateX < margin || candidateX > WIDTH - margin) continue;
          let nearest = Infinity;
          for (const point of positions) {
            nearest = Math.min(nearest, (point.x - candidateX) ** 2 + (point.y - candidateY) ** 2);
          }
          if (nearest >= clearDistance) return { x: candidateX, y: candidateY };
          if (nearest > bestDistance) {
            bestDistance = nearest;
            best = { x: candidateX, y: candidateY };
          }
        }
      }
    }
    return best;
  }
}
