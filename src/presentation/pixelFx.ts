import { Assets, Rectangle, Texture, type Container } from 'pixi.js';
import { createPixiFrameParticleEffect } from '../vendor/geminant-particles/index.js';
import hitPng from '../assets/pixelfx/hit-spark.png';
import hitSheet from '../assets/pixelfx/hit-spark.json';
import empPng from '../assets/pixelfx/emp-blast.png';
import empSheet from '../assets/pixelfx/emp-blast.json';
import collectPng from '../assets/pixelfx/collect-burst.png';
import collectSheet from '../assets/pixelfx/collect-burst.json';
import fireworkPng from '../assets/pixelfx/firework-burst.png';
import fireworkSheet from '../assets/pixelfx/firework-burst.json';

type Position = Readonly<{ x: number; y: number }>;
type AtlasName = keyof typeof ATLASES;

const ATLASES = {
  hit: { url: hitPng, sheet: hitSheet },
  emp: { url: empPng, sheet: empSheet },
  collect: { url: collectPng, sheet: collectSheet },
  firework: { url: fireworkPng, sheet: fireworkSheet },
};

interface ClipStyle {
  atlas: AtlasName;
  board?: boolean;
  scale: number;
  rotation: number;
  tint: number;
  opacity: number;
  capacity: number;
}

const STYLES = {
  strike: { atlas: 'hit', board: true, scale: 1.55, rotation: Math.PI / 2, tint: 0xffdb9a, opacity: 0.94, capacity: 3 },
  bounce: { atlas: 'hit', board: true, scale: 0.94, rotation: Math.PI / 3, tint: 0x94edff, opacity: 0.88, capacity: 4 },
  magnet: { atlas: 'emp', board: true, scale: 1.30, rotation: 0, tint: 0xf1a8ff, opacity: 0.78, capacity: 3 },
  vent: { atlas: 'hit', board: true, scale: 1.02, rotation: 0, tint: 0xff9c88, opacity: 0.82, capacity: 3 },
  ventLeft: { atlas: 'hit', board: true, scale: 1.02, rotation: Math.PI, tint: 0xff9c88, opacity: 0.82, capacity: 3 },
  break: { atlas: 'hit', board: true, scale: 1.87, rotation: Math.PI / 2, tint: 0xffdfa1, opacity: 0.94, capacity: 3 },
  vault: { atlas: 'collect', board: true, scale: 1.72, rotation: 0, tint: 0xffdd87, opacity: 0.9, capacity: 2 },
  spillLeft: { atlas: 'hit', scale: 0.74, rotation: Math.PI * 0.83, tint: 0xb78362, opacity: 0.66, capacity: 4 },
  spillRight: { atlas: 'hit', scale: 0.74, rotation: Math.PI * 0.17, tint: 0xb78362, opacity: 0.66, capacity: 4 },
  collect: { atlas: 'collect', scale: 1.18, rotation: 0, tint: 0xffce82, opacity: 0.86, capacity: 5 },
  wallet: { atlas: 'collect', scale: 1.72, rotation: 0, tint: 0xffe1a0, opacity: 0.95, capacity: 3 },
  jackpot: { atlas: 'firework', scale: 1.90, rotation: 0, tint: 0xffefd1, opacity: 0.95, capacity: 2 },
} satisfies Record<string, ClipStyle>;

type ClipName = keyof typeof STYLES;

const CLIP_SCALE = 1.5;

function createClip(parent: Container, frames: readonly Texture[], fps: number, pivot: readonly number[], style: ClipStyle) {
  const lifetime = frames.length / fps;
  const scale = style.scale * CLIP_SCALE;
  const { system, container } = createPixiFrameParticleEffect({
    textures: frames,
    textureSheetAnimation: { mode: 'sequence', fps, loop: false },
    main: {
      startLifetime: lifetime, maxParticles: style.capacity, maxBirthsPerUpdate: 1,
      startSpeed: 0, startScale: scale, startRotationRadians: style.rotation,
      startTint: style.tint, startAlpha: Math.min(1, style.opacity * 1.1),
    },
    colorOverLifetime: { endAlphaFactor: 0 },
  });
  container.eventMode = 'none';
  parent.addChild(container);
  system.play();

  // The SDK centers a particle on its frame. Restore the source art pivot
  // in emission space, including the rotation applied by this clip.
  const x = (frames[0].width / 2 - pivot[0]) * scale;
  const y = (frames[0].height / 2 - pivot[1]) * scale;
  const cos = Math.cos(style.rotation);
  const sin = Math.sin(style.rotation);
  const offsetX = x * cos - y * sin;
  const offsetY = x * sin + y * cos;
  return {
    emit(at: Position) {
      if (system.particleCount >= style.capacity) return;
      system.setOrigin(at.x + offsetX, at.y + offsetY);
      system.emit(1);
    },
    update(seconds: number) { if (system.particleCount) system.update(seconds); },
    destroy() { system.destroy(); },
  };
}

export function createPixelFx(parent: Container, boardParent: Container) {
  const clips = new Map<ClipName, ReturnType<typeof createClip>>();
  const frames: Texture[] = [];
  let destroyed = false;

  const ready = Promise.all((Object.keys(ATLASES) as AtlasName[]).map(async (name) => {
    const { url, sheet } = ATLASES[name];
    try {
      const atlas = await Assets.load<Texture>(url);
      if (destroyed) return;
      atlas.source.scaleMode = 'nearest';
      const textures = sheet.frames.map(({ frame }) => new Texture({
        source: atlas.source,
        frame: new Rectangle(frame.x, frame.y, frame.w, frame.h),
      }));
      frames.push(...textures);
      for (const key of Object.keys(STYLES) as ClipName[]) {
        const style: ClipStyle = STYLES[key];
        if (style.atlas !== name) continue;
        clips.set(key, createClip(style.board ? boardParent : parent, textures, sheet.meta.pixelfx.fps, sheet.meta.pixelfx.pivot, style));
      }
    } catch (error) {
      if (!destroyed) console.warn(`Unable to load PixelFX atlas ${name}`, error);
    }
  })).then(() => undefined);

  return {
    ready,
    emit(name: ClipName, at: Position) { clips.get(name)?.emit(at); },
    update(seconds: number) { for (const clip of clips.values()) clip.update(seconds); },
    destroy() {
      destroyed = true;
      for (const clip of clips.values()) clip.destroy();
      clips.clear();
      for (const frame of frames) frame.destroy(false);
      frames.length = 0;
    },
  };
}
