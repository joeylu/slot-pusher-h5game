import { type Container, Graphics } from 'pixi.js';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../../config/layout';
import { CABINET_STRONG_PULSE_TIMES, CABINET_STRONG_SHAKE_MS, type CabinetNudgeGrade } from '../../game/physics/cabinetNudge';

const shakeProfiles = {
  light: { duration: 146, x: 4, y: 1, roll: 0.0013 },
  medium: { duration: 184, x: 6, y: 2, roll: 0.0021 },
  strong: { duration: CABINET_STRONG_SHAKE_MS, x: 8, y: 2, roll: 0.017 },
} as const;

interface Shake {
  grade: CabinetNudgeGrade;
  recoil: number;
  elapsed: number;
}

function strongRecoil(elapsed: number): number {
  for (let index = CABINET_STRONG_PULSE_TIMES.length - 1; index >= 0; index--) {
    const start = CABINET_STRONG_PULSE_TIMES[index];
    if (elapsed < start) continue;
    const nextPulse = CABINET_STRONG_PULSE_TIMES[index + 1];
    const end = nextPulse ?? CABINET_STRONG_SHAKE_MS;
    const remaining = 1 - (elapsed - start) / (end - start);
    const tail = nextPulse === undefined ? remaining : remaining ** 2;
    return Math.sin(2 * Math.PI * (1 - tail)) * tail * (1 - index * 0.18);
  }
  return 0;
}

export function createCabinetNudgeView(cabinet: Container) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const warningLights = new Graphics({ label: 'cabinet tilt warning lights', eventMode: 'none' });
  for (const x of [79, DESIGN_WIDTH - 79]) {
    for (const y of [846, 922, 1000, 1080, 1158, 1236, 1313]) {
      warningLights.rect(x - 12, y - 7, 24, 14).fill({ color: 0xff944c, alpha: 0.47 })
        .rect(x - 6, y - 4, 12, 8).fill(0xffd076);
    }
  }
  warningLights.alpha = 0;
  cabinet.addChild(warningLights);
  const rest = {
    x: cabinet.x, y: cabinet.y, rotation: cabinet.rotation,
  };
  const foot = { x: DESIGN_WIDTH / 2, y: DESIGN_HEIGHT };
  cabinet.updateLocalTransform();
  const restFoot = cabinet.localTransform.apply(foot);
  const movedFoot = { x: 0, y: 0 };

  let activeShake: Shake | undefined;
  let warningTime = 0;

  function restoreCabinet() {
    cabinet.rotation = rest.rotation;
    cabinet.position.set(rest.x, rest.y);
  }

  function resetShake(preserveStrong = false) {
    if (preserveStrong && activeShake?.grade === 'strong') return;
    activeShake = undefined;
    warningTime = 0;
    warningLights.alpha = 0;
    restoreCabinet();
  }

  function paintShake(hit: Shake) {
    const profile = shakeProfiles[hit.grade];
    const progress = hit.elapsed / profile.duration;
    const strong = hit.grade === 'strong';
    const still = motion.matches;
    const force = (1 - progress) ** 2;
    const pulse = strong ? strongRecoil(hit.elapsed) : Math.cos(hit.elapsed / 17) * force;
    if (strong) {
      warningLights.tint = 0xff7060;
      const fade = Math.min(1, 4 * (1 - progress));
      warningLights.alpha = (still ? 0.68 : 0.36 + 0.64 * Math.abs(pulse)) * fade;
    }
    if (still) {
      restoreCabinet();
      return;
    }

    const swing = pulse * hit.recoil;
    const rise = Math.abs(pulse);
    cabinet.rotation = rest.rotation + swing * profile.roll;
    // Keep the foot planted in parent space, including when the cabinet is already scaled.
    cabinet.updateLocalTransform();
    cabinet.localTransform.apply(foot, movedFoot);
    cabinet.position.set(
      cabinet.x + restFoot.x - movedFoot.x + Math.round(swing * profile.x),
      cabinet.y + restFoot.y - movedFoot.y - Math.round(rise * profile.y),
    );
  }

  return {
    slotReward(jackpot: boolean) {
      if (motion.matches || activeShake?.grade === 'strong') return;
      activeShake = { grade: 'medium', recoil: jackpot ? 1.04 : 0.68, elapsed: 0 };
      paintShake(activeShake);
    },
    shake(grade: CabinetNudgeGrade, tapX: number) {
      if (activeShake?.grade === 'strong') return;
      if (grade === 'medium') {
        warningLights.tint = 0xffffff;
        warningTime = 265;
        warningLights.alpha = motion.matches ? 0.68 : 1;
      }
      if (grade !== 'strong' && motion.matches) {
        activeShake = undefined;
        restoreCabinet();
        return;
      }
      if (activeShake && shakeProfiles[grade].duration < shakeProfiles[activeShake.grade].duration) return;
      if (grade === 'strong') warningTime = 0;
      activeShake = { grade, recoil: tapX < 0.5 ? 1 : -1, elapsed: 0 };
      paintShake(activeShake);
    },
    update(dtMs: number) {
      if (warningTime > 0) {
        warningTime = Math.max(0, warningTime - dtMs);
        warningLights.alpha = Math.min(motion.matches ? 0.68 : 1, warningTime / 180);
      }
      if (!activeShake) return;
      activeShake.elapsed += dtMs;
      if (activeShake.elapsed < shakeProfiles[activeShake.grade].duration
        && (!motion.matches || activeShake.grade === 'strong')) {
        paintShake(activeShake);
      } else {
        if (activeShake.grade === 'strong') warningLights.alpha = 0;
        activeShake = undefined;
        restoreCabinet();
      }
    },
    resetShake,
    destroy() {
      resetShake();
      warningLights.destroy();
    },
  };
}
