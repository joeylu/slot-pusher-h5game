import RAPIER from '@dimforge/rapier2d-compat';
import { BOARD_DEPTH, BOARD_WIDTH, type BoardFeature, type BattleFeatureKind } from './boardLayouts.ts';

export interface BattleEvent {
  kind: 'strike' | 'bounce' | 'magnet' | 'vent' | 'break' | 'vault';
  x: number;
  y: number;
  strength: number;
  gateHits?: number;
}

interface FixtureState {
  id: number;
  hits: number;
  cooldown: number;
  spent: boolean;
}

export interface BattleSnapshot {
  fixtures: FixtureState[];
  tick: number;
  charges: number;
  vaultOpened: boolean;
  struckCoins?: number;
  heavyStrike?: boolean;
}

type BattleFeature = BoardFeature & { kind: BattleFeatureKind; id: number };
type BodyRecords = ReadonlyMap<number, { body: RAPIER.RigidBody }>;
type Direction = 'forward' | 'gather' | 'side';

interface Fixture {
  feature: BattleFeature;
  state: FixtureState;
  collider: RAPIER.Collider;
}

export function isBattleFeature(feature: BoardFeature): feature is BattleFeature {
  return feature.id !== undefined && (feature.kind === 'bumper' || feature.kind === 'magnet'
    || feature.kind === 'vent' || feature.kind === 'gate' || feature.kind === 'vault');
}

function impulse(bodies: BodyRecords, x: number, y: number, radius: number, power: number, direction: Direction): void {
  const originX = x * BOARD_WIDTH;
  const originY = y * BOARD_DEPTH;
  for (const { body } of bodies.values()) {
    const point = body.translation();
    const dx = point.x - originX;
    const dy = point.y - originY;
    const distance = Math.hypot(dx, dy);
    if (distance > radius || (direction === 'forward' && dy < -0.10)) continue;
    const weight = body.mass();
    const magnitude = power * Math.max(0.14, 1 - distance / radius) * Math.sqrt(weight * 0.0137);
    const invDistance = 1 / Math.max(0.08, distance);
    let forceX = dx * invDistance * 0.39;
    let forceY = 0.73 + dy * invDistance * 0.27;
    if (direction === 'gather') {
      forceX = -dx * invDistance;
      forceY = -dy * invDistance;
    } else if (direction === 'side') {
      forceX = x < 0.5 ? -0.92 : 0.92;
      forceY = 0.30 + dy * invDistance * 0.18;
    }
    body.applyImpulse({ x: forceX * magnitude, y: forceY * magnitude }, true);
  }
}

export function openingStrike(bodies: BodyRecords, x: number, y: number, count: number, struckCoins = 0, applyPulse = true): BattleEvent {
  const strength = 1 + Math.min(19, Math.max(0, count - 1)) / 19;
  // The board absorbs repeated pulses. A large volley still transfers more
  // force than a sequence of single-coin impacts.
  const pressure = 0.24 + 0.76 / (1 + struckCoins / (3 + (count - 1) * 0.44));
  if (applyPulse) impulse(bodies, x, y, 0.37 + strength * 0.20, (1.16 + strength * 1.08) * pressure, 'forward');
  return { kind: 'strike', x, y, strength };
}

function colliderFor(feature: BattleFeature): RAPIER.ColliderDesc {
  const hx = feature.width * BOARD_WIDTH / 2;
  const hy = feature.height * BOARD_DEPTH / 2;
  const solid = feature.kind === 'bumper' || feature.kind === 'gate' || feature.kind === 'vault';
  const collider = feature.kind === 'bumper' ? RAPIER.ColliderDesc.ball(Math.min(hx, hy)) : RAPIER.ColliderDesc.cuboid(hx, hy);
  collider.setTranslation(feature.x * BOARD_WIDTH, feature.y * BOARD_DEPTH).setRotation(feature.angle ?? 0);
  if (!solid) return collider.setSensor(true);
  return collider.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
    .setContactForceEventThreshold(feature.kind === 'bumper' ? 0.07 : feature.kind === 'vault' ? 0.48 : 0.18)
    .setRestitution(feature.kind === 'bumper' ? 0.94 : 0.35)
    .setFriction(0.18);
}

export class BattlePhysics {
  private readonly world: RAPIER.World;
  private readonly eventQueue = new RAPIER.EventQueue(true);
  private readonly fixtures: Fixture[] = [];
  private readonly byCollider = new Map<number, Fixture>();
  private readonly state: BattleSnapshot;

  constructor(world: RAPIER.World, features: readonly BoardFeature[], snapshot: BattleSnapshot) {
    this.world = world;
    this.state = { ...snapshot, fixtures: snapshot.fixtures.map((state) => ({ ...state })) };
    const states = new Map(this.state.fixtures.map((state) => [state.id, state]));
    for (const feature of features.filter(isBattleFeature).sort((a, b) => a.id - b.id)) {
      const state = states.get(feature.id);
      if (!state || state.spent) continue;
      const collider = world.createCollider(colliderFor(feature));
      const fixture = { feature, state, collider };
      this.fixtures.push(fixture);
      this.byCollider.set(collider.handle, fixture);
    }
  }

