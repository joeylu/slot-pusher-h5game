import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { OutlineFilter } from 'pixi-filters/outline';
import {
  createPixiParticleEffect, type CreatePixiParticleEffectOptions,
} from '../../vendor/geminant-particles/index.js';
import { pixelTexture } from '../../assets/pixel/cabinetArt';

type Point = Readonly<{ x: number; y: number }>;
type Spotlight = Readonly<{ from: Point; to: Point }>;
type Pose = Readonly<{ headY: number; hat: Point; freePaw: Point; paddlePaw: Point; paddle: Point }>;
type EffectOptions = Omit<CreatePixiParticleEffectOptions, 'texture'>;

const GOLD = 0xffd459;
const CREAM = 0xfff5dc;
const CORAL = 0xffa077;
const LIGHT = 0xfffdf4;
const SCATTER_DENSITY = 2;
const HAT_LANDING_MS = 735;
const UP = -Math.PI / 2;
const unit = (n: number) => Math.max(0, Math.min(1, n));
const crossed = (before: number, now: number, beat: number) => before < beat && now >= beat;

function drawKeyLight(light: Graphics, socket: Point, paddle: Point, age: number) {
  const route = [socket, { x: 43, y: socket.y + 13 }, { x: 43, y: -55 }, paddle];
  const head = unit(age / 190) * 3;
  const tail = unit((age - 68) / 190) * 3;
  if (head <= tail) return;
  light.visible = true;
  light.clear();
  for (let i = 0; i < route.length - 1; i++) {
    const start = unit(tail - i);
    const end = unit(head - i);
    if (end <= start) continue;
    const a = route[i];
    const b = route[i + 1];
    const pointAt = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const from = pointAt(start);
    const to = pointAt(end);
    light.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color: GOLD, width: 6, alpha: 0.66 });
    light.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color: LIGHT, width: 2 });
  }
}

