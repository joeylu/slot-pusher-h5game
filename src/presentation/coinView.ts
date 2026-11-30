import { Container, Graphics, Sprite } from 'pixi.js';
import { ART_SCALE } from '../assets/pixel/cabinetArt.ts';
import { bakeryInk } from '../assets/pixel/bearBakeryPalette.ts';
import { PAYOUT_COIN_ANGLE } from '../assets/pixel/bearBakeryPusherArt.ts';
import { trayReboundPoint, type TrayCoinArc, type TrayCoinImpact } from './trayCoinCartoon.ts';
import type { createCabinetView } from '../ui/cabinet/createCabinetView';
import type { BoardFeature, PieceKind } from '../game/physics/boardLayouts';
import type { Pusher, PusherExit } from '../game/physics/pusher';
import { SUPPORTED_LIP_MOTION } from '../game/physics/pusherTiming.ts';
import { insertFallMs, insertLandsAt, landsAt, type PushProgress } from '../game/physics/pusherTurn.ts';
import { FALL_MS } from '../game/session/roundTiming.ts';

type View = ReturnType<typeof createCabinetView>;
type ManualOrLegacyBatch = PushProgress & { phase?: 'pushing' };
type SpecialPiece = Exclude<PieceKind, 'coin'>;
type Point = { x: number; y: number };
type TrayLanding = { at: Point; slot?: number };
export type TrayRewardCue = 'key-first' | 'key-pair' | 'tower' | 'premium-tower';
export type TrayReward = { amount: number; cue?: TrayRewardCue; preview?: boolean };
type TrayContact = TrayCoinImpact & { piece: PieceKind; reward?: TrayReward };
type WalletSource = 'slot' | 'tray';
type TrayDeposit = TrayLanding & {
  sprite?: Sprite; origin: Point; elapsed: number; duration: number; spread: number; arrive(): void;
};
type ReserveFlight = {
  sprite?: Sprite; origin: Point; slot: number; elapsed: number; duration: number;
};

const TRAY_CONTACT = 0.65;
const TRAY_REBOUND_END = 0.84;
const LIP_DEPARTURE = 0.25;
const UPPER_CONTACT = 0.40;
const UPPER_RELEASE = 0.66;
const RESERVE_COIN_SIZE = 22 * ART_SCALE;
const RESERVE_FEED_INTERVAL = 29;
const BUMPER_REBOUND_MS = 315;
const VAULT_UNLOCK_MS = 230;
const VENT_PUFF_MS = 260;
const BOARD_COIN_TINTS = [0xffffff, 0xf3e5bf, 0xe6d4af, 0xfff0d2, 0xf3d8ae];

const PIECE_SCALE: Record<SpecialPiece, number> = { chip: 1.57, ball: 1.52, key: 1.8, tower: 2.64 };