  snapshot(): BattleSnapshot {
    return { ...this.state, fixtures: this.state.fixtures.map((state) => ({ ...state })) };
  }

  isSpent(id: number): boolean {
    return this.state.fixtures.some((fixture) => fixture.id === id && fixture.spent);
  }

  fixtureHits(id: number): number {
    return this.state.fixtures.find((fixture) => fixture.id === id)?.hits ?? 0;
  }

  get vaultChargeLights(): number {
    return Number(Boolean(this.state.heavyStrike))
      | (Number(this.state.charges >= 2) << 1)
      | (Number(this.state.fixtures.filter(fixture => fixture.hits >= 2).length >= 2) << 2);
  }

  strike(bodies: BodyRecords, x: number, y: number, count: number, applyPulse: boolean): BattleEvent {
    const struckCoins = this.state.struckCoins ?? 0;
    this.state.struckCoins = struckCoins + count;
    this.state.heavyStrike = count >= 8;
    return openingStrike(bodies, x, y, count, struckCoins, applyPulse);
  }

  destroy(): void {
    this.eventQueue.free();
  }

  step(bodies: BodyRecords, events: BattleEvent[]): void {
    this.state.tick += 1;
    this.world.step(this.eventQueue);
    const hitFixtures = new Set<Fixture>();
    this.eventQueue.drainContactForceEvents((event) => {
      const first = this.byCollider.get(event.collider1());
      const second = this.byCollider.get(event.collider2());
      const fixture = first ?? second;
      if (!fixture || (first && second)) return;
      const other = this.world.getCollider(first ? event.collider2() : event.collider1())?.parent();
      if (other?.isDynamic()) hitFixtures.add(fixture);
    });

    // Evaluate all triggers against the step that just completed. When two
    // fixtures react together, stable feature ID order defines the chain.
    const ready = this.fixtures.filter((fixture) => {
      const { feature, state, collider } = fixture;
      if (state.spent || state.cooldown > this.state.tick) return false;
      if (feature.kind === 'gate' || feature.kind === 'bumper' || feature.kind === 'vault') return hitFixtures.has(fixture);
      return this.hasMovingCoin(collider);
    });
    for (const fixture of ready) this.activate(fixture, bodies, events);
  }

  private hasMovingCoin(sensor: RAPIER.Collider): boolean {
    let moving = false;
    this.world.intersectionPairsWith(sensor, (other) => {
      const body = other.parent();
      if (moving || !body?.isDynamic() || !this.world.intersectionPair(sensor, other)) return;
      const velocity = body.linvel();
      moving = velocity.x * velocity.x + velocity.y * velocity.y > 0.09;
    });
    return moving;
  }

  private activate(fixture: Fixture, bodies: BodyRecords, events: BattleEvent[]): void {
    const { feature, state } = fixture;
    const { x, y } = feature;
    switch (feature.kind) {
      case 'bumper':
        this.charge(state, 24);
        impulse(bodies, x, y, 0.39, 2.40 * this.fixturePower(state), 'forward');
        events.push({ kind: 'bounce', x, y, strength: 1 });
        break;
      case 'magnet': {
        this.charge(state, 25);
        const releasing = state.hits % 2 === 0;
        impulse(bodies, x, y, releasing ? 0.41 : 0.37,
          (releasing ? 3.35 : 1.65) * this.fixturePower(state), releasing ? 'forward' : 'gather');
        events.push({ kind: 'magnet', x, y, strength: releasing ? 1.65 : 0.80 });
        break;
      }
      case 'vent':
        state.hits += 1;
        state.cooldown = this.state.tick + 22;
        impulse(bodies, x, y, 0.57, 4.7, 'side');
        events.push({ kind: 'vent', x, y, strength: 1.2 });
        break;
      case 'gate':
        this.charge(state, 13);
        if (state.hits < (feature.requiredHits ?? 2)) {
          events.push({ kind: 'bounce', x, y, strength: 0.60, gateHits: state.hits });
          break;
        }
        this.spend(fixture);
        impulse(bodies, x, y - 0.033, 0.52, 4.05, 'forward');
        events.push({ kind: 'break', x, y, strength: 1.45 });
        break;
      case 'vault':
        if (!this.state.heavyStrike || this.state.charges < 2
          || this.fixtures.filter((other) => other.state.hits >= 2).length < 2) break;
        this.state.vaultOpened = true;
        this.spend(fixture);
        // The tower and surrounding coins are already in the chamber. Their
        // actual trips across the front edge determine the award.
        impulse(bodies, x, y - 0.13, 0.72, 15, 'forward');
        events.push({ kind: 'vault', x, y, strength: 2.4 });
        break;
    }
  }

  private charge(state: FixtureState, delay: number): void {
    if (state.hits === 0) this.state.charges += 1;
    state.hits += 1;
    state.cooldown = this.state.tick + delay;
  }

  private fixturePower(state: FixtureState): number {
    return 0.29 + 0.71 / (1 + (state.hits - 1) * 0.70);
  }

  private spend(fixture: Fixture): void {
    fixture.state.spent = true;
    this.byCollider.delete(fixture.collider.handle);
    this.world.removeCollider(fixture.collider, true);
  }
}
