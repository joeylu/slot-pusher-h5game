import { Container, Graphics } from 'pixi.js';
import { cabinetLayout, reserveColumns, toCabinetPixels } from './cabinetGeometry';

const reserveLandingDurationMs = 220;

const reserveCelebrations = {
  outline: { duration: 290, rim: 0xffcc86, strength: 0.85 },
  chase: { duration: 435, rim: 0x78e7ff, strength: 0.48 },
  stagger: { duration: 540, rim: 0xa2e6e7, strength: 0.58 },
  converge: { duration: 650, rim: 0xffd394, strength: 0.83 },
} as const;
type ReserveCelebration = keyof typeof reserveCelebrations;

function fade(age: number, duration: number) {
  return Math.max(0, 1 - age / duration);
}

function lightSweep(age: number, duration: number) {
  return Math.min(1, Math.max(0, age / 30)) * fade(age, duration);
}

export function createReserveRackEffects(rack: Container, reducedMotion: MediaQueryList) {
  const layer = new Container({ label: 'reserve rack lights and particles', eventMode: 'none' });
  const mask = new Graphics().chamferRect(toCabinetPixels(25), toCabinetPixels(519), toCabinetPixels(310), toCabinetPixels(62), toCabinetPixels(6)).fill(0xffffff);
  layer.mask = mask;
  rack.addChild(mask, layer);
  const reserveEffectsLayer = new Container({ label: 'reserve rack particles', eventMode: 'none' });

  const celebration = new Container({ label: 'reserve rack celebration' });
  const rim = new Graphics({ label: 'reserve rack rim lights' })
    .chamferRect(toCabinetPixels(27), toCabinetPixels(521), toCabinetPixels(306), toCabinetPixels(58), toCabinetPixels(5))
    .stroke({ color: 0xffffff, width: toCabinetPixels(3), alpha: 0.28 })
    .chamferRect(toCabinetPixels(27), toCabinetPixels(521), toCabinetPixels(306), toCabinetPixels(58), toCabinetPixels(5))
    .stroke({ color: 0xffffff, width: toCabinetPixels(0.8) });
  const rails = cabinetLayout.reserveSlots.map(({ x, y }) => new Graphics({ x, y })
    .moveTo(toCabinetPixels(-13), toCabinetPixels(-8)).lineTo(toCabinetPixels(-9), toCabinetPixels(-12)).lineTo(toCabinetPixels(9), toCabinetPixels(-12)).lineTo(toCabinetPixels(13), toCabinetPixels(-8))
    .stroke({ color: 0xffffff, width: toCabinetPixels(3), alpha: 0.30 })
    .moveTo(toCabinetPixels(-13), toCabinetPixels(-8)).lineTo(toCabinetPixels(-9), toCabinetPixels(-12)).lineTo(toCabinetPixels(9), toCabinetPixels(-12)).lineTo(toCabinetPixels(13), toCabinetPixels(-8))
    .stroke({ color: 0xffffff, width: toCabinetPixels(1.25) })
    .rect(toCabinetPixels(-8), toCabinetPixels(11), toCabinetPixels(16), toCabinetPixels(1)).fill({ color: 0xffffff, alpha: 0.7 }));
  celebration.addChild(rim, ...rails);
  celebration.visible = false;

  const impacts = cabinetLayout.reserveSlots.map(({ x, y }, index) => {
    const light = new Graphics({ label: `reserve socket ${index + 1} landing`, x, y })
      .chamferRect(toCabinetPixels(-13), toCabinetPixels(-12), toCabinetPixels(26), toCabinetPixels(24), toCabinetPixels(5))
      .stroke({ color: 0xf4a85f, width: toCabinetPixels(3), alpha: 0.45 })
      .chamferRect(toCabinetPixels(-13), toCabinetPixels(-12), toCabinetPixels(26), toCabinetPixels(24), toCabinetPixels(5))
      .stroke({ color: 0xffe7a2, width: toCabinetPixels(1.15) })
      .rect(toCabinetPixels(8), toCabinetPixels(-10), toCabinetPixels(1), toCabinetPixels(5))
      .rect(toCabinetPixels(6), toCabinetPixels(-8), toCabinetPixels(5), toCabinetPixels(1)).fill(0xfff6cc);
    light.visible = false;
    return { light, age: 0 };
  });
  layer.addChild(celebration, ...impacts.map(({ light }) => light), reserveEffectsLayer);

  const activeImpacts = new Set<(typeof impacts)[number]>();
  let celebrationMode: ReserveCelebration = 'outline';
  let celebrationAge = 0;

  function landReserveSlot(slot: number) {
    const impact = impacts[slot];
    if (!impact) return;
    impact.age = 0;
    impact.light.visible = true;
    impact.light.alpha = reducedMotion.matches ? 0.65 : 1;
    activeImpacts.add(impact);
  }

  function paintCelebration() {
    const { duration, rim: color, strength } = reserveCelebrations[celebrationMode];
    if (celebrationAge >= duration) {
      celebration.visible = false;
      return;
    }
    const still = reducedMotion.matches;
    const afterbeat = celebrationMode === 'converge' && !still
      ? lightSweep(celebrationAge - 352, 216) : 0;
    const remaining = fade(celebrationAge, duration);
    rim.alpha = Math.min(1, remaining ** 2 * (still ? 0.58 : strength) + afterbeat * 0.74);
    rim.tint = afterbeat > 0.2 ? 0xfff3cd : color;

    rails.forEach((rail, index) => {
      const column = index % reserveColumns;
      const topRow = index < reserveColumns;
      const centerDistance = Math.abs(column - (reserveColumns - 1) / 2);
      let gain = 0;
      let tint: number = color;
      switch (celebrationMode) {
        case 'outline':
          break;
        case 'chase': {
          const delay = column * 26 + (topRow ? 0 : 55);
          gain = still ? remaining * 0.45 : lightSweep(celebrationAge - delay + 20, 155);
          break;
        }
        case 'stagger': {
          const delay = topRow ? column * 27 : 80 + (reserveColumns - 1 - column) * 27;
          gain = still ? remaining * 0.48 : lightSweep(celebrationAge - delay + 20, 204);
          tint = topRow ? 0x6dffdd : 0xd1a2ff;
          break;
        }
        case 'converge': {
          const delay = Math.min(column, reserveColumns - 1 - column) * 45;
          gain = still ? remaining * 0.52 : lightSweep(celebrationAge - delay + 20, 243);
          gain = Math.min(1, gain + afterbeat * (centerDistance < 1 ? 0.95 : 0.38));
          tint = centerDistance < 2 ? 0xfff1d0 : 0xffb867;
          break;
        }
      }
      rail.alpha = gain;
      rail.tint = tint;
    });
  }

  function celebrateReserve(count: number) {
    if (count < 1) return;
    celebrationMode = count < 4 ? 'outline' : count < 8 ? 'chase' : count < 12 ? 'stagger' : 'converge';
    celebrationAge = 0;
    celebration.visible = true;
    paintCelebration();
  }

  function updateReserveFx(dt: number) {
    for (const impact of activeImpacts) {
      impact.age += dt;
      impact.light.alpha = fade(impact.age, reserveLandingDurationMs) ** 2 * (reducedMotion.matches ? 0.65 : 1);
      if (impact.age >= reserveLandingDurationMs) {
        impact.light.visible = false;
        activeImpacts.delete(impact);
      }
    }
    if (celebration.visible) {
      celebrationAge += dt;
      paintCelebration();
    }
  }

  return { reserveEffectsLayer, landReserveSlot, celebrateReserve, updateReserveFx };
}
