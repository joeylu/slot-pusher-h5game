import { Graphics } from 'pixi.js';

type Point = Readonly<{ x: number; y: number }>;
export type TrayCoinArc = { from: Point; to: Point; height: number };
export type TrayCoinImpact = { at: Point; rebound?: { arc: TrayCoinArc; duration: number; age: number } };
export type TrayPrizeImpact = 'prize' | 'tower' | 'premiumTower';
type Accent = TrayCoinImpact & { startedAt: number; fanDelay: number; fan: boolean; large: boolean };
type TrayWave = { at: Point; startedAt: number; kind: 'coins' | TrayPrizeImpact };

export const TRAY_PRIZE_RECEIPT_DELAY = { prize: 185, tower: 325, premiumTower: 365 } as const;

export function trayReboundPoint({ from, to, height }: TrayCoinArc, progress: number): Point {
  return {
    x: from.x + (to.x - from.x) * progress,
    y: to.y - 4 * height * progress * (1 - progress),
  };
}

const fanDirections = [-1, -0.56, 0, 0.56, 1];
const fanColors = [0xc77a37, 0xffd367, 0xffe092, 0xffc157, 0xd28c43];
const fanLife = 420;
const tray = { left: 127, right: 953, top: 1395, bottom: 1504, center: 540 } as const;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const waveLife = { coins: 450, prize: 335, tower: 620, premiumTower: 720 } as const;

function drawFan(graphic: Graphics, at: Point, age: number, large: boolean, still: boolean) {
  const size = large ? 1.37 : 1;
  const spring = still ? 0.96 : 0.72 + 0.42 * (1 - (1 - clamp(age / 94)) ** 3);
  const alpha = clamp((fanLife - age) / 185);
  fanDirections.forEach((angle, index) => {
    const dx = Math.sin(angle), dy = -Math.cos(angle);
    const reach = (index % 2 ? 89 : 78) * size * spring;
    const inner = (index % 2 ? 35 : 27) * size;
    const base = (index % 2 ? 6 : 4) * size;
    const width = (index % 2 ? 16 : 11) * size;
    const { x, y } = at;
    graphic.poly([
      Math.round(x + dx * inner + dy * base), Math.round(y + dy * inner - dx * base),
      Math.round(x + dx * reach + dy * width), Math.round(y + dy * reach - dx * width),
      Math.round(x + dx * reach - dy * width), Math.round(y + dy * reach + dx * width),
      Math.round(x + dx * inner - dy * base), Math.round(y + dy * inner + dx * base),
    ]).fill({ color: fanColors[index]!, alpha });
  });
  const scatter = still ? 0 : Math.round(22 * clamp(age / 170));
  graphic.rect(Math.round(at.x - 72 - scatter), Math.round(at.y - 41), 15, 15)
    .rect(Math.round(at.x + 51 + scatter), Math.round(at.y - 68), 12, 12)
    .rect(Math.round(at.x + 70 + scatter), Math.round(at.y - 25), 10, 10)
    .fill({ color: 0xffecc1, alpha });
}

function drawWallLight(back: Graphics, x: number, width: number, color: number, alpha: number) {
  const left = Math.max(tray.left, x - width / 2);
  const right = Math.min(tray.right, x + width / 2);
  back.poly([left, tray.top + 3, right, tray.top + 3, right - 24, tray.bottom, left + 24, tray.bottom])
    .fill({ color, alpha });
  back.rect(left + 12, tray.top + 7, right - left - 24, 9).fill({ color: 0xffd98d, alpha: alpha * 1.06 });
  back.rect(left + 26, tray.bottom - 15, right - left - 52, 6).fill({ color: 0xf49e50, alpha });
}

function drawWave(back: Graphics, front: Graphics, wave: TrayWave, age: number, still: boolean) {
  if (wave.kind === 'coins') {
    const progress = still ? 0.69 : 1 - (1 - clamp(age / 265)) ** 2;
    drawWallLight(back, wave.at.x + (tray.center - wave.at.x) * progress, 180 + progress * 646,
      0xc98238, clamp((450 - age) / 240) * 0.61);
    return;
  }
  if (wave.kind === 'prize') {
    drawWallLight(back, wave.at.x, 264, 0xd28a43, clamp((335 - age) / 230) * 0.67);
    drawFan(front, wave.at, age, true, still);
    return;
  }
  const premium = wave.kind === 'premiumTower';
  const light = clamp((waveLife[wave.kind] - age) / 295);
  const flash = 1 - clamp(age / (premium ? 185 : 147));
  drawWallLight(back, tray.center, tray.right - tray.left, premium ? 0xffc75b : 0xe49c44,
    (still ? 0.38 : 0.26 * light + 0.57 * flash) * (premium ? 1 : 0.87));
  if (age >= 50 || still) {
    const center = { x: wave.at.x, y: tray.bottom - 3 };
    const fanAge = still ? 60 : age - 50;
    if (fanAge < fanLife) {
      drawFan(front, center, fanAge, true, still);
      if (premium) {
        for (const offset of [-228, 228]) {
          drawFan(front, { x: tray.center + offset, y: tray.bottom - 3 }, fanAge, true, still);
        }
      }
    }
  }
  if (age >= 225 || still) {
    const ringAge = still ? 90 : age - 225;
    const alpha = clamp(1 - ringAge / (premium ? 370 : 298));
    const progress = 1 - (1 - clamp(ringAge / 320)) ** 2;
    const radius = 100 + progress * (premium ? 405 : 315);
    const y = tray.bottom - 9;
    front.chamferRect(wave.at.x - radius, y - 17 - 30 * progress, radius * 2, 42 + 34 * progress, 18)
      .stroke({ color: 0xdb883a, width: 14, alpha })
      .chamferRect(wave.at.x - radius + 7, y - 13 - 30 * progress, radius * 2 - 14, 37 + 34 * progress, 15)
      .stroke({ color: 0xffe69a, width: 5, alpha });
  }
}

