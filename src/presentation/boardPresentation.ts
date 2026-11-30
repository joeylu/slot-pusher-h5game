import { Container, Graphics, Rectangle, type PointData } from 'pixi.js';
import { GlowFilter } from 'pixi-filters/glow';
import { ShockwaveFilter } from 'pixi-filters/shockwave';

export type BoardImpact = 'insert' | 'stop' | 'impact' | 'hazard' | 'jackpot' | 'award';

type BoardBounds = { x: number; y: number; width: number; height: number };

const impacts = {
  insert: { priority: 0, duration: 260, zoom: 0.046, shake: 3.4, color: 0xffcb80, wave: 0 },
  stop: { priority: 0, duration: 180, zoom: 0.028, shake: 4.4, color: 0xd9a56d, wave: 0 },
  impact: { priority: 1, duration: 320, zoom: 0.060, shake: 5.5, color: 0xffcb80, wave: 9 },
  hazard: { priority: 2, duration: 246, zoom: 0.036, shake: 8.5, color: 0xe99a62, wave: 0 },
  jackpot: { priority: 3, duration: 650, zoom: 0.162, shake: 9, color: 0xffc56d, wave: 20 },
  award: { priority: 4, duration: 510, zoom: 0.108, shake: 0, color: 0xffdb88, wave: 0 },
} as const;