export function createBakeryCounterBearEffects(costume: Container) {
  const back = new Container({ label: 'bear effects behind character', eventMode: 'none' });
  const front = new Container({ label: 'bear face and sweat effects', eventMode: 'none' });
  const star = pixelTexture('bakery bear four point spark', 9, 9, (p) => p.pattern([
    '....g....', '....g....', '...ghg...', '..ghhhg..', 'gghhwhhgg', '..ghhhg..', '...ghg...', '....g....', '....g....',
  ], { g: '#ffd05b', h: '#ffedb5', w: '#fffdf4' }, 0, 0));
  const powder = pixelTexture('bakery bear flour puff', 9, 7, (p) => p.pattern([
    '...mmm...', '..mhhhm..', '.mhhhhhmm', 'mhhhhhhhm', 'mhhhmhhmm', '.mmmmmmm.', '...mmm...',
  ], { m: '#efd8b4', h: '#fffaf0' }, 0, 0));
  const papers = [
    { name: 'gold', main: '#ffd35e', fold: '#fff7cb', shadow: '#f5ab43' },
    { name: 'coral', main: '#ff976e', fold: '#ffe8c6', shadow: '#ed6e52' },
    { name: 'cream', main: '#fff2cd', fold: '#fffdf4', shadow: '#f7cb92' },
  ].map(({ name, main, fold, shadow }) => pixelTexture(`bakery bear folded paper ${name}`, 4, 9, (p) => p.pattern([
    '.ff.', 'fmm.', '.mm.', '.ms.', '..sf', '..ff', '.fm.', 'fmm.', '.ms.',
  ], { m: main, f: fold, s: shadow }, 0, 0)));
  const tear = pixelTexture('bakery bear sweat drop', 10, 16, (p) => {
    p.poly('#38262a', [[5, 0], [7, 3], [8, 7], [10, 10], [9, 14], [7, 16], [2, 15], [0, 12], [1, 8]]);
    p.poly('#b0f4e7', [[5, 3], [7, 8], [8, 10], [7, 14], [3, 14], [1, 11]]);
    p.rect('#ffffff', 4, 6, 2, 5);
  });

  const fan = new Graphics({ label: 'bear celebration rays', eventMode: 'none' });
  for (let i = 0; i < 10; i++) {
    const angle = (187 + i * 18) * Math.PI / 180;
    const reach = i % 2 ? 56 : 43;
    fan.poly([Math.cos(angle - 0.07) * 26, Math.sin(angle - 0.07) * 22,
      Math.cos(angle - 0.075) * reach, Math.sin(angle - 0.075) * reach,
      Math.cos(angle + 0.075) * reach, Math.sin(angle + 0.075) * reach,
      Math.cos(angle + 0.07) * 26, Math.sin(angle + 0.07) * 22]).fill(i % 2 ? GOLD : CREAM);
  }
  const keyLight = new Graphics({ label: 'bear key signal along cabinet rail', eventMode: 'none' });
  const eyes = new Graphics({ label: 'reel reflections in bear eyes', eventMode: 'none' });
  for (const x of [-10, 5]) eyes.rect(x, 19, 4, 2).fill(GOLD).rect(x, 19, 2, 1).fill(LIGHT);
  const stopLines = [-1, 1].map(side => new Graphics({ eventMode: 'none' })
    .poly([side * 20, -16, side * 38, -27, side * 36, -20, side * 25, -15]).fill(CREAM)
    .poly([side * 24, -8, side * 44, -11, side * 39, -6, side * 25, -5]).fill(GOLD)
    .poly([side * 23, 1, side * 38, 5, side * 35, 8, side * 24, 3]).fill(CORAL));
  const keyStars = [0, 1].map(() => new Sprite({ texture: star, anchor: 0.5, roundPixels: true }));
  const hatFlash = new Graphics({ label: 'jackpot hat landing flash', eventMode: 'none' });
  for (let i = 0; i < 7; i++) {
    const angle = -Math.PI + i * Math.PI / 6;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const reach = i % 2 ? 42 : 34;
    hatFlash.poly([x * 20, y * 20, x * 25 - y * 3, y * 25 + x * 3, x * reach, y * reach,
      x * 25 + y * 3, y * 25 - x * 3]).fill(i % 2 ? LIGHT : GOLD);
  }
  const outline = new OutlineFilter({ thickness: 5, color: LIGHT, quality: 0.2 });
  const silhouetteFilters = [outline];
  const singleFrameArt = [fan, hatFlash, keyLight, eyes, ...stopLines, ...keyStars];
  back.addChild(fan, hatFlash, keyLight, ...stopLines);
  front.addChild(eyes);

  const systems: ReturnType<typeof createPixiParticleEffect>['system'][] = [];
  function emitter(texture: Texture, capacity: number, options: EffectOptions, layer = back, density = SCATTER_DENSITY) {
    const limit = capacity * density;
    const { system, container, trailContainer } = createPixiParticleEffect({
      ...options, texture, main: { ...options.main, maxParticles: limit, maxBirthsPerUpdate: limit },
    });
    if (trailContainer) layer.addChild(trailContainer);
    layer.addChild(container);
    container.eventMode = 'none';
    system.play();
    systems.push(system);
    return (at: Point, count: number) => {
      const births = Math.min(count * density, limit - system.particleCount);
      if (births <= 0) return;
      system.setOrigin(at.x, at.y);
      system.emit(births);
    };
  }
  const stars = emitter(star, 146, {
    main: { randomSeed: 71, startLifetime: 0.76, startSpeed: { min: 37, max: 115 },
      startScale: { min: 0.4, max: 1.48 } },
    shape: { shapeType: 'circle', radius: 5, directionRadians: UP, spreadRadians: Math.PI * 1.6 },
    forceOverLifetime: { y: 137 }, colorOverLifetime: { endAlphaFactor: 0 }, sizeOverLifetime: { endScaleFactor: 0.4 },
  });
  const flour = emitter(powder, 86, {
    main: { randomSeed: 97, startLifetime: 0.76, startSpeed: { min: 23, max: 74 },
      startScale: { min: 0.32, max: 1.15 }, startAlpha: 0.94 },
    shape: { shapeType: 'circle', radius: 6, directionRadians: UP, spreadRadians: Math.PI * 1.4 },
    forceOverLifetime: { y: 30 }, colorOverLifetime: { endAlphaFactor: 0 }, sizeOverLifetime: { endScaleFactor: 1.55 },
  });
  const flecks = papers.map((paper, index) => emitter(paper, 44, {
    main: { randomSeed: 34 + index, startLifetime: 0.68 + index * 0.13, startSpeed: { min: 47, max: 120 },
      startRotationRadians: { min: -Math.PI, max: Math.PI }, startScale: { min: 0.52, max: 1.23 } },
    shape: { shapeType: 'circle', radius: 6, directionRadians: UP, spreadRadians: Math.PI * 1.65 },
    forceOverLifetime: { y: 161 }, rotationOverLifetime: { angularSpeedRadians: index === 1 ? -4 : 3 },
    colorOverLifetime: { endAlphaFactor: 0 },
  }));
  const trail = (directionRadians: number, speed: number, lifetime: number) => emitter(star, 18, {
    main: { randomSeed: 129, startLifetime: lifetime, startSpeed: { min: speed * 0.75, max: speed },
      startScale: { min: 0.43, max: 0.91 } },
    shape: { shapeType: 'circle', radius: 3, directionRadians, spreadRadians: 0.48 },
    forceOverLifetime: { y: speed * 2.8 }, colorOverLifetime: { endAlphaFactor: 0 },
    trails: { width: 3.4, lifetime: 0.36, maxPointsPerTrail: 12, maxTrails: 36 * SCATTER_DENSITY, minVertexDistance: 1.5 },
    trailRenderer: { texture: Texture.WHITE, tint: 0xffeaa2, alpha: 0.87 },
  });
  const traySpark = trail(UP + 0.78, 147, 0.47);
  const paddleSpark = trail(UP - 0.8, 187, 0.44);
  const dust = emitter(powder, 36, {
    main: { randomSeed: 181, startLifetime: 0.64, startSpeed: { min: 5, max: 20 },
      startScale: { min: 0.17, max: 0.46 }, startAlpha: 0.88 },
    shape: { shapeType: 'circle', radius: 3.5, directionRadians: 0, spreadRadians: Math.PI },
    colorOverLifetime: { endAlphaFactor: 0 },
  });
  const sweat = emitter(tear, 2, {
    main: { startLifetime: 0.65, startSpeed: 78, startScale: 1.43, startRotationRadians: 0.38 },
    shape: { shapeType: 'point', directionRadians: -0.77 }, forceOverLifetime: { y: 290 },
    rotationOverLifetime: { angularSpeedRadians: 1.8 }, colorOverLifetime: { endAlphaFactor: 0.15 },
  }, front, 1);
  back.addChild(...keyStars);

  let particlesEnabled = false;
  let eyePhase = 0;
  function beginFrame(ms: number, visible: boolean, still: boolean) {
    if (!eyes.visible) eyePhase = 0;
    for (const item of singleFrameArt) item.visible = false;
    if (visible && !still) {
      particlesEnabled = true;
      if (ms > 0) for (const system of systems) if (system.hasPendingWork) system.update(ms / 1000);
    } else if (particlesEnabled) {
      particlesEnabled = false;
      for (const system of systems) { system.reset(); system.play(); }
    }
  }

  function reelLook(headY: number, ms: number, tension: number) {
    eyes.visible = true;
    eyes.y = headY;
    eyePhase += ms * (0.021 + tension * 0.048);
    eyes.alpha = (0.36 + 0.64 * (0.5 + 0.5 * Math.cos(eyePhase)) ** 2) * (0.72 + tension * 0.28);
  }

  function reelStop(age: number, before: number, headY: number) {
    if (age >= 0 && age < 248) {
      for (const lines of stopLines) {
        lines.visible = true;
        lines.y = headY + 30;
        lines.alpha = (1 - age / 248) ** 1.4;
        lines.scale.set(0.68 + age / 380);
      }
    }
    if (crossed(before, age, 0)) for (const x of [-27, 27]) stars({ x, y: headY + 20 }, 7);
  }

  function idle(blink: boolean, adjust: boolean, pose: Pose) {
    if (blink) stars({ x: -25, y: pose.headY + 18 }, 1);
    if (adjust) for (const x of [-12, 10]) flour({ x: pose.hat.x + x, y: pose.hat.y + 8 }, 5);
  }

  function react(kind: 'coin' | 'pair' | 'win' | 'jackpot', age: number, before: number, pose: Pose, origin?: Point) {
    if (kind === 'coin') {
      if (origin && crossed(before, age, 0)) traySpark(origin, 8);
      return;
    }
    if (kind === 'pair') {
      if (origin && age < 258) drawKeyLight(keyLight, origin, pose.paddle, age);
      const glint = (age - 190) / 410;
      if (glint >= 0 && glint < 1) keyStars.forEach((spark, index) => {
        spark.visible = true;
        spark.position.set(pose.paddle.x + (index ? 7 : -7), pose.paddle.y - 7);
        spark.rotation = (index ? -1 : 1) * (0.47 + glint * 0.48);
        spark.scale.set((index ? 1 : 1.55) * (0.5 + Math.sin(glint * Math.PI) * 0.9));
        spark.alpha = 1 - glint ** 2;
      });
      if (crossed(before, age, 190)) stars(pose.paddle, 24);
      return;
    }
    const jackpot = kind === 'jackpot';
    const fade = unit((age - 170) / 100);
    fan.visible = fade > 0;
    fan.y = pose.headY + 26;
    fan.alpha = fade * (1 - unit((age - 340) / (jackpot ? 1440 : 1010))) * (jackpot ? 0.94 : 0.79);
    fan.scale.set((jackpot ? 1.29 : 1) * (0.66 + 0.34 * fade + unit((age - 270) / 1200) * 0.14));
    if (crossed(before, age, 230)) {
      paddleSpark(pose.paddle, jackpot ? 13 : 9);
      for (const spray of flecks) spray(pose.paddle, jackpot ? 10 : 6);
      if (jackpot) for (const paw of [pose.paddlePaw, pose.freePaw]) {
        stars(paw, 23);
        for (const spray of flecks) spray(paw, 10);
      }
    }
    if (jackpot && age >= HAT_LANDING_MS && age < HAT_LANDING_MS + 285) {
      const progress = (age - HAT_LANDING_MS) / 285;
      hatFlash.visible = true;
      hatFlash.position.set(pose.hat.x, pose.hat.y + 1);
      hatFlash.alpha = (1 - progress) ** 1.4;
      hatFlash.scale.set(0.79 + progress * 0.66);
    }
    if (jackpot && crossed(before, age, HAT_LANDING_MS)) {
      for (const x of [-18, 18]) stars({ x: pose.hat.x + x, y: pose.hat.y + 2 }, 27);
      flour({ x: pose.hat.x, y: pose.hat.y + 5 }, 12);
    }
  }

  function caught(progress: number, before: number, still: boolean, pose: Pose, spotlight?: Spotlight) {
    const hit = still ? 0.44 : unit(1 - Math.abs(progress - 0.44) / 0.09);
    outline.alpha = hit;
    costume.filters = hit > 0 ? silhouetteFilters : null;
    if (still) return;
    if (spotlight) for (const beat of [0.31, 0.36, 0.41, 0.46, 0.51]) {
      if (!crossed(before, progress, beat)) continue;
      const { from, to } = spotlight;
      const at = 0.25 + (beat - 0.31) * 2.7;
      dust({ x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at }, 5);
    }
    if (crossed(before, progress, 0.60)) {
      flour({ x: pose.paddlePaw.x - 4, y: pose.paddlePaw.y }, 25);
      flour({ x: pose.freePaw.x + 4, y: pose.freePaw.y }, 25);
    }
    if (crossed(before, progress, 0.65)) sweat({ x: 24, y: pose.headY + 16 }, 1);
  }

  function destroy() {
    costume.filters = null;
    for (const system of systems) system.destroy();
    outline.destroy();
    for (const texture of [star, powder, ...papers, tear]) texture.destroy(true);
  }

  function clearOutline() {
    if (costume.filters) costume.filters = null;
  }

  return { back, front, beginFrame, reelLook, reelStop, idle, react, caught, clearOutline, destroy };
}
