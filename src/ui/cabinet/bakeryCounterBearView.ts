import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { ART_SCALE } from '../../assets/pixel/cabinetArt';
import { createBakeryCounterBearArt } from '../../assets/pixel/bearBakeryCounterBearArt';
import { CABINET_STRONG_SHAKE_MS } from '../../game/physics/cabinetNudge';
import { createBakeryCounterBearEffects } from './bakeryCounterBearEffects';

const idleCycleMs = 4200;
const coinClusterGapMs = 450;
const reactions = {
  coin: { duration: 720, priority: 1 },
  pair: { duration: 1180, priority: 2 },
  win: { duration: 1450, priority: 3 },
  jackpot: { duration: 2040, priority: 4 },
};

type BearReaction = keyof typeof reactions;
type Point = Readonly<{ x: number; y: number }>;
type CounterBearCue = { kind: 'coin'; at: Point } | { kind: 'win' | 'jackpot' };

interface CounterBearFrame {
  active: boolean;
  idle: boolean;
  waitingForCoins: boolean;
  spinning: boolean;
  spinTension?: number;
  revealing: boolean;
  motionClock: number;
  pairPulse: number;
  still: boolean;
  caughtProgress?: number;
  spotlight?: { from: Point; to: Point };
}

function pulse(time: number, start: number, end: number) {
  const progress = (time - start) / (end - start);
  return progress > 0 && progress < 1 ? Math.sin(Math.PI * progress) : 0;
}

function liftAndHold(time: number, ready: number, release: number, end: number) {
  const rising = Math.min(1, time / ready);
  const falling = Math.max(0, (time - release) / (end - release));
  return (1 - (1 - rising) ** 3) * (1 - falling ** 2);
}