export function createCoinView(view: View, pusher: Pusher, motion: Readonly<{ matches: boolean }>) {
  const sprites = new Map<number, Sprite>();
  const leaving = new Map<number, {
    exit: PusherExit; origin: Point; landing?: TrayLanding; reward?: TrayReward; arc?: TrayCoinArc;
    elapsed: number; duration: number; scale: number; arrive(): void;
  }>();
  const deposits: TrayDeposit[] = [];
  const walletFlights: Array<{
    sprite: Sprite; elapsed: number; from: Point; duration: number; index: number;
    source: WalletSource; highlight: boolean; arrive(): void;
  }> = [];
  const reserveFlights: ReserveFlight[] = [];
  const { board: { x, y, width, height }, mouth, tray } = view.layout;
  const { coinRadiusX, coinRadiusY } = pusher.geometry;
  const coinWidth = coinRadiusX * width * 2;
  const coinHeight = coinRadiusY * height * 2;
  let features: Pusher['features'] | undefined;
  let fixtureHits: number[] = [];
  let previewFixture: BoardFeature | undefined;
  let rails: Graphics | undefined;
  let light: Graphics | undefined;
  let vaultLatch: Graphics | undefined;
  let bumperAge = BUMPER_REBOUND_MS;
  let vaultAge = VAULT_UNLOCK_MS;
  let ventAge = VENT_PUFF_MS;
  let vaultLights = -1;
  let fixturesDirty = true;
  const spillLayers = new Map<number, { layer: Container; mask: Graphics }>();
  const highlights: Array<{ x: number; y: number; intensity: number; age: number }> = [];
  const feedLines = new Graphics({ label: 'gold speed lines on inserted coins', eventMode: 'none' });
  view.fallingLayer.addChild(feedLines);
  let edgeCoin: { id: number; age: number } | undefined;
  view.coinLayer.sortableChildren = true;

  function projectBoard(at: Point, layer = view.fallingLayer): Point {
    return layer.toLocal(at, view.coinLayer);
  }

  function projectScale(at: Point, projected: Point, layer = view.fallingLayer): number {
    return projectBoard({ x: at.x + 1, y: at.y }, layer).x - projected.x;
  }

  function token(id: number, layer: View['coinLayer']): Sprite {
    let sprite = sprites.get(id);
    if (!sprite) {
      const tint = BOARD_COIN_TINTS[(id ^ (id >>> 3)) % BOARD_COIN_TINTS.length];
      sprite = new Sprite({ texture: view.textures.coin, anchor: 0.5, tint });
      sprites.set(id, sprite);
    }
    if (sprite.parent !== layer) layer.addChild(sprite);
    return sprite;
  }

  function place(sprite: Sprite, screenX: number, screenY: number, angle: number, face = 1, scale = 1,
    currency: 'wallet' | 'token' = 'token'): void {
    const { coin, coinEdge, walletCoin, walletCoinEdge } = view.textures;
    sprite.texture = currency === 'wallet'
      ? (face < 0.24 ? walletCoinEdge : walletCoin)
      : (face < 0.24 ? coinEdge : coin);
    sprite.position.set(screenX, screenY);
    sprite.rotation = angle;
    sprite.width = coinWidth * scale;
    sprite.height = coinHeight * scale * (0.28 + 0.72 * face);
    sprite.zIndex = screenY;
  }

  function placePiece(sprite: Sprite, screenX: number, screenY: number, angle: number, piece: PieceKind | undefined, value = 0, scale = 1): void {
    place(sprite, screenX, screenY, angle, 1, scale);
    if (!piece || piece === 'coin') return;
    const texture = view.textures.prizes[piece === 'tower' && value >= 40 ? 'premiumTower' : piece];
    sprite.texture = texture;
    sprite.tint = 0xffffff;
    sprite.width = coinWidth * PIECE_SCALE[piece] * scale;
    sprite.height = sprite.width * (texture.height / texture.width);
  }

  function drawRails(): void {
    const current = previewFixture
      ? [...pusher.features.filter(({ kind }) => kind !== previewFixture?.kind), previewFixture]
      : pusher.features;
    const recentHits = current.map((feature) => feature.id === undefined ? 0 : pusher.fixtureHits(feature.id));
    const newVaultLights = pusher.vaultChargeLights;
    if (!fixturesDirty && features && current.length === features.length
      && vaultLights === newVaultLights
      && current.every((item, i) => item === features![i] && recentHits[i] === fixtureHits[i])) return;
    fixturesDirty = false;
    features = current;
    fixtureHits = recentHits;
    vaultLights = newVaultLights;
    if (!features.length && !rails) return;
    if (!rails) {
      rails = new Graphics({ label: 'physical playfield fixtures' });
      view.coinLayer.addChild(rails);
      rails.zIndex = 0;
    }
    const deck = rails;
    deck.clear();
    vaultLatch?.clear();
    features.forEach((feature, index) => {
      const w = width * feature.width;
      const h = height * feature.height;
      const left = x + width * feature.x - w / 2;
      const top = y + height * feature.y - h / 2;
      if (feature.kind === 'spill') {
        const leftExit = feature.x < 0.5;
        const belt = Math.min(19, w * 0.46);
        const rim = leftExit ? left + w - belt : left;
        deck.rect(left, top, w, h).fill('#170f0b')
          .rect(left, top, w, Math.min(5, h)).fill('#35241a')
          .rect(rim, top, belt, h).fill('#55301f');
        for (let dy = 3; dy + belt + 4 < h; dy += belt + 9) {
          const heel = leftExit ? rim + belt : rim;
          const toe = leftExit ? rim : rim + belt;
          deck.poly([heel, top + dy, toe, top + dy + belt, toe, top + dy + belt + 4, heel, top + dy + 4])
            .fill('#aa694c');
        }
      } else if (!feature.kind || feature.kind === 'rail' || feature.kind === 'block') {
        const cap = Math.min(7, w / 3, h / 3);
        deck.chamferRect(left, top + 3, w, h, cap).fill(bakeryInk.shadow)
          .chamferRect(left, top, w, h, cap).fill('#a7663f')
          .rect(left + cap, top + cap, w - cap * 2, h - cap * 2).fill(bakeryInk.walnut)
          .rect(left + cap, top + 1, w - cap * 2, 2).fill('#e4b079');
      } else drawDevice(deck, feature, left, top, w, h, fixtureHits[index]);
    });
    const vault = pusher.vaultFeature;
    if (vault && previewFixture?.kind !== 'vault' && !current.includes(vault)) {
      drawVault(deck, x + width * vault.x, y + height * vault.y, width * vault.width, height * vault.height,
        motion.matches ? 1 : vaultAge / VAULT_UNLOCK_MS);
    }
  }

  function drawVault(g: Graphics, cx: number, cy: number, w: number, h: number, unlocked: number): void {
    const travel = unlocked * (2 - unlocked);
    const span = w * 0.89;
    const railOffset = span / 2;
    const railLength = w * 0.34;
    for (const side of [-1, 1]) {
      const railX = cx + side * railOffset;
      g.chamferRect(railX - 9, cy - railLength, 18, railLength + h, 4).fill('#3a2417')
        .chamferRect(railX - 7, cy - railLength + 2, 14, railLength + h - 5, 3).fill('#9d6039')
        .rect(railX - 5, cy - railLength + 6, 3, railLength + h - 13).fill('#e3ad73');
    }
    const latchWidth = span * (1 - 0.8 * travel);
    const latchEnd = cx + railOffset + 8;
    const lockX = latchEnd - latchWidth / 2;
    if (!vaultLatch) {
      vaultLatch = new Graphics({ label: 'coin tower vault latch', eventMode: 'none' });
      view.coinLayer.addChild(vaultLatch);
    }
    vaultLatch.zIndex = cy + h * 0.6;
    vaultLatch.chamferRect(latchEnd - latchWidth, cy - h * 0.57, latchWidth, h * 1.14, 4).fill('#482a19')
      .chamferRect(latchEnd - latchWidth + 3, cy - h * 0.39, latchWidth - 6, h * 0.77, 3).fill('#be8050')
      .rect(latchEnd - latchWidth + 8, cy - h * 0.34, latchWidth - 16, 2).fill('#e6b681')
      .circle(lockX, cy, 13).fill('#63391e').circle(lockX, cy - 1, 10).fill('#efb556')
      .circle(lockX, cy - 3, 3).rect(lockX - 2, cy - 2, 4, 6).fill('#54311d');
    if (travel > 0 && travel < 1) {
      vaultLatch.circle(lockX, cy - 1, 13).stroke({ color: '#fff0b5', width: 3, alpha: 1 - travel });
    }
    for (let index = 0; index < 3; index++) {
      const dx = (index - 1) * Math.min(30, w * 0.17);
      const lit = unlocked > 0 || (vaultLights & (1 << index)) !== 0;
      vaultLatch.chamferRect(cx + dx - 9, cy - h / 2 - 18, 18, 15, 4).fill('#312014')
        .chamferRect(cx + dx - 6, cy - h / 2 - 15, 12, 9, 3).fill(lit ? '#ffc265' : '#744724');
      if (lit) vaultLatch.rect(cx + dx - 4, cy - h / 2 - 14, 8, 3).fill('#fff1b6');
    }
  }

  function drawDevice(g: Graphics, feature: BoardFeature, left: number, top: number, w: number, h: number, hits: number): void {
    const cx = left + w / 2;
    const cy = top + h / 2;
    if (feature.kind === 'bumper') {
      const radius = Math.min(w, h) / 2;
      const phase = bumperAge / BUMPER_REBOUND_MS;
      const press = motion.matches ? 0 : phase < 0.21 ? phase / 0.21 : Math.max(0, 1 - (phase - 0.21) / 0.18);
      const rebound = motion.matches || phase < 0.31 ? 0 : Math.sin((phase - 0.31) / 0.69 * Math.PI) * (1 - phase) * 1.15;
      const capY = cy - radius * (0.53 - press * 0.83 + rebound * 1.06);
      const capX = radius * (0.79 + press * 0.34 - rebound * 0.14);
      const capSquash = radius * (0.38 - press * 0.20 + rebound * 0.11);
      const baseY = cy + radius * 0.45;
      g.ellipse(cx, baseY + 2, radius * 0.88, radius * 0.5).fill(bakeryInk.shadow)
        .ellipse(cx, baseY, radius * 0.83, radius * 0.47).fill('#b57840').stroke({ color: '#e0b479', width: 2 })
        .rect(cx - radius * 0.33, capY, radius * 0.66, baseY - capY).fill('#4b4229');
      for (let y = capY + 5; y < baseY - 2; y += 4) {
        g.rect(cx - radius * 0.29, y, radius * 0.58, 2).fill('#ad9757');
      }
      g.ellipse(cx, capY + 3, capX, capSquash).fill('#915628')
        .ellipse(cx, capY, capX, capSquash).fill(phase < 0.58 ? '#fff1bf' : '#eac991')
        .ellipse(cx, capY - 1, radius * 0.58, radius * 0.23).fill('#ffe5b5');
      for (const side of [-1, 1]) {
        g.rect(cx + side * radius * 0.62 - 2, baseY, 4, 3).fill('#ffe0a6');
        if (phase > 0.28 && phase < 0.8) {
          const jump = motion.matches ? 0 : phase * radius;
          g.moveTo(cx + side * radius * 0.39, baseY + jump)
            .lineTo(cx + side * radius * 0.55, baseY + jump + 8)
            .stroke({ color: '#ffe0a6', width: 3, alpha: 1 - phase });
        }
      }
    } else if (feature.kind === 'magnet') {
      const halfGap = 18;
      const poleWidth = w / 2 - halfGap - 6;
      const poleTop = top + 5;
      const poleHeight = h * 0.68;
      const baseTop = top + h * 0.65;
      const baseHeight = h * 0.31;
      g.chamferRect(left, baseTop, w, baseHeight, 5).fill(bakeryInk.shadow)
        .chamferRect(left + 3, baseTop + 2, w - 6, baseHeight - 5, 3).fill('#965735')
        .rect(left + 12, baseTop + 3, w - 24, 3).fill('#d49a61');
      for (const side of [-1, 1]) {
        const poleX = side < 0 ? cx - halfGap - poleWidth : cx + halfGap;
        const tipX = side < 0 ? cx - halfGap - 9 : cx + halfGap;
        g.chamferRect(poleX, poleTop, poleWidth, poleHeight, 4).fill('#302a19')
          .chamferRect(poleX + 2, poleTop + 2, poleWidth - 4, poleHeight - 5, 3).fill('#68643b')
          .rect(poleX + 4, poleTop + 4, poleWidth - 8, 4).fill('#99925c')
          .rect(poleX + 4, poleTop + poleHeight - 8, poleWidth - 8, 3).fill('#454128')
          .rect(tipX, poleTop + 9, 9, poleHeight - 13).fill('#d0a66b')
          .rect(tipX, poleTop + 9, 9, 4).fill('#ffe4aa')
          .rect(cx + side * (w / 2 - 13) - 2, baseTop + baseHeight * 0.55, 5, 4).fill('#efbf78');
      }
    } else if (feature.kind === 'vent') {
      g.chamferRect(left, top, w, h, 6).fill('#4a2d1c').stroke({ color: '#e0a36b', width: 2 })
        .chamferRect(left + 4, top + 4, w - 8, h - 8, 4).fill('#9e5e37')
        .chamferRect(left + 9, top + 9, w - 18, h - 18, 3).fill('#33251a');
      const side = feature.x < 0.5 ? -1 : 1;
      const elapsed = ventAge / VENT_PUFF_MS;
      const jet = motion.matches ? 0.42 : elapsed;
      for (let offset = -1; offset <= 1; offset++) {
        const slotY = cy + offset * h * 0.2;
        g.chamferRect(cx - w * 0.36, slotY - 3, w * 0.72, 7, 2).fill('#20170f')
          .rect(cx - w * 0.32, slotY + 3, w * 0.64, 1).fill('#e3a877');
        if (elapsed >= 1) continue;
        const mouthX = cx + side * w * 0.36;
        const travel = 18 + jet * (offset === 0 ? 110 : 85);
        const tail = Math.max(0, travel - 61);
        const fade = Math.min(1, (1 - elapsed) * 2);
        for (let segment = 0; segment < 3; segment++) {
          const start = tail + segment * (travel - tail) / 3;
          const end = start + (travel - tail) * 0.23;
          const row = Math.round(slotY + offset * start * 0.13);
          const length = Math.max(2, Math.round(end - start));
          g.rect(Math.round(mouthX + side * start) - (side < 0 ? length : 0), row, length, segment ? 3 : 5)
            .fill({ color: segment ? '#f8d8a2' : '#fff0c2', alpha: fade * (1 - segment * 0.18) });
        }
      }
    } else if (feature.kind === 'vault') {
      drawVault(g, cx, cy, w, h, feature === previewFixture ? (motion.matches ? 1 : vaultAge / VAULT_UNLOCK_MS) : 0);
    } else {
      const angle = feature.angle ?? 0;
      const px = (dx: number, dy: number) => cx + dx * Math.cos(angle) - dy * Math.sin(angle);
      const py = (dx: number, dy: number) => cy + dx * Math.sin(angle) + dy * Math.cos(angle);
      const corners = [-1, 1, 1, -1].flatMap((side, index) => {
        const dx = side * w / 2;
        const dy = (index < 2 ? -1 : 1) * h / 2;
        return [px(dx, dy), py(dx, dy)];
      });
      g.poly(corners).fill('#a26234').stroke({ color: '#e0ab6a', width: 4 });
      const capacity = feature.requiredHits ?? 2;
      for (let index = 0; index < capacity; index++) {
        const offset = (index - (capacity - 1) / 2) * 0.76 / Math.max(1, capacity - 1);
        const dx = w * offset;
        g.moveTo(px(dx - 4, -h * 0.38), py(dx - 4, -h * 0.38))
          .lineTo(px(dx + 4, h * 0.38), py(dx + 4, h * 0.38))
          .stroke({ color: index < hits ? '#ffdb89' : '#573926', width: 5 });
      }
    }
  }

  function kick(boardX: number, boardY: number, intensity: number): void {
    if (highlights.length < 9) highlights.push({ x: x + width * boardX, y: y + height * boardY, intensity, age: 0 });
  }

  function animateFixture(kind: 'bumper' | 'vault' | 'vent'): void {
    if (kind === 'bumper') bumperAge = 0;
    else if (kind === 'vault') vaultAge = 0;
    else ventAge = 0;
    fixturesDirty = true;
  }

  function update(dt: number): void {
    if (bumperAge < BUMPER_REBOUND_MS || vaultAge < VAULT_UNLOCK_MS || ventAge < VENT_PUFF_MS) {
      bumperAge = Math.min(BUMPER_REBOUND_MS, bumperAge + dt);
      vaultAge = Math.min(VAULT_UNLOCK_MS, vaultAge + dt);
      ventAge = Math.min(VENT_PUFF_MS, ventAge + dt);
      fixturesDirty = true;
    }
    if (edgeCoin) {
      edgeCoin.age += dt;
      if (edgeCoin.age >= 460) edgeCoin = undefined;
    }
    if (!highlights.length) return;
    if (!light) {
      light = new Graphics({ label: 'reflected battle impact' });
      light.zIndex = 1800;
      view.coinLayer.addChild(light);
    }
    light.clear();
    for (let i = highlights.length - 1; i >= 0; i--) {
      const hit = highlights[i];
      hit.age += dt;
      const time = hit.age / 195;
      if (time >= 1) { highlights.splice(i, 1); continue; }
      light.ellipse(hit.x, hit.y, 28 + time * 65 * hit.intensity, 15 + time * 28)
        .fill({ color: '#ffeeb6', alpha: (1 - time) ** 2 * hit.intensity * 0.21 });
    }
  }

  function tipAtEdge(): Point | undefined {
    const coin = pusher.coins.filter(({ x, y }) => y > 0.88 && x > 0.13 && x < 0.87)
      .reduce<Pusher['coins'][number] | undefined>((closest, candidate) =>
        !closest || candidate.y > closest.y ? candidate : closest, undefined);
    if (!coin) return;
    if (!motion.matches && pusher.motion !== SUPPORTED_LIP_MOTION) edgeCoin = { id: coin.id, age: 0 };
    return { x: x + coin.x * width, y: y + coin.y * height };
  }

  function drawShelfLoading(sprite: Sprite, slotX: number, target: Point, t: number, durationMs: number): void {
    const front = y + pusher.pusherY * height;
    const rim = projectBoard({ x: slotX, y: front });
    const upper = projectBoard({ x: slotX, y: Math.max(y + 26, front + view.layout.feedShelfOffset) });
    let flight: Point;
    let face = 1;
    if (t < UPPER_CONTACT) {
      const dive = t / UPPER_CONTACT;
      const blend = dive * dive * (3 - 2 * dive);
      flight = { x: mouth.x + (upper.x - mouth.x) * blend, y: mouth.y + (upper.y - mouth.y) * dive ** 2 };
      face = 0.45 + 0.55 * Math.abs(Math.cos(dive * Math.PI * 2));
    } else if (t < UPPER_RELEASE) {
      const slide = (t - UPPER_CONTACT) / (UPPER_RELEASE - UPPER_CONTACT);
      flight = { x: upper.x, y: upper.y + (rim.y - upper.y) * slide - Math.sin(slide * Math.PI) * 4 };
    } else {
      const drop = (t - UPPER_RELEASE) / (1 - UPPER_RELEASE);
      const blend = drop * drop * (3 - 2 * drop);
      const arrivalTravel = pusher.releaseSpeedY * height * projectScale({ x: slotX, y: front }, rim)
        * (1 - UPPER_RELEASE) * durationMs / 1000;
      flight = {
        x: rim.x + (target.x - rim.x) * blend,
        y: rim.y + (target.y - rim.y) * blend + arrivalTravel * drop ** 2 * (drop - 1),
      };
      face = 1 - 0.58 * Math.sin(drop * Math.PI);
    }
    place(sprite, flight.x, flight.y, 0, face);
  }

  function draw(turn: ManualOrLegacyBatch | null): void {
    feedLines.clear();
    drawRails();
    view.setPusher(y + height * pusher.pusherY);
    const visible = new Set(leaving.keys());
    for (const coin of pusher.coins) {
      visible.add(coin.id);
      const openingX = pusher.sideOpeningX(coin.x);
      const straddlesOpening = coin.y >= pusher.sideOpeningY(coin.x) && Math.abs(coin.x - openingX) < coinRadiusX;
      const tip = coin.tip ?? 0;
      const extendsPastLip = tip > 0 && coin.y + coinRadiusY >= pusher.frontEdgeY;
      const outside = straddlesOpening || extendsPastLip;
      const layer = outside ? view.boardOverhangLayer : view.coinLayer;
      const sprite = token(coin.id, layer);
      const worldPoint = { x: x + coin.x * width, y: y + coin.y * height };
      const at = outside ? projectBoard(worldPoint, layer) : worldPoint;
      const tilt = edgeCoin?.id === coin.id ? Math.sin(edgeCoin.age / 25) * 0.22 * (1 - edgeCoin.age / 460) : 0;
      const scale = extendsPastLip ? projectScale(worldPoint, at, layer) : 1;
      placePiece(sprite, at.x, at.y, coin.angle + tilt, coin.piece, coin.value, scale);
      sprite.scale.y *= 1 - tip * 0.51;
    }

    if (turn) {
      const fallMs = turn.phase === 'pushing' ? FALL_MS : insertFallMs(pusher.motion);
      const landingAt = turn.phase === 'pushing' ? landsAt : (index: number) => insertLandsAt(index, pusher.motion);
      const arrivalTravelY = pusher.releaseSpeedY * height * fallMs / 1000;
      for (let index = turn.landed; index < turn.slots.length; index++) {
        const remaining = landingAt(index) - turn.elapsed;
        const progress = 1 - remaining / fallMs;
        if (progress < 0 || progress >= 1) continue;
        const slot = turn.slots[index];
        const landing = pusher.landingPoint(slot, remaining);
        const blend = progress * progress * (3 - 2 * progress);
        const landingAtScreen = projectBoard({ x: x + landing.x * width, y: y + landing.y * height });
        visible.add(slot.id);
        const sprite = token(slot.id, view.fallingLayer);
        if (pusher.motion === SUPPORTED_LIP_MOTION) {
          drawShelfLoading(sprite, x + landing.x * width, landingAtScreen, progress, fallMs);
          if (progress < UPPER_CONTACT || progress >= UPPER_RELEASE) drawFeedSpeedLines(sprite, progress, index === 0);
          continue;
        }
        const approach = progress * progress * (progress - 1);
        const fallX = mouth.x + (landingAtScreen.x - mouth.x) * blend;
        const fallY = mouth.y + (landingAtScreen.y - mouth.y) * blend + arrivalTravelY * approach;
        const spin = (1 - progress) * (1.35 + slot.id % 5 * 0.1) * Math.PI * 2;
        place(sprite, fallX, fallY, Math.sin(spin * 0.5) * 0.24,
          Math.abs(Math.cos(spin)), 1 + (1 - progress) * 0.18);
        drawFeedSpeedLines(sprite, progress, index === 0);
      }
    }

    for (const [id, sprite] of sprites) {
      if (!visible.has(id)) {
        sprite.destroy();
        sprites.delete(id);
      }
    }
  }

  function drawFeedSpeedLines(sprite: Sprite, progress: number, first: boolean) {
    if (motion.matches) return;
    const x = Math.round(sprite.x);
    const y = Math.round(sprite.y);
    const length = (first ? 126 : 85) * Math.min(1, 0.48 + progress);
    const top = Math.round(Math.max(mouth.y - 16, y - length - 25));
    const edge = y - 18;
    if (edge - top < 8) return;
    feedLines.poly([x - 10, edge, x - 4, top, x + 4, top, x + 11, edge])
      .fill({ color: 0xffad49, alpha: first ? 0.62 : 0.44 })
      .rect(x - 3, top + 5, 6, edge - top - 5).fill({ color: 0xffedb0, alpha: 0.89 });
    for (const side of [-1, 1]) {
      const streakX = x + side * (first ? 27 : 19);
      feedLines.rect(streakX - 2, Math.round((top + edge) * 0.5), 4, Math.round((edge - top) * 0.33))
        .fill({ color: 0xffc564, alpha: 0.78 });
    }
  }

  function coinRebound(to: Point, spread = 0): TrayCoinArc {
    const sign = Math.abs(to.x - tray.x) < 53 && spread < 0 ? -1 : to.x < tray.x ? -1 : 1;
    const distance = 67 + Math.min(20, Math.abs(spread) * 0.3);
    const height = Math.min(49 + Math.abs(spread) * 0.18, to.y - tray.y + 34);
    return { from: { x: to.x - sign * distance, y: to.y }, to, height };
  }

  function trayPosition(origin: Point, at: Point, progress: number, spread = 0, approach?: Point, arc?: TrayCoinArc): Point {
    const rebound = motion.matches ? undefined : arc;
    const nudge = Math.max(-17, Math.min(17, (origin.x - at.x) * 0.14));
    const touchX = rebound?.from.x ?? at.x + nudge;
    if (progress <= TRAY_CONTACT) {
      const fall = progress / TRAY_CONTACT;
      if (approach) {
        const blend = fall ** 2 * (3 - 2 * fall);
        const carry = fall * (1 - fall) ** 2;
        return {
          x: origin.x + (touchX - origin.x) * blend + approach.x * carry,
          y: origin.y + (at.y - origin.y) * blend + approach.y * carry,
        };
      }
      return {
        x: origin.x + (touchX - origin.x) * fall + spread * Math.sin(Math.PI * fall),
        y: origin.y + (at.y - origin.y) * fall ** 2 - Math.abs(spread) * 0.72 * Math.sin(Math.PI * fall),
      };
    }
    if (progress <= TRAY_REBOUND_END) {
      const bounce = (progress - TRAY_CONTACT) / (TRAY_REBOUND_END - TRAY_CONTACT);
      if (rebound) return trayReboundPoint(rebound, bounce);
      const lift = motion.matches ? 0 : 12 * 4 * bounce * (1 - bounce);
      return { x: touchX - nudge * 0.62 * bounce, y: at.y - lift };
    }
    const slide = (progress - TRAY_REBOUND_END) / (1 - TRAY_REBOUND_END);
    const finalLift = motion.matches ? 0 : 4 * 4 * slide * (1 - slide);
    return { x: at.x + (rebound ? 0 : nudge * 0.38 * (1 - slide) ** 2), y: at.y - finalLift };
  }

  function drawTrayCoin(sprite: Sprite, at: Point, progress: number, slot: number | undefined, roll: number, fromBoard: boolean): void {
    const t = Math.min(1, progress / TRAY_CONTACT);
    const settled = t * t * (3 - 2 * t);
    const trayCoin = view.textures.trayCoin;
    const width = trayCoin.width * ART_SCALE;
    const height = trayCoin.height * ART_SCALE;
    sprite.texture = fromBoard && t < 0.9 ? view.textures.coin : trayCoin;
    sprite.position.set(at.x, at.y);
    const turn = (roll + (fromBoard ? 1.15 * Math.sin(t * Math.PI) : 0)) * (1 - settled);
    const wobbleTime = Math.max(0, (progress - TRAY_CONTACT) / (1 - TRAY_CONTACT));
    const wobble = 0.24 * Math.sin(2 * Math.PI * wobbleTime) * (1 - wobbleTime);
    sprite.rotation = PAYOUT_COIN_ANGLE * settled + (motion.matches ? 0 : turn + wobble);
    sprite.setSize(
      width * settled + (fromBoard ? coinWidth : width * 0.72) * (1 - settled),
      height * settled + (fromBoard ? coinHeight : height * 0.58) * (1 - settled),
    );
    sprite.tint = slot !== undefined && slot % 3 === 1 ? 0xf8d3a4 : 0xffffff;
    sprite.alpha = 1;
  }

  function lipFall(exit: PusherExit, origin: Point, duration: number, progress: number, scale: number) {
    const seconds = duration * progress / 1000;
    const vx = (exit.velocity?.x ?? 0) * width * scale;
    const vy = (exit.velocity?.y ?? 0) * height * scale;
    const dx = Math.tanh(vx * seconds / 27);
    const dy = Math.tanh(vy * seconds / 19);
    return {
      position: { x: origin.x + 27 * dx, y: origin.y + 19 * dy + 1550 * seconds ** 2 },
      velocity: { x: vx * (1 - dx * dx), y: vy * (1 - dy * dy) + 3100 * seconds },
    };
  }

  function trayAfterLip(exit: PusherExit, origin: Point, at: Point, duration: number, scale: number, progress: number, arc?: TrayCoinArc): Point {
    const { position, velocity } = lipFall(exit, origin, duration, LIP_DEPARTURE, scale);
    const remaining = (1 - LIP_DEPARTURE) * TRAY_CONTACT * duration / 1000;
    const approach = {
      x: velocity.x * remaining,
      y: Math.min(velocity.y * remaining, 2 * Math.max(0, at.y - position.y)),
    };
    return trayPosition(position, at, progress, 0, approach, arc);
  }

  function drawExit(exit: PusherExit, origin: Point, progress: number, duration: number, scale: number, landing?: TrayLanding, arc?: TrayCoinArc): void {
    const { x: startX, y: startY } = origin;
    const side = exit.kind === 'spill' ? (exit.x > 0.5 ? 1 : -1) : 0;
    const leavesLip = !side && Boolean(exit.velocity);
    const toPan = leavesLip ? (progress - LIP_DEPARTURE) / (1 - LIP_DEPARTURE) : progress;
    const layer = side ? spillLayers.get(side)?.layer ?? view.fallingLayer
      : toPan < TRAY_CONTACT ? view.fallingLayer : view.trayDepositLayer;
    const sprite = token(exit.id, layer);
    if (!side) {
      if (leavesLip && progress < LIP_DEPARTURE) {
        const turn = progress / LIP_DEPARTURE;
        const { position } = lipFall(exit, origin, duration, progress, scale);
        placePiece(sprite, position.x, position.y,
          exit.angle + (exit.spin ?? 0) * duration * progress / 1000 + turn * 0.13, exit.piece, exit.value, scale);
        sprite.scale.y *= (1 - (exit.tip ?? 0) * 0.51) * (1 - turn * 0.37);
        return;
      }
      const target = landing?.at ?? tray;
      const at = leavesLip ? trayAfterLip(exit, origin, target, duration, scale, toPan, arc)
        : trayPosition(origin, target, progress, 0, undefined, arc);
      const inheritedAngle = exit.angle + (leavesLip ? (exit.spin ?? 0) * duration * LIP_DEPARTURE / 1000 + 0.13 : 0);
      const airborne = leavesLip ? Math.max(0, 1 - toPan / TRAY_CONTACT) : 0;
      const aboveGapScale = 1 + (scale - 1) * airborne;
      if (landing && (!exit.piece || exit.piece === 'coin')) {
        drawTrayCoin(sprite, at, toPan, landing.slot, inheritedAngle, true);
        sprite.scale.set(sprite.scale.x * aboveGapScale, sprite.scale.y * aboveGapScale);
      } else {
        const turn = exit.piece === 'tower' ? 0.62 : 1.7;
        const roll = motion.matches ? 0 : inheritedAngle + Math.min(1, toPan / TRAY_CONTACT) * turn;
        placePiece(sprite, at.x, at.y, roll, exit.piece, exit.value, (1 - 0.26 * toPan) * aboveGapScale);
        sprite.alpha = 1;
      }
      sprite.scale.y *= 1 - (1 - (1 - (exit.tip ?? 0) * 0.51) * 0.63) * airborne;
      return;
    }
    const depth = motion.matches ? 0 : progress ** 1.25;
    const screenX = startX + side * (depth * coinWidth - coinWidth * 0.12);
    const screenY = startY + depth * 14;
    const angle = exit.angle + side * depth * 0.54;
    placePiece(sprite, screenX, screenY, angle, exit.piece, exit.value, scale * (1 - depth * 0.32));
    sprite.tint = progress < 0.18 ? 0xc1a47c : 0x715341;
    sprite.alpha = (1 - progress) ** 1.55;
  }

  function queueExit(exit: PusherExit, arrive: () => void, landing?: TrayLanding, reward?: TrayReward): Point {
    const worldPoint = { x: x + exit.x * width, y: y + exit.y * height };
    const origin = projectBoard(worldPoint);
    const scale = exit.velocity ? projectScale(worldPoint, origin) : 1;
    if (exit.kind === 'spill') {
      const side = exit.x < 0.5 ? -1 : 1;
      const gutter = pusher.features.find((feature) => feature.kind === 'spill' && (feature.x < 0.5 ? -1 : 1) === side);
      const rim = gutter ? gutter.x - side * gutter.width / 2 : exit.x;
      const { x: rimX } = view.fallingLayer.toLocal({ x: x + rim * width, y }, view.root);
      origin.x = rimX;
      if (!spillLayers.has(side)) {
        const keepLeft = side > 0;
        const layer = new Container({ label: 'side losses behind the rim', eventMode: 'none' });
        const mask = new Graphics({ label: 'side loss opening mask', eventMode: 'none' })
          .rect(keepLeft ? rimX - width * 2 : rimX, y - height, width * 2, height * 3).fill(0xffffff);
        view.fallingLayer.addChild(layer, mask);
        layer.mask = mask;
        spillLayers.set(side, { layer, mask });
      }
    }
    const duration = exit.kind === 'spill' ? 230 : motion.matches ? 300 : exit.velocity ? 485 : 400;
    const arc = exit.kind === 'player' && (!exit.piece || exit.piece === 'coin') ? coinRebound(landing?.at ?? tray) : undefined;
    leaving.set(exit.id, { exit, origin, landing, reward, arc, elapsed: 0, duration, scale, arrive });
    drawExit(exit, origin, 0, duration, scale, landing, arc);
    return origin;
  }

  function queueTrayDeposits(origin: Point, drops: readonly (TrayLanding & { arrive(): void })[]): void {
    drops.forEach((drop, index) => {
      const magnitude = 29 + (index % 5) * 9;
      const spread = motion.matches ? 0 : index % 2 ? magnitude : -magnitude;
      const deposit = { ...drop, origin, spread, elapsed: -index * 31, duration: motion.matches ? 190 : 290 };
      deposits.push(deposit);
      if (index === 0) drawTrayCoin(spawnDeposit(deposit), origin, 0, deposit.slot, spread * 0.033, false);
    });
  }

  function spawnDeposit(drop: TrayDeposit): Sprite {
    const sprite = new Sprite({ texture: view.textures.trayCoin, anchor: 0.5, label: 'coin settling into payout pan' });
    view.trayDepositLayer.addChild(sprite);
    drop.sprite = sprite;
    return sprite;
  }

  function animateExits(dt: number): TrayContact[] {
    const contacts: TrayContact[] = [];
    for (let index = 0; index < deposits.length;) {
      const drop = deposits[index];
      const contactAt = drop.duration * TRAY_CONTACT;
      const before = drop.elapsed;
      drop.elapsed += dt;
      if (drop.elapsed < 0) { index++; continue; }
      const arc = coinRebound(drop.at, drop.spread);
      if (before < contactAt && drop.elapsed >= contactAt) {
        const at = trayPosition(drop.origin, drop.at, TRAY_CONTACT, drop.spread, undefined, arc);
        const rebound = motion.matches ? undefined : {
          arc, duration: drop.duration * (TRAY_REBOUND_END - TRAY_CONTACT), age: drop.elapsed - contactAt,
        };
        contacts.push({ piece: 'coin', at, rebound });
      }
      const progress = drop.elapsed / drop.duration;
      if (progress >= 1) {
        drop.sprite?.destroy();
        deposits.splice(index, 1);
        drop.arrive();
        continue;
      }
      const at = trayPosition(drop.origin, drop.at, progress, drop.spread, undefined, arc);
      drawTrayCoin(drop.sprite ?? spawnDeposit(drop), at, progress, drop.slot, drop.spread * 0.033, false);
      index++;
    }
    for (const [id, animation] of leaving) {
      const contactProgress = animation.exit.velocity ? LIP_DEPARTURE + (1 - LIP_DEPARTURE) * TRAY_CONTACT : TRAY_CONTACT;
      const contactAt = animation.duration * contactProgress;
      const before = animation.elapsed;
      animation.elapsed += dt;
      if (animation.exit.kind === 'player' && before < contactAt && animation.elapsed >= contactAt) {
        const target = animation.landing?.at ?? tray;
        const at = animation.exit.velocity
          ? trayAfterLip(animation.exit, animation.origin, target, animation.duration, animation.scale, TRAY_CONTACT, animation.arc)
          : trayPosition(animation.origin, target, TRAY_CONTACT, 0, undefined, animation.arc);
        const rebound = !animation.arc || motion.matches ? undefined : {
          arc: animation.arc,
          duration: animation.duration * (TRAY_REBOUND_END - TRAY_CONTACT) * (animation.exit.velocity ? 1 - LIP_DEPARTURE : 1),
          age: animation.elapsed - contactAt,
        };
        contacts.push({ at, rebound, piece: animation.exit.piece ?? 'coin', reward: animation.reward });
      }
      const progress = animation.elapsed / animation.duration;
      if (progress < 1) {
        drawExit(animation.exit, animation.origin, progress, animation.duration, animation.scale, animation.landing, animation.arc);
      } else {
        sprites.get(id)?.destroy();
        sprites.delete(id);
        leaving.delete(id);
        animation.arrive();
      }
    }
    return contacts;
  }

  function flyToWallet(from: Point, index: number, arrive: () => void, source: WalletSource = 'tray', highlight = false): void {
    const sprite = new Sprite({ texture: view.textures.walletCoin, anchor: 0.5, label: 'coin flying to wallet' });
    place(sprite, from.x, from.y, -Math.PI / 4, 1, 1.25, 'wallet');
    view.fallingLayer.addChild(sprite);
    const duration = source === 'slot' ? (motion.matches ? 225 : 380) : (motion.matches ? 295 : 490);
    walletFlights.push({ sprite, from, elapsed: 0, duration, index, source, highlight, arrive });
  }

  function animateWallet(dt: number) {
    const target = view.layout.walletIntake;
    let trail: Point | undefined;
    let payoutLead: Point | undefined;
    let leadProgress = -1;
    for (let index = 0; index < walletFlights.length;) {
      const flight = walletFlights[index];
      flight.elapsed += dt;
      const progress = flight.elapsed / flight.duration;
      if (progress >= 1) {
        flight.sprite.destroy();
        walletFlights.splice(index, 1);
        flight.arrive();
        continue;
      }
      const t = progress ** 1.2;
      const u = 1 - t;
      const slot = flight.source === 'slot';
      const lane = motion.matches ? 0 : (flight.index % 5 - 2) * (slot ? 23 : 28);
      const travelX = target.x - flight.from.x;
      const rise = flight.from.y - target.y;
      const firstX = slot ? flight.from.x + travelX * 0.22 + lane : Math.min(flight.from.x - 130, 165) + lane;
      const secondX = slot ? target.x - travelX * 0.2 + lane * 0.42 : target.x - 310 + lane;
      const firstY = slot ? flight.from.y - rise * 0.54 : flight.from.y - 430;
      const secondY = slot ? target.y + rise * 0.13 : target.y + 245;
      const at = {
        x: u ** 3 * flight.from.x + 3 * u ** 2 * t * firstX + 3 * u * t ** 2 * secondX + t ** 3 * target.x,
        y: u ** 3 * flight.from.y + 3 * u ** 2 * t * firstY + 3 * u * t ** 2 * secondY + t ** 3 * target.y,
      };
      const oscillation = Math.abs(Math.cos(t * 3.3 * Math.PI));
      const flip = motion.matches ? 1 : slot ? 0.48 + 0.52 * oscillation : oscillation;
      place(flight.sprite, at.x, at.y, (t * 3.5 - 1) * Math.PI / 4, flip, (slot ? 1.55 : 1.32) - 0.57 * t, 'wallet');
      flight.sprite.tint = flip > 0.83 ? 0xffffff : 0xffe3a7;
      if (!slot && progress > 0.24 && progress < 0.88) trail = at;
      if (flight.highlight && progress > leadProgress) {
        payoutLead = at;
        leadProgress = progress;
      }
      index++;
    }
    return { trail, payoutLead };
  }

  function queueReserveFill(from: number, to: number, origins: readonly Point[]): number {
    const last = reserveFlights[reserveFlights.length - 1];
    const delay = last ? Math.max(0, RESERVE_FEED_INTERVAL - last.elapsed) : 0;
    const duration = last?.duration ?? (motion.matches ? 245 : 475);
    for (let slot = from; slot < to; slot++) {
      const target = view.layout.reserveSlots[slot];
      const offset = slot - from;
      const origin = origins.length ? origins[offset % origins.length] : { x: target.x, y: target.y - 16 * ART_SCALE };
      reserveFlights.push({ slot, origin, elapsed: -delay - offset * RESERVE_FEED_INTERVAL, duration });
    }
    return to - from;
  }

  function reservePosition(flight: ReserveFlight, target: Point, depth: number): Point {
    const { x, y } = flight.origin;
    const travelX = target.x - x;
    const travelY = target.y - y;
    const fan = motion.matches || travelX === 0 ? 0 : (flight.slot % 5 - 2) * 8;
    if (travelY < 0) {
      const slide = depth * depth * (3 - 2 * depth);
      const rise = depth * (2 - depth);
      const arc = motion.matches ? 0 : 34 * 4 * depth * (1 - depth);
      return { x: x + travelX * slide, y: y + travelY * rise - arc };
    }
    // Align with the target before the final part of the drop.
    const slide = Math.min(1, depth / 0.84);
    const blend = slide * slide * (3 - 2 * slide);
    return {
      x: x + travelX * blend + fan * 4 * slide * (1 - slide) ** 2,
      y: y + travelY * depth ** 1.18,
    };
  }

  function animateReserve(dt: number): number[] {
    const landed: number[] = [];
    for (const flight of reserveFlights) {
      flight.elapsed += dt;
      if (flight.elapsed < 0) continue;
      const depth = flight.elapsed / flight.duration;
      if (depth >= 1) {
        flight.sprite?.destroy();
        landed.push(flight.slot);
        continue;
      }
      if (!flight.sprite) {
        flight.sprite = new Sprite({ texture: view.textures.coin, anchor: 0.5, label: 'coin feeding reserve socket' });
        view.reserveFlightLayer.addChild(flight.sprite);
      }
      const sprite = flight.sprite;
      const at = reservePosition(flight, view.layout.reserveSlots[flight.slot], depth);
      sprite.position.set(at.x, at.y);
      const turn = Math.min(1, depth / 0.9);
      const flip = motion.matches ? 1 : 1 - 0.48 * Math.sin(turn * Math.PI) * Math.abs(Math.sin(turn * Math.PI * 2));
      const size = RESERVE_COIN_SIZE * (0.60 + 0.40 * turn ** 1.5);
      sprite.setSize(size, size * flip);
      sprite.tint = turn < 1 ? 0xffffff : 0xe4cfb1;
      sprite.rotation = motion.matches ? 0 : Math.sin(turn * Math.PI * 2) * 0.28;
    }
    // All queued coins share a duration and are staggered in socket order.
    if (landed.length) reserveFlights.splice(0, landed.length);
    return landed;
  }

  function resetBoard(): void {
    for (const sprite of sprites.values()) sprite.destroy();
    sprites.clear();
    for (const { layer, mask } of spillLayers.values()) {
      layer.mask = null;
      layer.destroy();
      mask.destroy();
    }
    spillLayers.clear();
    leaving.clear();
    highlights.length = 0;
    bumperAge = BUMPER_REBOUND_MS;
    vaultAge = VAULT_UNLOCK_MS;
    ventAge = VENT_PUFF_MS;
    fixturesDirty = true;
    edgeCoin = undefined;
    light?.clear();
  }

  function hasPendingPayout(): boolean {
    if (deposits.length > 0) return true;
    for (const { exit } of leaving.values()) if (exit.kind === 'player') return true;
    return false;
  }

  return { draw, projectBoard, queueExit, animateExits, queueTrayDeposits, flyToWallet, animateWallet,
    queueReserveFill, animateReserve, pendingReserve: () => reserveFlights.length,
    resetBoard, hasPendingPayout, tipAtEdge, kick, animateFixture, update,
    setPreviewFixture(feature?: BoardFeature) {
      previewFixture = feature;
      fixturesDirty = true;
    },
    destroy() {
    resetBoard();
    feedLines.destroy();
    for (const item of deposits) item.sprite?.destroy();
    deposits.length = 0;
    for (const flight of walletFlights) flight.sprite.destroy();
    walletFlights.length = 0;
    for (const flight of reserveFlights) flight.sprite?.destroy();
    reserveFlights.length = 0;
    rails?.destroy();
    vaultLatch?.destroy();
    light?.destroy();
  } };
}