interface Impulse {
  kind: BoardImpact;
  x: number;
  y: number;
  strength: number;
  elapsed: number;
  wave: boolean;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function createBoardPresentation(
  parent: Container,
  { x, y, width, height }: BoardBounds,
  layers: { pusher: Container; coins: Container },
) {
  const parkedLayers = [layers.pusher, layers.coins].map((layer) => {
    const mask = layer.mask;
    return { layer, mask, index: parent.getChildIndex(layer), maskVisible: mask instanceof Container && mask.visible };
  });
  const holder = new Container({ label: 'fixed board window', eventMode: 'none' });
  const crop = new Container();
  const clip = new Graphics().rect(x, y, width, height).fill(0xffffff);
  holder.addChild(crop, clip);
  crop.mask = clip;
  parent.addChildAt(holder, Math.min(...parkedLayers.map(({ index }) => index)));

  const playfield = new Container({ label: 'board post-processing' });
  const filterArea = new Rectangle(x, y, width, height);
  playfield.filterArea = filterArea;
  const camera = new Container({ label: 'board camera', x, y });
  const world = new Container({ label: 'board world', x: -x, y: -y });
  const effectsLayer = new Container({ label: 'board-space effects' });
  for (const { layer, mask } of parkedLayers) {
    layer.mask = null;
    if (mask instanceof Container) mask.visible = false;
    world.addChild(layer);
  }
  world.addChild(effectsLayer);
  camera.addChild(world);
  playfield.addChild(camera);

  const accent = new Graphics({ label: 'local board impact light' });
  const awardShade = new Graphics({ label: 'board award focus shade', eventMode: 'none' });
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const glow = new GlowFilter({ distance: 10, outerStrength: 2.2, color: 0xffc56d, quality: 0.15 });
  const ripple = new ShockwaveFilter({ radius: 220, speed: 720, wavelength: 76, brightness: 1.13 });
  const glowFilters = [glow];
  const rippleFilters = [ripple];
  accent.visible = false;
  awardShade.visible = false;
  crop.addChild(playfield, awardShade, accent);

  let open = false;
  let reveal = 0;
  let active: Impulse | null = null;
  let destroyed = false;

  function clearImpulse(): void {
    active = null;
    paintReveal();
    playfield.filters = null;
    accent.filters = null;
    accent.visible = false;
    awardShade.visible = false;
  }

  function paintReveal(): void {
    const lift = motion.matches || reveal <= 0 || reveal >= 1 ? 0 : Math.sin(reveal * Math.PI);
    const zoom = 1 + lift * 0.071;
    camera.scale.set(zoom);
    camera.position.set(x - width * (zoom - 1) * 0.5, y - height * (zoom - 1) * 0.76);
  }

  function impact(kind: BoardImpact, point: PointData, strength = 1): void {
    if (!open || destroyed) return;
    const profile = impacts[kind];
    if (active && impacts[active.kind].priority > profile.priority) return;
    if (active?.kind === kind && active.elapsed < 95) return;
    const power = clamp(Number.isFinite(strength) ? strength : 1, 0.16, 1);
    const hitX = clamp(point.x, x + 7, x + width - 7) - x;
    const hitY = clamp(point.y, y + 7, y + height - 7) - y;
    const wave = !motion.matches && profile.wave > 0 && (kind === 'jackpot' || power >= 0.68);
    active = { kind, x: hitX, y: hitY, strength: power, elapsed: 0, wave };

    accent.clear();
    awardShade.visible = kind === 'award';
    if (kind === 'award') {
      const start = clamp(x + hitX - 145, x, x + width - 290);
      const top = clamp(y + hitY - 92, y, y + height - 184);
      awardShade.clear()
        .rect(x, y, width, top - y)
        .rect(x, top + 184, width, y + height - top - 184)
        .rect(x, top, start - x, 184)
        .rect(start + 290, top, x + width - start - 290, 184)
        .fill(0x231409);
      accent.chamferRect(-31, -22, 62, 44, 8).stroke({ color: profile.color, width: 3, alpha: 0.9 });
    } else if (kind === 'hazard') {
      accent.moveTo(-14, -19).lineTo(5, -10).lineTo(18, 0).lineTo(5, 10).lineTo(-14, 19)
        .stroke({ color: profile.color, width: 3, alpha: 0.9 });
      accent.moveTo(-11, -9).lineTo(3, 0).lineTo(-11, 9)
        .stroke({ color: 0xffd19a, width: 2, alpha: 0.68 });
    } else {
      const radius = kind === 'jackpot' ? 24 : 13;
      accent.circle(0, 0, radius).stroke({ color: profile.color, width: 3, alpha: 0.84 });
      if (kind === 'jackpot') {
        accent.poly([0, -38, 33, 0, 0, 38, -33, 0]).stroke({ color: 0xffedb9, width: 3, alpha: 0.72 });
        accent.circle(0, 0, 9).fill({ color: 0xffebac, alpha: 0.82 });
      }
    }
    glow.color = profile.color;
    accent.filters = glowFilters;
    playfield.filters = wave ? rippleFilters : null;
    ripple.radius = kind === 'jackpot' ? 288 : 133;
    ripple.speed = kind === 'jackpot' ? 760 : 680;
    ripple.wavelength = kind === 'jackpot' ? 108 : 60;
    ripple.brightness = kind === 'jackpot' ? 1.21 : 1.09;
    ripple.time = 0;
    drawImpulse(active);
  }

  function drawImpulse(hit: Impulse): void {
    const profile = impacts[hit.kind];
    const t = hit.elapsed / profile.duration;
    const ramp = Math.min(1, hit.elapsed / (hit.kind === 'jackpot' ? 50 : 34));
    const decay = (1 - t) ** 2;
    const impulse = motion.matches ? 0 : ramp * (2 - ramp) * decay * hit.strength;
    const zoom = 1 + profile.zoom * impulse;
    const side = hit.x < width / 2 ? -1 : 1;
    const recoil = hit.kind === 'hazard' ? -side : Math.sin(hit.elapsed / 16);
    const offsetX = (1 - zoom) * hit.x + recoil * profile.shake * impulse;
    const offsetY = (1 - zoom) * hit.y + Math.cos(hit.elapsed / 19) * profile.shake * impulse * 0.38;
    camera.scale.set(zoom);
    camera.position.set(
      x + clamp(offsetX, width * (1 - zoom), 0),
      y + clamp(offsetY, height * (1 - zoom), 0),
    );

    const px = camera.x + hit.x * zoom;
    const py = camera.y + hit.y * zoom;
    const growth = hit.kind === 'award' ? 1 + t * 0.65 : 1 + t * (hit.kind === 'jackpot' ? 4.6 : 2.2);
    const edgeClearance = hit.kind === 'hazard' ? 21 * growth : 0;
    accent.position.set(
      clamp(px, x + edgeClearance, x + width - edgeClearance),
      clamp(py, y + edgeClearance, y + height - edgeClearance),
    );
    accent.scale.set((hit.kind === 'hazard' ? side : 1) * growth, growth);
    accent.alpha = (0.45 + hit.strength * 0.49) * (1 - t) ** 1.6;
    accent.visible = true;
    if (hit.kind === 'award') awardShade.alpha = 0.26 * (1 - t);
    if (hit.wave) {
      filterArea.copyFrom(clip.getBounds().rectangle);
      const center = parent.toGlobal({ x: px, y: py });
      ripple.centerX = center.x - filterArea.x;
      ripple.centerY = center.y - filterArea.y;
      ripple.amplitude = profile.wave * hit.strength;
      ripple.time = hit.elapsed / 1000;
      if (ripple.time * ripple.speed >= ripple.radius) playfield.filters = null;
    }
  }

  function update(dt: number): void {
    if (!active || !Number.isFinite(dt) || dt <= 0) return;
    active.elapsed += dt;
    if (active.elapsed >= impacts[active.kind].duration) clearImpulse();
    else drawImpulse(active);
  }

  return {
    world,
    effectsLayer,
    impact,
    update,
    setOpen(value: boolean | number) {
      if (destroyed) return;
      open = typeof value === 'boolean' ? value : value > 0;
      if (!open && active) clearImpulse();
    },
    setReveal(value: number) {
      if (destroyed || reveal === value) return;
      reveal = value;
      if (!active) paintReveal();
    },
    reset() {
      if (destroyed) return;
      reveal = 0;
      clearImpulse();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearImpulse();
      holder.removeFromParent();
      for (const { layer, mask, maskVisible, index } of parkedLayers) {
        parent.addChildAt(layer, Math.min(index, parent.children.length));
        layer.mask = mask;
        if (mask instanceof Container) mask.visible = maskVisible;
      }
      glow.destroy();
      ripple.destroy();
      holder.destroy({ children: true });
    },
  };
}