export function createBakeryCounterBearView(counter: Texture, keySocket: Point) {
  // Slice the flat counter art so the old bear stays out of the assembled shelf.
  const counterLeft = new Texture({ source: counter.source, frame: new Rectangle(0, 0, 208, 32) });
  const tiles = new Texture({ source: counter.source, frame: new Rectangle(63, 0, 29, 32) });
  const jamJar = new Texture({ source: counter.source, frame: new Rectangle(264, 0, 24, 32) });
  const counterView = new Container({ label: 'bakery counter and jam jar', x: 36 * ART_SCALE, y: 247 * ART_SCALE, eventMode: 'none' });
  counterView.scale.set(ART_SCALE);
  counterView.addChild(new Sprite(counterLeft));
  for (const x of [208, 237, 266]) counterView.addChild(new Sprite({ texture: tiles, x }));
  counterView.addChild(new Sprite({ texture: jamJar, x: 271 }));

  const art = createBakeryCounterBearArt();
  const chef = new Container({ label: 'animated bakery chef at the counter', x: 277 * ART_SCALE, y: 286 * ART_SCALE, eventMode: 'none' });
  chef.scale.set(ART_SCALE);
  const apron = new Sprite({ texture: art.body, anchor: { x: 0.5, y: 0 }, y: -14, roundPixels: true });
  const sleeve = new Sprite({ texture: art.sleeve, anchor: { x: 0.5, y: 1 }, roundPixels: true });
  const ears = [-14, 14].map(x => new Sprite({ texture: art.ear, x, anchor: { x: 0.5, y: 0.75 }, roundPixels: true }));
  const head = new Sprite({ texture: art.rest, anchor: { x: 0.5, y: 0 }, y: -41, roundPixels: true });
  const hat = new Sprite({ texture: art.hat, anchor: { x: 0.5, y: 0 }, roundPixels: true });
  const freePaw = new Sprite({ texture: art.paw, anchor: { x: 0.5, y: 0.6 }, roundPixels: true });
  const arm = new Sprite({ texture: art.arm, anchor: { x: 0.48, y: 0.83 }, x: -18, y: -3, rotation: -1.02, roundPixels: true });
  const leftSleeve = new Sprite({ texture: art.sleeve, anchor: { x: 0.5, y: 1 }, roundPixels: true });
  const leftPaw = new Sprite({ texture: art.paw, anchor: { x: 0.5, y: 0.6 }, roundPixels: true });
  const costume = new Container({ label: 'bear animation sprites', eventMode: 'none' });
  costume.addChild(apron, sleeve, leftSleeve, ...ears, head, hat, freePaw, arm, leftPaw);
  const effects = createBakeryCounterBearEffects(costume);
  chef.addChild(effects.back, costume, effects.front);
  chef.once('destroyed', effects.destroy);

  let reaction: { kind: BearReaction; at: number; origin?: Point } | undefined;
  let pendingCue: CounterBearCue | undefined;
  let previousPairPulse = 0;
  let lastCoinAt = -Infinity;
  let lastStopAt = -Infinity;
  let wasSpinning = false;
  let waitingSince: number | undefined;
  let lastClock = 0;
  let lastCaughtProgress: number | undefined;

  function react(cue: CounterBearCue) {
    if (!pendingCue || reactions[cue.kind].priority > reactions[pendingCue.kind].priority) pendingCue = cue;
  }

  function startReaction(kind: BearReaction, at: number, origin?: Point) {
    if (!reaction || reactions[kind].priority > reactions[reaction.kind].priority) reaction = { kind, at, origin };
  }

  function cabinetToChef(point: Point) {
    return { x: (point.x - chef.x) / chef.scale.x, y: (point.y - chef.y) / chef.scale.y };
  }

  function update(frame: CounterBearFrame) {
    const { active, idle, waitingForCoins, spinning, spinTension, revealing, motionClock, pairPulse, still, caughtProgress } = frame;
    const previousReaction = reaction;
    const previousStopAt = lastStopAt;
    const elapsedMs = Math.max(0, motionClock - lastClock);
    const previousCatch = lastCaughtProgress ?? -1;
    if ((lastCaughtProgress === undefined) !== (caughtProgress === undefined)) {
      effects.beginFrame(0, false, still);
      if (caughtProgress === undefined) effects.clearOutline();
    }
    effects.beginFrame(caughtProgress === undefined ? elapsedMs
      : Math.max(0, caughtProgress - Math.max(0, previousCatch)) * CABINET_STRONG_SHAKE_MS,
    active || caughtProgress !== undefined, still);
    lastClock = motionClock;
    lastCaughtProgress = caughtProgress;
    if (reaction && motionClock - reaction.at >= reactions[reaction.kind].duration) reaction = undefined;
    if (active && waitingForCoins) waitingSince ??= motionClock;
    else waitingSince = undefined;

    if (!active) {
      reaction = undefined;
      lastStopAt = -Infinity;
    } else {
      if (wasSpinning && revealing) lastStopAt = motionClock;
      if (pendingCue?.kind === 'coin') {
        // Contacts in the same run of falling coins share one glance at the tray.
        if (motionClock - lastCoinAt >= coinClusterGapMs && !spinning) startReaction('coin', motionClock, pendingCue.at);
        lastCoinAt = motionClock;
      }
      if (pairPulse > previousPairPulse) startReaction('pair', motionClock, keySocket);
      if (pendingCue && pendingCue.kind !== 'coin') startReaction(pendingCue.kind, motionClock);
    }
    pendingCue = undefined;
    previousPairPulse = pairPulse;
    wasSpinning = active && spinning;

    let lift = 0;
    let nod = 0;
    let hatX = 0;
    let hatY = 0;
    let hatTilt = 0;
    let pawX = 17;
    let pawY = -1;
    let face = art.rest;
    const stopAge = motionClock - lastStopAt;
    const waitAge = waitingSince === undefined ? -1 : (motionClock - waitingSince) % (idleCycleMs * 2);
    const idleAge = motionClock % idleCycleMs;
    const stopBounce = !still && stopAge >= 0 && stopAge < 235
      ? -9 * pulse(stopAge + 35, 0, 190) + 2 * pulse(stopAge, 145, 235) : 0;
    let blink = false;
    let adjust = false;

    const surrendering = caughtProgress !== undefined && (still || caughtProgress >= 0.49);
    let surrender = 0;
    if (caughtProgress !== undefined) {
      const progress = Math.max(0, Math.min(1, (caughtProgress - 0.49) / 0.13));
      surrender = still ? 1 : 1 - (1 - progress) ** 3;
      lift = surrender;
      pawX += 7 * surrender;
      pawY -= 25 * surrender;
      hatX = 4 * surrender;
      hatY = -5 * pulse(progress, 0, 1);
      hatTilt = 0.39 * surrender;
      face = still || caughtProgress >= 0.34 ? art.caught : art.rest;
    } else if (active && spinning) {
      face = art.watchReels;
    } else if (reaction) {
      const elapsed = motionClock - reaction.at;
      switch (reaction.kind) {
        case 'jackpot':
          lift = still ? 0.92 : liftAndHold(elapsed, 230, 1280, reactions.jackpot.duration);
          nod = still ? 0 : 1.2 * pulse(elapsed, 0, 190);
          pawX += 9 * lift;
          pawY -= 26 * lift;
          if (!still) {
            const flight = pulse(elapsed, 176, 735);
            hatX = Math.round(flight * 7);
            hatY = -24 * flight + 4 * pulse(elapsed, 735, 860);
            hatTilt = -0.62 * flight + 0.19 * pulse(elapsed, 735, 960);
          }
          face = art.cheer;
          break;
        case 'win':
          lift = still ? 0.92 : liftAndHold(elapsed, 230, 900, reactions.win.duration);
          nod = still ? 0 : 0.8 * pulse(elapsed, 0, 210);
          pawX += 6 * lift;
          pawY -= 23 * lift;
          hatY = still ? 0 : 4 * pulse(elapsed, 0, 190) - 6 * pulse(elapsed, 165, 485);
          face = art.cheer;
          break;
        case 'pair':
          lift = still ? 0.92 : liftAndHold(elapsed, 190, 720, reactions.pair.duration);
          face = art.cheer;
          break;
        case 'coin':
          nod = still ? 0 : 1.5 * pulse(elapsed, 0, 390);
          face = !still && elapsed < 290 ? art.watchTray : art.cheer;
          break;
      }
    } else if (active && !still && waitAge >= 2600 && waitAge < 3750) {
      const reach = liftAndHold(waitAge - 2600, 270, 825, 1150);
      pawX -= 4 * reach;
      pawY -= 32 * reach;
      hatX = 2 * pulse(waitAge, 2900, 3420);
      hatTilt = 0.12 * pulse(waitAge, 2890, 3430) + 0.09 * Math.sin((waitAge - 2890) / 33) * pulse(waitAge, 2890, 3180);
      nod = 0.45 * pulse(waitAge, 2900, 3500);
      adjust = waitAge - elapsedMs < 2890 && waitAge >= 2890;
    } else if (active && idle && !still) {
      nod = pulse(idleAge, 1990, 2780);
      if (idleAge >= 2150 && idleAge < 2500) face = art.blink;
      blink = face === art.blink && idleAge - elapsedMs < 2150;
    }

    if (head.texture !== face) head.texture = face;
    head.y = -41 + Math.round(4 * nod - 2 * lift);
    apron.y = -14 + Math.round(2 * nod - 2 * lift);
    hat.position.set(Math.round(hatX), head.y + Math.round(hatY + stopBounce));
    hat.rotation = hatTilt;
    const earShake = !still && stopAge < 430
      ? 0.32 * Math.sin(stopAge / 430 * 3 * Math.PI) * (1 - stopAge / 430)
      : 0;
    ears.forEach((ear, index) => {
      ear.y = head.y + 21.5;
      ear.rotation = index === 0 ? -earShake : earShake;
    });
    freePaw.position.set(Math.round(pawX), Math.round(pawY + nod * 2));
    sleeve.position.set(12, apron.y + 9);
    const dx = freePaw.x - sleeve.x;
    const dy = freePaw.y - sleeve.y;
    sleeve.rotation = Math.atan2(dx, -dy);
    sleeve.scale.y = Math.hypot(dx, dy) / art.sleeve.height;
    leftPaw.visible = leftSleeve.visible = surrendering;
    arm.visible = !surrendering;
    if (surrendering) {
      leftPaw.position.set(-17 - Math.round(7 * surrender), -3 - Math.round(28 * surrender));
      leftSleeve.position.set(-12, apron.y + 9);
      const leftX = leftPaw.x - leftSleeve.x;
      const leftY = leftPaw.y - leftSleeve.y;
      leftSleeve.rotation = Math.atan2(leftX, -leftY);
      leftSleeve.scale.y = Math.hypot(leftX, leftY) / art.sleeve.height;
    }
    arm.position.set(-18 - Math.round(3 * lift), -3 + Math.round(2 * nod - 8 * lift));
    arm.rotation = -1.02 + 0.35 * lift;

    const pose = {
      headY: head.y, hat: hat.position, freePaw: freePaw.position, paddlePaw: surrendering ? leftPaw.position : arm.position,
      paddle: { x: arm.x + 30 * Math.sin(arm.rotation), y: arm.y - 30 * Math.cos(arm.rotation) },
    };
    if (caughtProgress !== undefined) {
      const beam = frame.spotlight;
      effects.caught(caughtProgress, previousCatch, still, pose,
        beam && { from: cabinetToChef(beam.from), to: cabinetToChef(beam.to) });
    } else if (active && !still) {
      if (spinning) effects.reelLook(head.y, elapsedMs, spinTension ?? 0);
      effects.reelStop(stopAge, previousStopAt === lastStopAt ? stopAge - elapsedMs : -1, head.y);
      effects.idle(blink, adjust, pose);
      if (reaction && !spinning) {
        const age = motionClock - reaction.at;
        effects.react(reaction.kind, age, reaction === previousReaction ? age - elapsedMs : -1, pose,
          reaction.origin && cabinetToChef(reaction.origin));
      }
    }
  }

  function destroyTextures() {
    for (const frame of [counterLeft, tiles, jamJar]) frame.destroy();
    for (const texture of Object.values(art)) texture.destroy(true);
  }

  update({ active: false, idle: false, waitingForCoins: false, spinning: false, revealing: false, motionClock: 0, pairPulse: 0, still: false });
  return { counterView, chef, react, update, destroyTextures };
}
