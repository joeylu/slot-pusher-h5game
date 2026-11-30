import type { Graphics } from 'pixi.js';
import type { BattleEvent } from '../game/physics/pusher';

export type FixtureImpactSize = { width: number; height: number; angle: number; requiredHits?: number };
type Impact = {
  kind: BattleEvent['kind']; age: number; life: number; power: number; releasing: boolean;
  direction: -1 | 1; gateHits?: number; fixture?: FixtureImpactSize; still: boolean;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function accentRing(g: Graphics, width: number, height: number, color: number, opacity: number, stroke: number) {
  g.chamferRect(-width, -height, width * 2, height * 2, Math.min(22, height - 2))
    .stroke({ color, alpha: opacity, width: stroke });
}

function paintBumper(g: Graphics, progress: number, light: number, power: number) {
  const reach = power * (64 + 88 * progress);
  for (const side of [-1, 0, 1]) {
    const tip = side * reach * 0.84;
    g.poly([side * 21 - 7, 13, tip - 11, reach * 0.66, tip + 13, reach * 0.69, side * 21 + 8, 18])
      .fill({ color: 0xde8840, alpha: light * 0.92 });
    g.poly([side * 21 - 4, 13, tip - 6, reach * 0.60, tip + 7, reach * 0.64, side * 21 + 4, 16])
      .fill({ color: 0xffedaa, alpha: light });
  }
  g.chamferRect(-44, -23, 88, 42, 10).stroke({ color: 0xffcc72, width: 6, alpha: light * 0.86 });
}

function paintMagnet(g: Graphics, progress: number, light: number, releasing: boolean, power: number) {
  const core = releasing ? 0xffecc0 : 0xd5fae1;
  const color = releasing ? 0xffa845 : 0x65d6aa;
  if (releasing) {
    const reach = power * (47 + 131 * progress);
    accentRing(g, reach, 19 + 56 * progress, color, light * 0.93, 12);
    accentRing(g, reach * 0.71, 14 + 39 * progress, core, light, 5);
  } else {
    for (const side of [-1, 1]) {
      for (let lane = 0; lane < 3; lane++) {
        const head = clamp(progress * 1.4 - lane * 0.18);
        const distance = 33 + (1 - head) * (138 + lane * 22);
        const y = -68 + lane * 65;
        g.moveTo(side * distance, y)
          .lineTo(side * (distance * 0.71 + 20), y * 0.59 - 12)
          .lineTo(side * distance * 0.61, y * 0.37 - 1)
          .lineTo(side * distance * 0.48, y * 0.23)
          .stroke({ color, width: 14, alpha: light * 0.79 });
        g.moveTo(side * distance, y).lineTo(side * (distance * 0.71 + 20), y * 0.59 - 12)
          .stroke({ color: core, width: 6, alpha: light });
      }
    }
  }
  g.chamferRect(-36, -13, 72, 25, 7).fill({ color, alpha: light * 0.82 })
    .rect(-22, -4, 44, 8).fill({ color: core, alpha: light });
}

function paintVent(g: Graphics, age: number, progress: number, light: number, side: -1 | 1, power: number) {
  g.chamferRect(-61, -25, 122, 50, 9).fill({ color: 0xbd4d40, alpha: light * 0.82 })
    .rect(-36, -7, 72, 13).fill({ color: 0xf09d72, alpha: light });
  if (age < 75) return;
  const reach = power * (97 + 201 * clamp((progress - 0.14) * 1.95));
  g.poly([side * 35, -20, side * (reach - 55), -61, side * reach, -36, side * (reach - 20), -4,
    side * (reach - 22), 25, side * (reach - 58), 55, side * 35, 22])
    .fill({ color: 0xc85447, alpha: light * 0.74 });
  g.poly([side * 47, -12, side * (reach - 38), -30, side * (reach - 3), -6, side * (reach - 38), 20, side * 47, 11])
    .fill({ color: 0xffa574, alpha: light * 0.91 });
  g.rect(side < 0 ? -reach * 0.70 : 51, -4, Math.max(4, reach * 0.70 - 51), 8)
    .fill({ color: 0xffe0a1, alpha: light });
}

function paintGate(g: Graphics, age: number, light: number, breaking: boolean, hits: number, fixture?: FixtureImpactSize) {
  const width = fixture?.width ?? 158;
  const height = Math.max(13, fixture?.height ?? 19);
  if (!breaking) {
    g.chamferRect(-width / 2 - 5, -height / 2 - 8, width + 10, height + 16, 7)
      .stroke({ color: 0xffb75d, width: 8, alpha: light });
    const sections = fixture?.requiredHits ?? 2;
    const stride = width / sections;
    for (let i = 0; i < sections; i++) {
      g.chamferRect(-width / 2 + i * stride + 5, -height / 2, stride - 10, height, 4)
        .fill({ color: i < hits ? 0xffdc8b : 0x72451f, alpha: light });
    }
    return;
  }
  const splitAge = Math.max(0, age - 128);
  const separation = Math.min(112, splitAge * 0.56);
  for (const side of [-1, 1]) {
    const x = side < 0 ? -width / 2 - separation : separation;
    const y = height * 0.22 + (side < 0 ? -1 : 1) * splitAge * 0.045;
    g.chamferRect(x, -height / 2 + y, width * 0.48, height + 7, 4).fill({ color: 0x9c572d, alpha: light })
      .rect(x + 7, -height / 2 + y + 3, width * 0.48 - 14, 5).fill({ color: 0xffc280, alpha: light });
  }
  if (age < 210) {
    const crack = Math.min(1, (210 - age) / 75);
    g.moveTo(-13, -45).lineTo(11, -25).lineTo(-6, -4).lineTo(15, 13).lineTo(6, 43)
      .stroke({ color: 0xfc9e55, width: 15, alpha: light * crack })
      .moveTo(-13, -45).lineTo(11, -25).lineTo(-6, -4).lineTo(15, 13).lineTo(6, 43)
      .stroke({ color: 0xfff1c1, width: 6, alpha: light * crack });
  }
}

function paintVault(g: Graphics, age: number, progress: number, light: number, width: number) {
  for (const [index, x] of [-43, 0, 43].entries()) {
    if (age < index * 32) continue;
    g.chamferRect(x - 13, -44, 26, 25, 5).fill({ color: 0xfbb552, alpha: light })
      .rect(x - 7, -39, 14, 7).fill({ color: 0xfff1b8, alpha: light });
  }
  if (age < 74) return;
  const reach = 50 + 156 * progress;
  g.poly([-width * 0.42, 0, -width * 0.62, -reach, width * 0.62, -reach, width * 0.42, 0])
    .fill({ color: 0xeaa13f, alpha: light * 0.53 })
    .poly([-width * 0.22, 0, -width * 0.33, -reach * 0.85, width * 0.33, -reach * 0.85, width * 0.22, 0])
    .fill({ color: 0xffe996, alpha: light * 0.83 })
    .chamferRect(-width / 2, -12, width, 26, 6).fill({ color: 0xfff0b4, alpha: light });
  accentRing(g, 58 + 117 * progress, 17 + 28 * progress, 0xffc85f, light, 7);
}

export function drawFixtureImpact(g: Graphics, impact: Impact) {
  const { kind, age, life, power, releasing, direction, gateHits, fixture, still } = impact;
  const t = clamp(age / life);
  const progress = still ? 0.46 : 1 - (1 - t) ** 2;
  const light = clamp((1 - t) * 1.45) * (still ? 0.76 : 1);
  g.clear();
  if (kind === 'magnet') paintMagnet(g, progress, light, releasing, power);
  else if (kind === 'vent') paintVent(g, still ? 100 : age, progress, light, direction, power);
  else if (kind === 'vault') paintVault(g, still ? 115 : age, progress, light, fixture?.width ?? 205);
  else if (kind === 'break' || gateHits !== undefined) paintGate(g, still ? 65 : age, light, kind === 'break', gateHits ?? 0, fixture);
  else if (kind === 'bounce') paintBumper(g, progress, light, power);
  else accentRing(g, 84 + 93 * progress, 28 + 29 * progress, 0xffd17b, light, 9);
}