function drawRebound(graphic: Graphics, rebound: NonNullable<TrayCoinImpact['rebound']>, age: number) {
  const elapsed = age + rebound.age;
  const reach = Math.min(1, elapsed / rebound.duration);
  const fade = Math.min(1, 1 - (elapsed - rebound.duration) / 240);
  if (fade <= 0) return;
  for (let index = 0; index < 6; index++) {
    const start = index / 6;
    const end = Math.min(reach, start + 0.097);
    if (end <= start) break;
    const from = trayReboundPoint(rebound.arc, start), to = trayReboundPoint(rebound.arc, end);
    graphic.moveTo(Math.round(from.x), Math.round(from.y))
      .lineTo(Math.round(to.x), Math.round(to.y)).stroke({ width: 8, color: 0xffefd3, alpha: fade * 0.86 });
  }
}

export function createTrayCoinCartoon() {
  const back = new Graphics({ label: 'payout tray backplate illumination', eventMode: 'none', visible: false });
  const view = new Graphics({ label: 'payout tray rebound paths', eventMode: 'none', visible: false });
  const front = new Graphics({ label: 'payout tray foreground impact', eventMode: 'none', visible: false });
  const layers = [back, view, front];
  const accents: Accent[] = [];
  const waves: TrayWave[] = [];
  const bandCueTimes = [-Infinity, -Infinity, -Infinity, -Infinity];
  let lastHitAt = -Infinity;
  let chain = 0;
  let multiCueAt = -Infinity;

  function addWave(wave: TrayWave) {
    if (waves.length >= 4) waves.shift();
    waves.push(wave);
  }

  function show(hits: readonly TrayCoinImpact[], clock: number) {
    if (!hits.length) return;
    const ordered = [...hits].sort((a, b) => a.at.x - b.at.x);
    chain = (clock - lastHitAt < 145 ? chain : 0) + hits.length;
    const large = chain > 1;
    lastHitAt = clock;
    if (large && clock - multiCueAt > 335) {
      multiCueAt = clock;
      addWave({ at: ordered[Math.floor(ordered.length / 2)]!.at, startedAt: clock, kind: 'coins' });
    }
    for (const [index, hit] of ordered.entries()) {
      const band = Math.max(0, Math.min(3, Math.floor((hit.at.x - 150) / 195)));
      const fan = clock - bandCueTimes[band]! >= 128;
      if (fan) bandCueTimes[band] = clock;
      if (!fan && !hit.rebound) continue;
      if (accents.length >= 16) accents.shift();
      accents.push({ ...hit, startedAt: clock, fanDelay: Math.min(85, index * 31), fan, large });
    }
  }

  function showPrize(at: Point, kind: TrayPrizeImpact, clock: number) {
    addWave({ at: { x: at.x, y: Math.max(at.y, tray.bottom - 12) }, startedAt: clock, kind });
  }

  function update(clock: number, active: boolean, still: boolean) {
    if (!active) {
      for (const layer of layers) {
        layer.clear();
        layer.visible = false;
      }
      return;
    }
    if (!accents.length && !waves.length && !front.visible) return;
    for (const layer of layers) layer.clear();
    for (let index = 0; index < waves.length;) {
      const wave = waves[index]!;
      const age = clock - wave.startedAt;
      if (age >= waveLife[wave.kind]) waves.splice(index, 1);
      else {
        drawWave(back, front, wave, age, still);
        index++;
      }
    }
    for (let index = accents.length - 1; index >= 0; index--) {
      const accent = accents[index]!;
      const age = clock - accent.startedAt;
      const fanAge = age - (still ? 0 : accent.fanDelay);
      const showFan = accent.fan && fanAge < fanLife;
      const rebound = !still && accent.rebound;
      const showRebound = rebound && age + rebound.age < rebound.duration + 240;
      if (!showFan && !showRebound) {
        accents.splice(index, 1);
        continue;
      }
      if (showRebound) drawRebound(view, rebound, age);
      if (showFan && fanAge >= 0) {
        const at = { x: accent.at.x, y: Math.max(accent.at.y, tray.bottom - 19) };
        drawWallLight(back, at.x, accent.large ? 254 : 173, 0xbc7037, (1 - fanAge / fanLife) * 0.49);
        drawFan(front, at, fanAge, accent.large, still);
      }
    }
    view.visible = accents.length > 0;
    back.visible = front.visible = view.visible || waves.length > 0;
  }

  return { back, view, front, show, showPrize, update };
}
