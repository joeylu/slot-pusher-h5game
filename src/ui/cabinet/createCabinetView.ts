import '@pixi/layout';
import { Button } from '@pixi/ui';
import { Container, Graphics, Rectangle, type FederatedPointerEvent, type Texture } from 'pixi.js';
import {
  ART_HEIGHT, ART_SCALE, bakeryMarqueeMount, cabinetLampPositions, createBakeryMarquee, createCabinetArt, pixelTexture,
} from '../../assets/pixel/cabinetArt';
import { createBakeryCabinetFoot, createBakeryLampFlare, createBakeryLampGlow, createBakeryMarqueeBadge } from '../../assets/pixel/bearBakeryCabinetDetails';
import { createCabinetSprites } from '../../assets/pixel/cabinetSprites';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';
import { PAYOUT_COIN_ANGLE } from '../../assets/pixel/bearBakeryPusherArt';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../../config/layout';
import type { SlotWinGrade } from '../../presentation/arcadeEffects';
import { SLOT_LINES, STAKES, walletStake, type SlotSymbol } from '../../game/rules/slotMath';
import { RESERVE_LIMIT } from '../../game/rules/reserveRules';
import { createCaughtCabinetScene } from '../panels/bustedResultArt';
import { createBakeryCounterBearView } from './bakeryCounterBearView';
import { createBakeryPrizeReceiptView, type PrizeReceiptRow } from './bakeryPrizeReceiptView';
import {
  cabinetLampLocation, cabinetLampPower, outerCabinetLampPower, OUTER_LAMP_BOOST, policeLampPower,
  shelfGlassCue, shelfPastryCue, shelfTrimCue,
} from './cabinetLampMotion';
import { createTrayCoinCartoon, type TrayCoinImpact } from '../../presentation/trayCoinCartoon';
import { addButtonRow, createCabinetButtonFactory } from './cabinetButtons';
import { artSprite, clipped, label, updateText } from './cabinetDisplayObjects';
import {
  cabinetHeightScale, cabinetLayout, mittDisplayX, mittDisplayY, mittSlotHeight, mittSlotOffsets, mittSlotWidth,
  mittSlotY, reelWindow, reserveColumns, reserveRowY, stakeButtonWidth, stakeRowBounds, toCabinetPixels,
  walletCoinX, walletCoinY, walletWidth, walletX,
} from './cabinetGeometry';
import type { CabinetCallbacks, CabinetCopy, CabinetHud } from './cabinetModel';
import { createReserveRackEffects } from './reserveRackEffects';
import { createCabinetSettingsMenu } from './cabinetSettingsMenu';
import { createCabinetOverlays } from './cabinetOverlays';

const pusherHitArea = new Rectangle(75, 819, 930, 736);

export function createCabinetView(copy: CabinetCopy, callbacks: CabinetCallbacks, menuHero: Texture, bakeryCounter: Texture) {
  const root = new Container({ label: 'slot pusher cabinet' });
  root.scale.y = cabinetHeightScale;
  const nudgeHit = new Container({ label: 'coin pusher tap area', eventMode: 'none', hitArea: pusherHitArea });
  nudgeHit.scale.y = cabinetHeightScale;
  const nudge = callbacks.nudge;
  if (nudge) {
    let primaryPointer: number | undefined;
    nudgeHit.on('pointerdown', (event) => {
      if (event.isPrimary !== false && event.button === 0) primaryPointer = event.pointerId;
    });
    const cancelTap = (event: FederatedPointerEvent) => {
      if (event.pointerId === primaryPointer) primaryPointer = undefined;
    };
    nudgeHit.on('pointerupoutside', cancelTap);
    nudgeHit.on('pointercancel', cancelTap);
    nudgeHit.on('pointertap', (event) => {
      if (event.pointerId !== primaryPointer || event.button !== 0) return;
      primaryPointer = undefined;
      nudge({ x: event.global.x, y: event.global.y });
    });
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const art = createCabinetArt();
  const textures = createCabinetSprites();
  const { symbols, symbolOutlines, prizes, ...cabinetTextures } = textures;
  const ownedTextures: Texture[] = [...Object.values(art), ...Object.values(symbols),
    ...Object.values(symbolOutlines), ...Object.values(prizes), ...Object.values(cabinetTextures)];
  const addButton = createCabinetButtonFactory(ownedTextures);
  const lampGlow = createBakeryLampGlow();
  const lampFlare = createBakeryLampFlare();
  const cabinetFoot = createBakeryCabinetFoot();
  const marqueeArt = createBakeryMarquee();
  const marqueeBadgeArt = createBakeryMarqueeBadge();
  const counterBear = createBakeryCounterBearView(bakeryCounter, cabinetLayout.mittSockets[1]);
  ownedTextures.push(lampGlow, lampFlare, cabinetFoot, marqueeArt, marqueeBadgeArt);

  function addLampGlows(parent: Container, positions: readonly { x: number; y: number }[]) {
    const layer = new Container({ label: 'warm cabinet lamp glow', eventMode: 'none' });
    const lights = positions.map(({ x, y }) => {
      const light = artSprite(lampGlow, x, y);
      light.anchor.set(0.5);
      light.blendMode = 'add';
      light.alpha = 0.60;
      return light;
    });
    layer.addChild(...lights);
    parent.addChild(layer);
    return lights;
  }

  function addRewardLamps(parent: Container, positions: readonly { x: number; y: number }[], yOffset = 0) {
    const halos = addLampGlows(parent, positions);
    const lampFaces = new Container({ label: 'high contrast reward lamp faces', eventMode: 'none' });
    parent.addChild(lampFaces);
    return positions.map(({ x, y }, index) => {
      const halo = halos[index]!;
      halo.alpha = 0.08;
      halo.scale.set(ART_SCALE * 0.85);
      const face = artSprite(lampFlare, x, y);
      face.anchor.set(0.5);
      face.visible = false;
      lampFaces.addChild(face);
      return { halo, face, location: cabinetLampLocation(x, y + yOffset), power: 0 };
    });
  }

  root.addChild(artSprite(art.cabinet));
  const display = new Container({ label: 'bakery display below the controls', y: toCabinetPixels(ART_HEIGHT), eventMode: 'none' });
  display.scale.y = 1 / cabinetHeightScale;
  const shelfGold = new Graphics({ visible: false, label: 'pastry case golden trim' })
    .chamferRect(toCabinetPixels(94), toCabinetPixels(15), toCabinetPixels(191), toCabinetPixels(40), toCabinetPixels(4))
    .stroke({ color: '#ffc875', width: toCabinetPixels(2), alpha: 0.94 })
    .rect(toCabinetPixels(103), toCabinetPixels(16), toCabinetPixels(171), toCabinetPixels(2)).fill('#ffe2a4')
    .rect(toCabinetPixels(102), toCabinetPixels(50), toCabinetPixels(174), toCabinetPixels(3)).fill({ color: '#ee9a44', alpha: 0.88 })
    .rect(toCabinetPixels(109), toCabinetPixels(51), toCabinetPixels(160), toCabinetPixels(1)).fill('#ffe3a4');
  display.addChild(artSprite(cabinetFoot), shelfGold);
  const shelfPastryScale = ART_SCALE * 0.77;
  const shelfPastries = ([['gem', 129], ['citrus', 190], ['bar', 250]] as const).map(([symbol, x]) => {
    const light = new Graphics({ visible: false, label: 'pastry bay light and plate rim' })
      .chamferRect(toCabinetPixels(x - 25), toCabinetPixels(19), toCabinetPixels(50), toCabinetPixels(29), toCabinetPixels(4))
      .fill({ color: '#d8873c', alpha: 0.56 })
      .poly([toCabinetPixels(x - 12), toCabinetPixels(18), toCabinetPixels(x + 12), toCabinetPixels(18), toCabinetPixels(x + 24), toCabinetPixels(43), toCabinetPixels(x - 24), toCabinetPixels(43)])
      .fill({ color: '#ffd589', alpha: 0.29 })
      .chamferRect(toCabinetPixels(x - 22), toCabinetPixels(42), toCabinetPixels(44), toCabinetPixels(7), toCabinetPixels(2)).fill('#ecaa52')
      .rect(toCabinetPixels(x - 17), toCabinetPixels(43), toCabinetPixels(34), toCabinetPixels(2)).fill('#ffecb9');
    const pastry = artSprite(textures.symbols[symbol], x, 29);
    pastry.anchor.set(0.5);
    pastry.scale.set(shelfPastryScale);
    display.addChild(light, pastry);
    return { symbol, light, pastry };
  });
  const shelfGlass = new Graphics({ visible: false, label: 'pastry case sweeping glass reflection' })
    .poly([toCabinetPixels(15), toCabinetPixels(17), toCabinetPixels(28), toCabinetPixels(17), toCabinetPixels(13), toCabinetPixels(49), 0, toCabinetPixels(49)])
    .fill({ color: '#ffca77', alpha: 0.7 })
    .poly([toCabinetPixels(21), toCabinetPixels(17), toCabinetPixels(26), toCabinetPixels(17), toCabinetPixels(11), toCabinetPixels(49), toCabinetPixels(6), toCabinetPixels(49)])
    .fill({ color: '#fff3ce', alpha: 0.91 })
    .poly([toCabinetPixels(30), toCabinetPixels(21), toCabinetPixels(34), toCabinetPixels(21), toCabinetPixels(23), toCabinetPixels(43), toCabinetPixels(19), toCabinetPixels(43)])
    .fill({ color: '#ffe2a8', alpha: 0.61 });
  display.addChild(shelfGlass);
  const flowerLight = new Graphics({ visible: false, label: 'flower highlight' })
    .rect(toCabinetPixels(73), toCabinetPixels(20), toCabinetPixels(4), toCabinetPixels(3)).fill('#fff0c8')
    .rect(toCabinetPixels(64), toCabinetPixels(25), toCabinetPixels(4), toCabinetPixels(3)).fill('#fff0c8')
    .rect(toCabinetPixels(81), toCabinetPixels(26), toCabinetPixels(4), toCabinetPixels(3)).fill('#fff0c8')
    .rect(toCabinetPixels(65), toCabinetPixels(40), toCabinetPixels(20), toCabinetPixels(2)).fill('#ffca84');
  const basketLight = new Graphics({ visible: false, label: 'bread basket rim highlight' })
    .chamferRect(toCabinetPixels(293), toCabinetPixels(35), toCabinetPixels(53), toCabinetPixels(8), toCabinetPixels(3)).fill({ color: '#ebac60', alpha: 0.73 })
    .rect(toCabinetPixels(297), toCabinetPixels(35), toCabinetPixels(45), toCabinetPixels(2)).fill('#ffe1a3');
  display.addChild(flowerLight, basketLight);
  const footerLights = addRewardLamps(display, [147, 180, 213].map((x) => ({ x, y: 7 })), ART_HEIGHT);
  root.addChild(display);
  root.addChild(counterBear.counterView);
  const reelCelebrationLayer = new Container({ label: 'effects behind reel symbols', eventMode: 'none' });
  root.addChild(reelCelebrationLayer);
  const reelLayer = clipped(root, reelWindow.x, reelWindow.y, reelWindow.width, reelWindow.height);
  root.addChild(artSprite(art.reelOverlay, 34, 71));
  root.addChild(artSprite(art.counterTrim, 26, 243));
  const reelDim = new Graphics().rect(toCabinetPixels(36), toCabinetPixels(72), toCabinetPixels(288), toCabinetPixels(169)).fill(bakeryInk.shadow);
  root.addChild(reelDim);
  const reelFocus = new Graphics({ label: 'winning reel cell lighting', eventMode: 'none' });
  reelFocus.visible = false;
  root.addChild(reelFocus);
  const paylines = new Graphics();
  root.addChild(paylines);
  const reelBeacons = new Graphics();
  for (let index = 0; index < 10; index++) {
    const y = toCabinetPixels(81 + index * 17);
    reelBeacons.rect(toCabinetPixels(30), y, toCabinetPixels(3), toCabinetPixels(9))
      .rect(toCabinetPixels(327), y, toCabinetPixels(3), toCabinetPixels(9)).fill(index % 3 === 0 ? '#e9c578' : '#f4ac55');
  }
  reelBeacons.alpha = 0;
  root.addChild(reelBeacons);
  const marquee = new Container({ label: 'jackpot cabinet lamps', eventMode: 'none' });
  marquee.visible = false;
  const marqueeColors = [0xdc8947, 0xf0ae54, 0xffd482, 0xc4894a, 0xe8a961, 0xf0bf78];
  const lamps = Array.from({ length: 13 }, (_, index) => {
    const y = toCabinetPixels(66 + index * 15);
    const color = marqueeColors[index % marqueeColors.length];
    const lamp = new Graphics();
    for (const x of [toCabinetPixels(27), toCabinetPixels(330)]) {
      lamp.rect(x - toCabinetPixels(2), y - toCabinetPixels(2), toCabinetPixels(7), toCabinetPixels(9)).fill({ color, alpha: 0.32 })
        .rect(x, y, toCabinetPixels(3), toCabinetPixels(5)).fill(color)
        .rect(x + toCabinetPixels(1), y + toCabinetPixels(1), toCabinetPixels(1), toCabinetPixels(3)).fill(0xfff1cf);
    }
    marquee.addChild(lamp);
    return lamp;
  });
  root.addChild(marquee);

  const { x, y, width, height } = cabinetLayout.board;
  const tableLight = new Graphics()
    .poly([x + toCabinetPixels(83), y + toCabinetPixels(33), x + width - toCabinetPixels(83), y + toCabinetPixels(33),
      x + width - toCabinetPixels(46), y + height - toCabinetPixels(21), x + toCabinetPixels(46), y + height - toCabinetPixels(21)])
    .fill({ color: '#d28a3f', alpha: 0.12 });
  root.addChild(tableLight);
  const pusherLayer = clipped(root, x, y, width, height);
  const { frontLip } = cabinetLayout;
  const dropDepth = y + height - frontLip;
  const lowerShelf = new Graphics({ label: 'lower shelf edge and drop gap' })
    .rect(x, frontLip, width, dropDepth).fill('#251910')
    .poly([x, frontLip, x + width, frontLip, x + width - toCabinetPixels(8), frontLip + dropDepth,
      x + toCabinetPixels(8), frontLip + dropDepth]).fill('#39271b')
    .rect(x + toCabinetPixels(2), frontLip, width - toCabinetPixels(4), toCabinetPixels(3)).fill('#a47a48')
    .rect(x + toCabinetPixels(4), frontLip + toCabinetPixels(3), width - toCabinetPixels(8), toCabinetPixels(2)).fill('#5d4026')
    .rect(x + toCabinetPixels(2), frontLip - toCabinetPixels(1), width - toCabinetPixels(4), toCabinetPixels(1)).fill('#d6a46a');
  const guideOriginY = y + toCabinetPixels(10);
  const guides = [34, 254].map((offset) => {
    const guideX = x + toCabinetPixels(offset);
    const outer = new Graphics({ label: 'pusher guide housing', x: guideX, y: guideOriginY })
      .rect(toCabinetPixels(-8), 0, toCabinetPixels(16), 1).fill('#21190f')
      .rect(toCabinetPixels(-6), 0, toCabinetPixels(12), 1).fill('#79482f')
      .rect(toCabinetPixels(-5), 0, toCabinetPixels(1), 1).fill('#b07a50');
    const piston = new Graphics({ label: 'pusher telescoping piston', x: guideX, y: guideOriginY })
      .rect(toCabinetPixels(-5), 0, toCabinetPixels(10), 1).fill('#402a1c')
      .rect(toCabinetPixels(-4), 0, toCabinetPixels(8), 1).fill('#b58c5b')
      .rect(toCabinetPixels(-2), 0, toCabinetPixels(2), 1).fill('#dbb17c');
    return { outer, piston };
  });
  const plate = artSprite(art.pusher, x / ART_SCALE);
  const hood = artSprite(art.pusherHousing, x / ART_SCALE, y / ART_SCALE);
  pusherLayer.addChild(lowerShelf, ...guides.flatMap(({ outer, piston }) => [outer, piston]), plate, hood);
  const coinLayer = clipped(root, x, y, width, height);
  const payoutPan = new Graphics({ label: 'recessed payout pan' })
    .chamferRect(toCabinetPixels(25), toCabinetPixels(458), toCabinetPixels(310), toCabinetPixels(62), toCabinetPixels(10)).fill('#24190e')
    .chamferRect(toCabinetPixels(27), toCabinetPixels(457), toCabinetPixels(306), toCabinetPixels(58), toCabinetPixels(9)).fill('#785736')
    .chamferRect(toCabinetPixels(31), toCabinetPixels(461), toCabinetPixels(298), toCabinetPixels(48), toCabinetPixels(7)).fill('#783d2b')
    .poly([toCabinetPixels(38), toCabinetPixels(465), toCabinetPixels(322), toCabinetPixels(465), toCabinetPixels(308), toCabinetPixels(509), toCabinetPixels(52), toCabinetPixels(509)]).fill('#51261a')
    .poly([toCabinetPixels(38), toCabinetPixels(466), toCabinetPixels(322), toCabinetPixels(466), toCabinetPixels(304), toCabinetPixels(477), toCabinetPixels(56), toCabinetPixels(477)]).fill('#693320')
    .poly([toCabinetPixels(56), toCabinetPixels(477), toCabinetPixels(304), toCabinetPixels(477), toCabinetPixels(313), toCabinetPixels(505), toCabinetPixels(47), toCabinetPixels(505)]).fill('#2e180f')
    .rect(toCabinetPixels(45), toCabinetPixels(465), toCabinetPixels(270), toCabinetPixels(1)).fill('#c68c5b')
    .rect(toCabinetPixels(63), toCabinetPixels(477), toCabinetPixels(234), toCabinetPixels(1)).fill('#9e633d');
  const trayLight = new Graphics()
    .poly([toCabinetPixels(59), toCabinetPixels(478), toCabinetPixels(301), toCabinetPixels(478), toCabinetPixels(309), toCabinetPixels(502), toCabinetPixels(51), toCabinetPixels(502)])
    .fill({ color: '#e89c4a', alpha: 0.54 })
    .rect(toCabinetPixels(54), toCabinetPixels(476), toCabinetPixels(252), toCabinetPixels(2)).fill('#f2ce85');
  const collectedLayer = new Container({ label: 'collected payout coins', eventMode: 'none' });
  const trayDepositLayer = new Container({ label: 'coin deposits behind payout lip', eventMode: 'none' });
  const trayCartoon = createTrayCoinCartoon();
  const [trayCartoonMask, trayForegroundMask] = Array.from({ length: 2 }, () =>
    new Graphics().poly([toCabinetPixels(38), toCabinetPixels(465), toCabinetPixels(322), toCabinetPixels(465),
      toCabinetPixels(308), toCabinetPixels(505), toCabinetPixels(52), toCabinetPixels(505)]).fill(0xffffff));
  const trayBackdrop = new Container({ label: 'payout effect behind real coins', eventMode: 'none' });
  trayBackdrop.addChild(trayCartoon.back, trayCartoon.view);
  trayBackdrop.mask = trayCartoonMask;
  trayCartoon.front.mask = trayForegroundMask;
  const collectedCoins = cabinetLayout.collectionSlots.map(({ x: coinX, y: coinY }, index) => {
    const coin = artSprite(textures.trayCoin, coinX / ART_SCALE, coinY / ART_SCALE);
    coin.anchor.set(0.5);
    coin.rotation = PAYOUT_COIN_ANGLE;
    coin.tint = index % 3 === 1 ? 0xf8d3a4 : 0xffffff;
    coin.visible = false;
    collectedLayer.addChild(coin);
    return coin;
  });
  const excessMarks = [20, 40, 100].map((threshold, index) => {
    const markX = 264 + index * 11;
    const mark = new Graphics({ label: `payout over ${threshold}` })
      .rect(toCabinetPixels(markX + 3), toCabinetPixels(468), toCabinetPixels(2), toCabinetPixels(8)).rect(toCabinetPixels(markX), toCabinetPixels(471), toCabinetPixels(8), toCabinetPixels(2)).fill('#42251b')
      .rect(toCabinetPixels(markX + 3), toCabinetPixels(467), toCabinetPixels(2), toCabinetPixels(8)).rect(toCabinetPixels(markX), toCabinetPixels(470), toCabinetPixels(8), toCabinetPixels(2)).fill('#ffdc89');
    mark.visible = false;
    collectedLayer.addChild(mark);
    return { mark, threshold };
  });
  const panLip = new Graphics({ label: 'payout pan retaining lip' })
    .poly([toCabinetPixels(33), toCabinetPixels(502), toCabinetPixels(327), toCabinetPixels(502), toCabinetPixels(316), toCabinetPixels(517), toCabinetPixels(44), toCabinetPixels(517)]).fill('#492f20')
    .poly([toCabinetPixels(36), toCabinetPixels(503), toCabinetPixels(324), toCabinetPixels(503), toCabinetPixels(317), toCabinetPixels(510), toCabinetPixels(43), toCabinetPixels(510)]).fill('#9b5837')
    .rect(toCabinetPixels(49), toCabinetPixels(503), toCabinetPixels(262), toCabinetPixels(1)).fill('#e7b77c')
    .rect(toCabinetPixels(52), toCabinetPixels(511), toCabinetPixels(256), toCabinetPixels(3)).fill('#7b5735');
  const catchLight = new Graphics({ label: 'payout pan contact glint' })
    .rect(toCabinetPixels(61), toCabinetPixels(504), toCabinetPixels(238), toCabinetPixels(3)).fill({ color: '#ffda91', alpha: 0.64 })
    .rect(toCabinetPixels(114), toCabinetPixels(504), toCabinetPixels(132), toCabinetPixels(2)).fill('#fff0ab')
    .rect(toCabinetPixels(138), toCabinetPixels(507), toCabinetPixels(84), toCabinetPixels(2)).fill({ color: '#ffcd84', alpha: 0.61 });
  catchLight.alpha = 0;
  root.addChild(payoutPan, trayLight, trayBackdrop, trayCartoonMask, collectedLayer, trayDepositLayer,
    trayCartoon.front, trayForegroundMask, panLip, catchLight);
  let collectedAmount = 0;
  let collectedSlots = 0;
  let lastTrayLandingAt = -Infinity;
  let trayLampAt = -Infinity;
  let shelfPrizeAt = -Infinity;
  let premiumPrizeAt = -Infinity;
  let largeTrayAwardAt = -Infinity;
  let cabinetWin: { grade: SlotWinGrade; at: number; symbols: readonly SlotSymbol[]; preview: boolean } | undefined;
  let outerJackpotArrivalAt = -Infinity;

  function showPrizeReceipt(rows: readonly PrizeReceiptRow[], clock: number) {
    prizeReceipt.show(rows, clock);
    shelfPrizeAt = clock;
    if (rows.some(({ item }) => item === 'mittPair' || item === 'premiumTower')) premiumPrizeAt = clock;
  }

  function showWinLights(grade: SlotWinGrade, clock: number, symbols: readonly SlotSymbol[], preview = false) {
    cabinetWin = { grade, at: clock, symbols, preview };
  }

  function showOuterJackpotArrival(clock: number) {
    outerJackpotArrivalAt = clock;
  }

  function showLargeTrayAward(clock: number) {
    largeTrayAwardAt = clock;
  }

  function showTrayCoinLandings(landings: readonly TrayCoinImpact[], clock: number) {
    if (!landings.length) return;
    if (clock - lastTrayLandingAt >= 245) trayLampAt = clock;
    lastTrayLandingAt = clock;
    trayCartoon.show(landings, clock);
  }

  function setCollectedCoins(amount: number, slots: number) {
    const next = Math.max(0, Math.floor(amount));
    if (next === collectedAmount && slots === collectedSlots) return;
    collectedAmount = next;
    collectedSlots = slots;
    collectedCoins.forEach((coin, index) => { coin.visible = (slots & (1 << index)) !== 0; });
    excessMarks.forEach(({ mark, threshold }) => { mark.visible = next > threshold; });
  }
  const shutterHeight = height + toCabinetPixels(1);
  const boardOverhangLayer = new Container({ label: 'coins still resting over board edges', eventMode: 'none', visible: false });
  // When a coin extends past the board window, the shutter still masks it down to its moving lower edge.
  const overhangOpening = new Graphics().rect(0, y + shutterHeight, DESIGN_WIDTH, DESIGN_HEIGHT - y).fill(0xffffff);
  root.addChild(boardOverhangLayer, overhangOpening);
  boardOverhangLayer.mask = overhangOpening;
  const cover = clipped(root, x, y, width, shutterHeight);
  const shutterAssembly = new Container({ label: 'rolling shutter assembly' });
  const shutter = artSprite(art.shutter, x / ART_SCALE, y / ART_SCALE);
  shutter.height = shutterHeight;
  const railLight = new Graphics().rect(toCabinetPixels(113), toCabinetPixels(440), toCabinetPixels(134), toCabinetPixels(1)).fill('#a3754e');
  const movingIndicator = new Graphics()
    .rect(0, 0, toCabinetPixels(17), toCabinetPixels(1)).fill('#ead8b9')
    .rect(toCabinetPixels(5), toCabinetPixels(1), toCabinetPixels(7), toCabinetPixels(1)).fill('#ad825e');
  movingIndicator.position.set(toCabinetPixels(113), toCabinetPixels(440));
  shutterAssembly.addChild(shutter, railLight, movingIndicator);
  cover.addChild(shutterAssembly);
  const revealLight = new Graphics({ label: 'warm light moving across the opening board', eventMode: 'none' })
    .rect(x + toCabinetPixels(4), 0, width - toCabinetPixels(8), toCabinetPixels(17)).fill({ color: '#d68e50', alpha: 0.28 })
    .rect(x + toCabinetPixels(4), toCabinetPixels(2), width - toCabinetPixels(8), toCabinetPixels(4)).fill({ color: '#ffe2a8', alpha: 0.85 })
    .rect(x + toCabinetPixels(15), toCabinetPixels(10), width - toCabinetPixels(30), toCabinetPixels(2)).fill({ color: '#f0a555', alpha: 0.5 });
  revealLight.visible = false;
  root.addChild(revealLight);

  const chuteLight = new Graphics()
    .poly([toCabinetPixels(150), toCabinetPixels(268), toCabinetPixels(210), toCabinetPixels(268), toCabinetPixels(222), toCabinetPixels(283), toCabinetPixels(138), toCabinetPixels(283)])
    .fill({ color: '#edb26d', alpha: 0.21 })
    .rect(toCabinetPixels(150), toCabinetPixels(269), toCabinetPixels(60), toCabinetPixels(1)).fill('#e4b77a')
    .rect(toCabinetPixels(158), toCabinetPixels(272), toCabinetPixels(44), toCabinetPixels(1)).fill('#f2e7a9');
  root.addChild(chuteLight);
  const fallingLayer = new Container({ label: 'coins falling and exiting the table' });
  const payoutLead = new Graphics({ label: 'warm leading light for large payouts', eventMode: 'none' })
    .chamferRect(-toCabinetPixels(13), -toCabinetPixels(10), toCabinetPixels(26), toCabinetPixels(20), toCabinetPixels(4))
    .fill({ color: '#e6a552', alpha: 0.13 })
    .rect(-toCabinetPixels(15), -toCabinetPixels(1), toCabinetPixels(3), toCabinetPixels(2))
    .rect(toCabinetPixels(12), -toCabinetPixels(1), toCabinetPixels(3), toCabinetPixels(2))
    .rect(-toCabinetPixels(1), -toCabinetPixels(12), toCabinetPixels(2), toCabinetPixels(3)).fill('#ffe2a0');
  payoutLead.visible = false;
  root.addChild(payoutLead, fallingLayer);
  const slotBoardShade = new Graphics({ label: 'pusher shading during slot wins', eventMode: 'none', visible: false })
    .rect(toCabinetPixels(26), toCabinetPixels(277), toCabinetPixels(308), toCabinetPixels(240)).fill('#1b100a');
  root.addChild(slotBoardShade);
  const effectsLayer = new Container({ label: 'localized cabinet effects' });
  root.addChild(effectsLayer);
  const prizeReceipt = createBakeryPrizeReceiptView(prizes, textures.walletCoin);
  root.addChild(prizeReceipt.view);

  const hudLayer = new Container({ label: 'cabinet counters and controls' });
  const bearMarquee = new Container({ label: 'copper bear cabinet marquee', eventMode: 'none' });
  const cabinetBadge = artSprite(marqueeBadgeArt, 151, 51);
  bearMarquee.addChild(artSprite(marqueeArt, bakeryMarqueeMount.x, bakeryMarqueeMount.y), cabinetBadge);
  root.addChild(counterBear.chef, bearMarquee);
  const rewardLamps = [...footerLights, ...addRewardLamps(root, cabinetLampPositions)];
  const slotCabinetPulse = new Graphics({ label: 'cabinet rim on slot win', eventMode: 'none', visible: false })
    .roundRect(toCabinetPixels(6), toCabinetPixels(5), toCabinetPixels(348), toCabinetPixels(626), toCabinetPixels(20))
    .stroke({ width: toCabinetPixels(3), color: '#ffa74e' })
    .roundRect(toCabinetPixels(9), toCabinetPixels(8), toCabinetPixels(342), toCabinetPixels(620), toCabinetPixels(18))
    .stroke({ width: toCabinetPixels(1.25), color: '#ffe3a3' });
  root.addChild(slotCabinetPulse);
  root.addChild(hudLayer);
  const cashOut = addButton(hudLayer, 34, 21, 76, 29, 12, 'cabinetAmber', () => callbacks.requestCashOut?.());
  const wallet = new Container({ label: 'coin balance', x: toCabinetPixels(walletX) });
  const walletPlate = new Graphics()
    .chamferRect(0, toCabinetPixels(18), toCabinetPixels(walletWidth), toCabinetPixels(34), toCabinetPixels(5)).fill('#bb955a')
    .chamferRect(toCabinetPixels(1), toCabinetPixels(19), toCabinetPixels(walletWidth - 2), toCabinetPixels(31), toCabinetPixels(5)).fill('#38251a')
    .rect(toCabinetPixels(9), toCabinetPixels(20), toCabinetPixels(walletWidth - 18), toCabinetPixels(1)).fill('#dca66d')
    .rect(toCabinetPixels(9), toCabinetPixels(48), toCabinetPixels(walletWidth - 18), toCabinetPixels(1)).fill('#77513a');
  const walletLight = new Graphics()
    .chamferRect(toCabinetPixels(3), toCabinetPixels(21), toCabinetPixels(walletWidth - 6), toCabinetPixels(26), toCabinetPixels(4)).fill({ color: '#e7b66d', alpha: 0.24 });
  const walletRays = new Graphics()
    .rect(toCabinetPixels(10), toCabinetPixels(23), toCabinetPixels(2), toCabinetPixels(3)).rect(toCabinetPixels(10), toCabinetPixels(43), toCabinetPixels(2), toCabinetPixels(3))
    .rect(toCabinetPixels(1), toCabinetPixels(33), toCabinetPixels(3), toCabinetPixels(2)).rect(toCabinetPixels(19), toCabinetPixels(33), toCabinetPixels(3), toCabinetPixels(2))
    .rect(toCabinetPixels(3), toCabinetPixels(26), toCabinetPixels(2), toCabinetPixels(2)).rect(toCabinetPixels(17), toCabinetPixels(26), toCabinetPixels(2), toCabinetPixels(2))
    .rect(toCabinetPixels(3), toCabinetPixels(41), toCabinetPixels(2), toCabinetPixels(2)).rect(toCabinetPixels(17), toCabinetPixels(41), toCabinetPixels(2), toCabinetPixels(2)).fill('#ffefa6');
  const balanceIcon = artSprite(textures.walletCoin, walletCoinX, walletCoinY);
  balanceIcon.anchor.set(0.5);
  balanceIcon.setSize(toCabinetPixels(14), toCabinetPixels(14));
  const balanceName = label(37, 35, 13, '#f0c88d', { weight: '900' });
  const balance = label(walletWidth - 8, 35, 25, '#ffe3a8', { weight: '900', font: ['Consolas', 'monospace'] });
  balance.anchor.x = 1;
  const saveLight = new Graphics().chamferRect(toCabinetPixels(302), toCabinetPixels(51), toCabinetPixels(12), toCabinetPixels(12), toCabinetPixels(2)).fill('#985e42')
    .rect(toCabinetPixels(307), toCabinetPixels(53), toCabinetPixels(2), toCabinetPixels(4)).rect(toCabinetPixels(307), toCabinetPixels(59), toCabinetPixels(2), toCabinetPixels(2)).fill('#ffe097');
  const mittIndicators = new Container({
    label: 'oven mitt pair display',
    x: toCabinetPixels(mittDisplayX),
    y: toCabinetPixels(mittDisplayY),
    eventMode: 'none',
  });
  mittIndicators.addChild(new Graphics()
    .chamferRect(0, 0, toCabinetPixels(34), toCabinetPixels(22), toCabinetPixels(5)).fill('#302217')
    .chamferRect(toCabinetPixels(1), toCabinetPixels(1), toCabinetPixels(32), toCabinetPixels(19), toCabinetPixels(4)).fill('#a27b4b')
    .chamferRect(toCabinetPixels(2), toCabinetPixels(2), toCabinetPixels(30), toCabinetPixels(17), toCabinetPixels(3)).fill('#38291c'));
  const mittSlots = mittSlotOffsets.map((slotX, index) => {
    const socket = new Graphics()
      .chamferRect(toCabinetPixels(slotX), toCabinetPixels(mittSlotY), toCabinetPixels(mittSlotWidth), toCabinetPixels(mittSlotHeight), toCabinetPixels(2)).fill('#594631');
    const lit = new Graphics()
      .chamferRect(toCabinetPixels(slotX), toCabinetPixels(mittSlotY), toCabinetPixels(mittSlotWidth), toCabinetPixels(mittSlotHeight), toCabinetPixels(2)).fill('#ad7437')
      .chamferRect(toCabinetPixels(slotX + 1), toCabinetPixels(mittSlotY + 1), toCabinetPixels(mittSlotWidth - 2), toCabinetPixels(mittSlotHeight - 2), toCabinetPixels(2)).fill('#69441f')
      .rect(toCabinetPixels(slotX + 3), toCabinetPixels(mittSlotY), toCabinetPixels(mittSlotWidth - 6), toCabinetPixels(1)).fill('#f2ce87');
    const mitt = artSprite(textures.prizes.key, slotX + mittSlotWidth / 2, mittSlotY + mittSlotHeight / 2);
    mitt.anchor.set(0.5);
    const scale = ART_SCALE * 0.7;
    mitt.scale.set(index === 0 ? scale : -scale, scale);
    mittIndicators.addChild(socket, lit, mitt);
    return { mitt, lit };
  });
  const mittRim = new Graphics({ label: 'completed oven mitt pair highlight', eventMode: 'none' })
    .chamferRect(toCabinetPixels(1), toCabinetPixels(1), toCabinetPixels(32), toCabinetPixels(19), toCabinetPixels(4))
    .stroke({ color: '#ffd187', width: toCabinetPixels(1) });
  mittRim.visible = false;
  mittIndicators.addChild(mittRim);
  wallet.addChild(walletPlate, walletLight, walletRays, balanceIcon, balanceName, balance);
  hudLayer.addChild(wallet, mittIndicators, saveLight);

  const controls = new Container({ label: 'slot controls' });
  hudLayer.addChild(controls);
  const stakeRow = addButtonRow(controls, stakeRowBounds.x, stakeRowBounds.y, stakeRowBounds.width,
    stakeRowBounds.height, stakeRowBounds.gap);
  const stakeButtons = STAKES.map((stake) => (
    addButton(stakeRow, 0, 0, stakeButtonWidth, stakeRowBounds.height, 19, 'bakeryOlive', () => callbacks.selectStake(stake))
  ));
  const spin = addButton(controls, 196, 582, 130, 50, 18, 'cabinetCopper', callbacks.spin);

  const rack = new Container({ label: 'coin reserve' });
  const reserveHousing = new Graphics()
    .chamferRect(toCabinetPixels(25), toCabinetPixels(519), toCabinetPixels(310), toCabinetPixels(62), toCabinetPixels(6)).fill('#57432d')
    .chamferRect(toCabinetPixels(27), toCabinetPixels(520), toCabinetPixels(306), toCabinetPixels(59), toCabinetPixels(5)).fill('#b78f5d')
    .chamferRect(toCabinetPixels(29), toCabinetPixels(522), toCabinetPixels(302), toCabinetPixels(56), toCabinetPixels(4)).fill('#453024')
    .rect(toCabinetPixels(42), toCabinetPixels(550), toCabinetPixels(276), toCabinetPixels(1)).fill('#896544');
  rack.addChild(reserveHousing);
  const socket = pixelTexture('recessed reserve coin socket', 28, 26, (p) => {
    p.cut('#9c784e', 0, 0, 28, 26, 5);
    p.cut('#62432d', 1, 1, 26, 24, 4);
    p.cut('#312019', 4, 4, 20, 18, 5);
    p.rect('#d3ad73', 8, 1, 12, 1);
    p.rect('#775333', 3, 6, 2, 13);
    p.rect('#b48a56', 23, 6, 2, 13);
    p.rect('#8f6441', 9, 22, 10, 2);
  });
  const selectedSocket = pixelTexture('selected reserve coin socket', 28, 26, (p) => {
    p.cut('#ffa72d', 0, 0, 28, 26, 5);
    p.cut('#a35e21', 1, 1, 26, 24, 4);
    p.cut('#4c3022', 3, 3, 22, 20, 4);
    p.rect('#ffe5a0', 7, 2, 14, 1);
    p.rect('#edaa63', 8, 22, 12, 1);
  });
  ownedTextures.push(socket, selectedSocket);
  const rackRows = reserveRowY.map((rowY) => addButtonRow(rack, 30, rowY, 300, 28, 0));
  const pockets = Array.from({ length: RESERVE_LIMIT }, (_, index) => {
    const count = index + 1;
    const pocket = new Container({ label: `reserve pocket ${count}` });
    pocket.layout = { width: toCabinetPixels(30), height: toCabinetPixels(28), flexShrink: 0 };
    pocket.hitArea = new Rectangle(0, 0, toCabinetPixels(30), toCabinetPixels(28));
    pocket.interactiveChildren = false;
    const recess = artSprite(socket, 1, 1);
    const coin = artSprite(textures.coin);
    coin.anchor.set(0.5);
    coin.position.set(toCabinetPixels(15), toCabinetPixels(14));
    coin.setSize(toCabinetPixels(22), toCabinetPixels(22));
    pocket.addChild(recess, coin);
    rackRows[Math.floor(index / reserveColumns)]!.addChild(pocket);
    const control = new Button(pocket);
    control.onDown.connect(() => { coin.scale.y *= 0.85; });
    const release = () => { coin.height = toCabinetPixels(22); };
    control.onUp.connect(release);
    control.onUpOut.connect(release);
    control.onOut.connect(release);
    pocket.on('pointercancel', release);
    control.onPress.connect((_button, event) => {
      if (control.enabled && event?.isPrimary !== false) callbacks.selectAmount?.(count);
    });
    return { control, recess, coin, release };
  });
  const rackEffects = createReserveRackEffects(rack, reducedMotion);
  const pushControls = new Container({ label: 'pusher controls' });
  const changeAmount = (delta: number) => {
    const amount = activeHud?.selectedAmount ?? 0;
    callbacks.selectAmount?.(amount + delta);
  };
  const pushRow = addButtonRow(pushControls, 34, 582, 292, 50, 5);
  const minus = addButton(pushRow, 0, 0, 50, 50, 22, 'cabinetAmber', () => changeAmount(-1));
  const plus = addButton(pushRow, 0, 0, 50, 50, 22, 'cabinetAmber', () => changeAmount(1));
  const insert = addButton(pushRow, 0, 0, 109, 50, 17, 'cabinetAmber', () => callbacks.insert?.());
  const hold = addButton(pushRow, 0, 0, 68, 50, 15, 'cabinetCopper', () => callbacks.hold?.());
  const reserveFlightLayer = new Container({ label: 'reserve coins above sockets', eventMode: 'none' });
  hudLayer.addChild(rack, pushControls, reserveFlightLayer);

  const settingsMenu = createCabinetSettingsMenu(hudLayer, addButton, ownedTextures, callbacks, () => {
    if (activeHud) setHud(activeHud);
  });

  const caughtShade = new Graphics({ label: 'caught cabinet blackout', eventMode: 'none' })
    .rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT / cabinetHeightScale).fill('#2b140d');
  const policeRed = new Graphics({ label: 'red cabinet police lamps', eventMode: 'none' });
  const policeBlue = new Graphics({ label: 'blue cabinet police lamps', eventMode: 'none' });
  const policeLampPositions = cabinetLampPositions
    .map(({ x, y }) => ({ x, y, location: cabinetLampLocation(x, y) }))
    .filter(({ location }) => !location.badge)
    .sort((a, b) => a.location.circuit - b.location.circuit);
  for (const [index, { x, y }] of policeLampPositions.entries()) {
    const red = index % 2 === 0;
    const lamp = red ? policeRed : policeBlue;
    const glow = red ? '#dc3d38' : '#347bd6';
    lamp.chamferRect(toCabinetPixels(x - 12), toCabinetPixels(y - 12), toCabinetPixels(24), toCabinetPixels(24), toCabinetPixels(6))
      .fill({ color: glow, alpha: 0.30 })
      .chamferRect(toCabinetPixels(x - 8), toCabinetPixels(y - 8), toCabinetPixels(16), toCabinetPixels(16), toCabinetPixels(4))
      .fill({ color: glow, alpha: 0.70 })
      .chamferRect(toCabinetPixels(x - 5), toCabinetPixels(y - 5), toCabinetPixels(10), toCabinetPixels(10), toCabinetPixels(3))
      .fill(red ? '#f66751' : '#62aafa')
      .rect(toCabinetPixels(x - 2), toCabinetPixels(y - 2), toCabinetPixels(4), toCabinetPixels(4)).fill(red ? '#ffdfba' : '#d5f1ff');
  }
  caughtShade.visible = policeRed.visible = policeBlue.visible = false;
  const caughtScene = createCaughtCabinetScene();
  ownedTextures.push(caughtScene.texture);
  const slotResultLayer = new Container({ label: 'slot result foreground', eventMode: 'none' });
  const overlays = createCabinetOverlays({
    addButton, addLampGlows, callbacks, menuHero, ownedTextures, symbolTextures: textures.symbols,
  });
  root.addChild(slotResultLayer, caughtShade, policeRed, policeBlue, caughtScene.view, overlays.container);

  let activeCopy = copy;
  let activeHud: CabinetHud | undefined;
  let balanceTextScale = 1;

  function setHud(hud: CabinetHud) {
    activeHud = hud;
    const isPlaying = hud.screen === 'play';
    const showingCashOut = isPlaying && hud.cashOutOpen === true;
    if (!isPlaying || showingCashOut) settingsMenu.dismiss();
    const menuOpen = settingsMenu.isOpen;
    const controlsEnabled = isPlaying && !menuOpen && !showingCashOut;
    const slotWin = controlsEnabled && !hud.caught ? hud.slotWin : undefined;
    slotResultLayer.visible = controlsEnabled && !hud.caught;
    const shadePeak = slotWin?.grade === 'small' ? 0.24 : slotWin?.grade === 'medium' ? 0.34 : 0.49;
    slotBoardShade.alpha = slotWin ? (reducedMotion.matches ? 0.22 : shadePeak)
      * Math.max(0, Math.min(1, (570 - slotWin.age) / 450)) : 0;
    slotBoardShade.visible = slotBoardShade.alpha > 0;
    const slotRimPeak = slotWin?.grade === 'jackpot' ? 1 : slotWin?.grade === 'big' ? 0.82 : slotWin?.grade === 'medium' ? 0.46 : 0.20;
    const slotArrival = controlsEnabled && !hud.caught ? hud.slotJackpotArrival ?? 0 : 0;
    const startRim = slotWin ? Math.max(0, 1 - slotWin.age / 230) * slotRimPeak : 0;
    slotCabinetPulse.alpha = reducedMotion.matches ? 0 : Math.max(startRim, slotArrival * 0.85);
    slotCabinetPulse.visible = slotCabinetPulse.alpha > 0;
    hudLayer.accessibleChildren = !showingCashOut;
    nudgeHit.eventMode = controlsEnabled && nudge ? 'static' : 'none';
    const c = activeCopy;

    cashOut.button.visible = isPlaying && Boolean(callbacks.requestCashOut && c.cashOutAction);
    cashOut.paint(c.cashOutAction ?? '', controlsEnabled && hud.canCashOut === true);
    updateText(balanceName, c.balance, 36);
    const walletText = String(hud.displayBalance ?? hud.balance);
    if (balance.text !== walletText) {
      updateText(balance, walletText, 60);
      balanceTextScale = balance.scale.x;
    }
    const walletPulse = hud.caught ? 0 : Math.max(0, Math.min(hud.walletPulse ?? 0, 1));
    walletLight.alpha = walletPulse;
    walletRays.alpha = walletPulse;
    balance.scale.set(balanceTextScale * (1 + (reducedMotion.matches || hud.largePayout ? 0 : walletPulse * 0.18)));
    balance.style.fill = walletPulse > 0.3 ? '#fff4c9' : '#ffe3a8';
    mittIndicators.visible = isPlaying && hud.keys !== undefined;
    mittSlots.forEach(({ mitt, lit }, index) => {
      lit.visible = index < (hud.keys ?? 0);
      mitt.alpha = lit.visible ? 1 : 0.45;
      mitt.tint = lit.visible ? 0xffffff : 0xbeaa91;
    });
    mittRim.alpha = hud.keyAward ?? 0;
    mittRim.visible = mittRim.alpha > 0;
    payoutLead.visible = isPlaying && !menuOpen && !showingCashOut && !reducedMotion.matches && hud.payoutLead !== undefined;
    if (hud.payoutLead) payoutLead.position.set(hud.payoutLead.x, hud.payoutLead.y);
    const caughtFade = hud.caughtFade ?? 0;
    const caughtProgress = hud.caughtProgress;
    const caughtBeat = caughtProgress === undefined ? 0 : reducedMotion.matches ? 1
      : Math.max(0, Math.min(1, (caughtProgress - 0.13) / 0.3));
    caughtShade.alpha = Math.max(caughtFade * 0.7, caughtBeat * 0.6);
    caughtShade.visible = caughtShade.alpha > 0;
    const policeProgress = hud.policeProgress;
    policeRed.visible = policeBlue.visible = policeProgress !== undefined;
    if (policeProgress !== undefined) {
      const police = policeLampPower(policeProgress, reducedMotion.matches);
      policeRed.alpha = police.red;
      policeBlue.alpha = police.blue;
    }
    const spotlight = caughtScene.update(caughtProgress, reducedMotion.matches);
    const chef = counterBear.chef;
    if (caughtProgress !== undefined) {
      if (chef.parent !== caughtScene.view) caughtScene.view.addChild(chef);
      const framing = 1 - (1 - caughtBeat) ** 3;
      chef.position.set(toCabinetPixels(277 - Math.round(50 * framing)), toCabinetPixels(286 + Math.round(108 * framing)));
      chef.scale.set(ART_SCALE * (1 + 1.14 * framing));
    } else if (chef.parent === caughtScene.view) {
      root.addChildAt(chef, root.getChildIndex(bearMarquee));
      chef.position.set(toCabinetPixels(277), toCabinetPixels(286));
      chef.scale.set(ART_SCALE);
    }
    saveLight.visible = isPlaying && hud.saveWarning === true;

    const open = Math.max(0, Math.min(hud.coverOpen, 1));
    const closingBoard = hud.phase === 'closing';
    const movingBoard = isPlaying && (hud.phase === 'choose' || closingBoard) && open > 0 && open < 1;
    revealLight.visible = movingBoard && caughtFade === 0;
    revealLight.tint = closingBoard ? 0xc48c60 : 0xffffff;
    revealLight.alpha = movingBoard ? (reducedMotion.matches ? 0.37 : Math.sin(Math.PI * open)) : 0;
    revealLight.y = reducedMotion.matches ? y + height - toCabinetPixels(17) : y + (height - toCabinetPixels(17)) * (1 - open);
    const isFeeding = hud.phase === 'feeding';
    const choosing = hud.phase === 'choose';
    const focus = isFeeding || hud.phase === 'closing' || open > 0.24;
    const impact = Math.max(0, Math.min(hud.impact ?? 0, 1));
    const jackpotLight = hud.caught || slotWin?.grade === 'jackpot' ? 0 : hud.jackpotLight ?? 0;
    const idle = isPlaying && !menuOpen && !showingCashOut && !hud.caught && hud.phase === 'idle';
    const waitingForCoins = choosing && open === 1;
    counterBear.update({
      active: controlsEnabled && !hud.caught, idle: idle || waitingForCoins, waitingForCoins,
      spinning: hud.phase === 'spinning', spinTension: hud.spinTension, revealing: hud.phase === 'reveal',
      motionClock: hud.idleMotionMs ?? 0, pairPulse: hud.keyAward ?? 0, still: reducedMotion.matches,
      caughtProgress, spotlight,
    });
    prizeReceipt.update(controlsEnabled && !hud.caught, hud.idleMotionMs ?? 0, reducedMotion.matches);
    trayCartoon.update(hud.idleMotionMs ?? 0, controlsEnabled && !hud.caught, reducedMotion.matches);
    marquee.visible = controlsEnabled && caughtFade === 0 && jackpotLight > 0;
    if (marquee.visible) {
      const chase = (1 - jackpotLight) * 21;
      lamps.forEach((lamp, index) => {
        const pulse = 0.36 + 0.64 * (0.5 + Math.cos((index - chase) * 0.82) * 0.5) ** 2;
        lamp.alpha = reducedMotion.matches ? Math.min(0.62, jackpotLight) : pulse * Math.min(1, jackpotLight * 2.7);
      });
    }
    shutterAssembly.y = -toCabinetPixels(Math.round(open * 179));
    overhangOpening.y = shutterAssembly.y;
    boardOverhangLayer.visible = open > 0;
    cover.visible = open < 1;
    movingIndicator.x = toCabinetPixels(Math.round(114 + (hud.coverPulse ?? 0) * 114));
    const jackpot = !hud.caught && hud.jackpot === true;
    reelBeacons.alpha = jackpot ? 0.24 + impact * 0.76 : 0;
    reelDim.alpha = focus && !jackpot ? 0.22 : 0;
    reelFocus.alpha = hud.reelFocus ?? 0;
    reelFocus.visible = isPlaying && !menuOpen && !showingCashOut && reelFocus.alpha > 0;
    paylines.alpha = focus && !jackpot ? 0.78 : 1;
    tableLight.alpha = open * (0.26 + impact * 0.74);
    chuteLight.alpha = hud.phase === 'reveal' ? 0.53 + impact * 0.45
      : isFeeding ? 0.37 + impact * 0.63
      : open * (0.18 + impact * 0.20);
    const payoutActive = !hud.caught && collectedAmount > 0;
    trayLight.alpha = payoutActive ? 0.37 + impact * 0.59 : 0.13 + open * impact * 0.37;
    catchLight.alpha = payoutActive ? impact : 0;

    const showPusherControls = hud.reserve !== undefined && (choosing || isFeeding || hud.phase === 'closing');
    const reserve = Math.max(0, Math.min(RESERVE_LIMIT, hud.reserve ?? 0));
    const visibleReserve = Math.max(0, Math.min(RESERVE_LIMIT, Math.floor(hud.displayReserve ?? reserve)));
    const restingReserve = Math.min(reserve, visibleReserve);
    const selected = Math.max(0, Math.min(reserve, hud.selectedAmount ?? 0));
    const canSelect = controlsEnabled && showPusherControls && hud.phase !== 'closing' && Boolean(callbacks.selectAmount);
    rack.visible = isPlaying && hud.reserve !== undefined;
    rack.accessibleChildren = canSelect;
    const reserveFraction = [reserve, RESERVE_LIMIT].join('/');
    rack.accessibleTitle = [c.reserve, reserveFraction].filter(Boolean).join(' ');
    pockets.forEach(({ control, recess, coin, release }, index) => {
      const filled = index < visibleReserve;
      const picked = filled && showPusherControls && index < selected;
      const enabled = index < restingReserve && canSelect;
      recess.texture = picked ? selectedSocket : socket;
      coin.visible = filled;
      coin.tint = picked ? 0xffffff : 0xe4cfb1;
      control.enabled = enabled;
      if (!enabled) release();
    });
    pushControls.visible = isPlaying && showPusherControls;
    pushControls.accessibleChildren = controlsEnabled;
    minus.paint('−', canSelect && selected > 1, 'cabinetAmber', `${c.insert ?? ''} −1`);
    plus.paint('+', canSelect && selected < reserve, 'cabinetAmber', `${c.insert ?? ''} +1`);
    const insertLabel = selected > 0 ? `${c.insert ?? ''} ×${selected}` : c.insert ?? '';
    insert.paint(insertLabel, controlsEnabled && showPusherControls && hud.canInsert === true && selected > 0);
    hold.paint(c.hold ?? '', controlsEnabled && showPusherControls && hud.canHold === true);
    controls.visible = isPlaying && !showPusherControls;
    controls.accessibleChildren = controlsEnabled;
    stakeButtons.forEach((button, index) => {
      const stake = STAKES[index]!;
      const cost = walletStake(stake);
      button.paint(String(cost), controlsEnabled && !showPusherControls && hud.canSpin && hud.balance >= cost,
        hud.stake === stake ? 'cabinetAmber' : 'bakeryOlive', `${c.stake} ${cost}`);
    });
    spin.paint(c.spin, controlsEnabled && !showPusherControls && hud.canSpin);

    settingsMenu.paint(c, hud.soundOn, isPlaying, showingCashOut);

    overlays.paint(c, hud, showingCashOut);
  }

  function setCopy(next: CabinetCopy) {
    activeCopy = next;
    prizeReceipt.refreshCopy();
    if (activeHud) setHud(activeHud);
  }

  function setPusher(frontY: number) {
    plate.y = frontY - toCabinetPixels(art.pusher.height);
    const travel = Math.max(0, plate.y + toCabinetPixels(5) - guideOriginY);
    for (const { outer, piston } of guides) {
      outer.visible = piston.visible = travel > 0;
      outer.scale.y = travel * 0.63;
      piston.y = guideOriginY + travel * 0.47;
      piston.scale.y = travel * 0.53;
    }
  }

  let winningLines: readonly number[] = [];
  function setWinLines(indices: readonly number[]) {
    if (indices.length === winningLines.length && indices.every((index, position) => index === winningLines[position])) {
      return;
    }
    winningLines = [...indices];
    paylines.clear();
    reelFocus.clear();
    const winningCells = new Set(indices.flatMap((index) => SLOT_LINES[index]?.map((row, col) => row * 3 + col) ?? []));
    if (winningCells.size > 0) {
      cabinetLayout.reelCenters.forEach((row, rowIndex) => row.forEach((cell, col) => {
        if (winningCells.has(rowIndex * 3 + col)) {
          const left = cell.x - toCabinetPixels(41);
          const top = cell.y - toCabinetPixels(22);
          reelFocus.chamferRect(left, top, toCabinetPixels(82), toCabinetPixels(44), toCabinetPixels(5))
            .fill({ color: '#9d622b', alpha: 0.11 })
            .stroke({ color: '#ba8549', width: toCabinetPixels(2), alpha: 0.90 })
            .rect(left + toCabinetPixels(7), top + toCabinetPixels(1), toCabinetPixels(68), toCabinetPixels(1))
            .fill({ color: '#ffce82', alpha: 0.7 });
        } else {
          reelFocus.rect(cell.x - toCabinetPixels(46), cell.y - toCabinetPixels(28), toCabinetPixels(92), toCabinetPixels(56))
            .fill({ color: '#24160e', alpha: 0.68 });
        }
      }));
    }
    for (const index of indices) {
      const row = SLOT_LINES[index];
      if (!row) continue;
      const cells = row.map((rowIndex, col) => cabinetLayout.reelCenters[rowIndex]![col]!);
      for (let i = 0; i < cells.length - 1; i++) {
        const from = cells[i]!;
        const to = cells[i + 1]!;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        paylines.moveTo(from.x + dx * 0.40, from.y + dy * 0.40)
          .lineTo(from.x + dx * 0.60, from.y + dy * 0.60)
          .stroke({ width: toCabinetPixels(2), color: '#d29b56', alpha: 0.85 });
      }
    }
  }

  function destroyTextures() {
    counterBear.destroyTextures();
    for (const texture of ownedTextures) texture.destroy(true);
  }

  function updateShelfLights(clock: number | undefined, jackpotArrival: number,
    trayAge: number, prizeAge: number, premiumPrizeAge: number, still: boolean) {
    const win = clock === undefined ? undefined : cabinetWin;
    const age = win && clock !== undefined ? clock - win.at : Infinity;
    const winningSymbols = win?.symbols ?? [];
    const hasMatchingPastry = winningSymbols.some(symbol => shelfPastries.some(item => item.symbol === symbol));
    const arrival = jackpotArrival * (still ? 0.68 : 1);
    const bayPower = shelfPastries.map(({ symbol, light, pastry }, index) => {
      const match = hasMatchingPastry ? winningSymbols.indexOf(symbol) : index === 1 ? 0 : -1;
      const motion = shelfPastryCue(win?.grade ?? 'small', age, index, match, still);
      const power = Math.max(motion.light, arrival);
      light.alpha = power;
      light.visible = power > 0;
      pastry.y = toCabinetPixels(29 - motion.lift);
      pastry.scale.set(shelfPastryScale * motion.scale);
      return power;
    });

    const glass = shelfGlassCue(win?.grade ?? 'small', age, still);
    shelfGold.alpha = Math.max(glass.gold, arrival);
    shelfGold.visible = shelfGold.alpha > 0;
    shelfGlass.alpha = glass.sweep;
    shelfGlass.visible = glass.sweep > 0;
    if (shelfGlass.visible) shelfGlass.x = toCabinetPixels(Math.round(99 + glass.progress * 146));

    const { prize, tray } = shelfTrimCue(trayAge, prizeAge, premiumPrizeAge, still);
    flowerLight.alpha = prize;
    flowerLight.visible = prize > 0;
    basketLight.alpha = Math.max(tray, prize);
    basketLight.visible = basketLight.alpha > 0;
    const trimPower = Math.max(glass.gold * 0.72, prize * 0.8, tray * 0.66);
    return bayPower.map(power => Math.max(power, trimPower));
  }

  function updateAmbientLights(deltaMS: number) {
    const still = reducedMotion.matches;
    const rewardHud = slotResultLayer.visible ? activeHud : undefined;
    const rewardClock = rewardHud?.idleMotionMs;
    const cue = {
      win: rewardHud?.slotWin ?? (cabinetWin?.preview && rewardClock !== undefined
        ? { grade: cabinetWin.grade, age: rewardClock - cabinetWin.at, fade: 1, lineBeatMs: 0 } : undefined),
      jackpotArrival: rewardHud?.slotJackpotArrival ?? 0,
      trayAge: rewardClock === undefined ? Infinity : rewardClock - trayLampAt,
      prizeAge: rewardClock === undefined ? Infinity : rewardClock - shelfPrizeAt,
      premiumPrizeAge: rewardClock === undefined ? Infinity : rewardClock - premiumPrizeAt,
      still,
    };
    const shelfLampPower = updateShelfLights(rewardClock, cue.jackpotArrival, cue.trayAge, cue.prizeAge, cue.premiumPrizeAge, still);
    const outerCue = {
      win: rewardClock === undefined || !cabinetWin ? undefined : { grade: cabinetWin.grade, age: rewardClock - cabinetWin.at },
      trayAge: rewardClock === undefined ? Infinity : rewardClock - lastTrayLandingAt,
      prizeAge: cue.prizeAge,
      majorRewardAge: rewardClock === undefined ? Infinity : rewardClock - Math.max(premiumPrizeAt, largeTrayAwardAt),
      jackpotArrivalAge: rewardClock === undefined ? Infinity : rewardClock - outerJackpotArrivalAt,
      still,
    };
    for (const [index, lamp] of rewardLamps.entries()) {
      const { location } = lamp;
      const footer = location.row >= ART_HEIGHT;
      const outer = !footer && !location.badge;
      const power = outer ? outerCabinetLampPower(location, outerCue)
        : Math.max(cabinetLampPower(location, cue), footer ? shelfLampPower[index] ?? 0 : 0);
      if (power === lamp.power) continue;
      lamp.power = power;
      const intensity = Math.min(1, power);
      const spread = Math.max(0, power - 1) / (OUTER_LAMP_BOOST - 1);
      lamp.halo.alpha = 0.08 + 0.92 * intensity;
      lamp.halo.scale.set(ART_SCALE * (still ? (outer ? 1.6 : 1) : 0.85 + intensity * 1.05 + spread));
      lamp.face.visible = power > 0.05;
      lamp.face.alpha = Math.min(1, power * 1.35);
      lamp.face.scale.set(ART_SCALE * (still ? 1 : 0.86 + intensity * 0.52));
    }
    overlays.updateMenuLights(deltaMS, still);
  }

  return {
    root, nudgeHit, reelLayer, reelCelebrationLayer, slotResultLayer, coinLayer, boardOverhangLayer, pusherLayer, effectsLayer, fallingLayer,
    trayDepositLayer, reserveFlightLayer,
    setHud, setCopy, setPusher, setWinLines, setCollectedCoins,
    isSettingsOpen: () => settingsMenu.isOpen, closeSettings: settingsMenu.close, reactCounterBear: counterBear.react,
    showPrizeReceipt, showTrayCoinLandings, showTrayPrizeImpact: trayCartoon.showPrize,
    showWinLights, showOuterJackpotArrival, showLargeTrayAward,
    textures, layout: cabinetLayout, destroyTextures, updateAmbientLights, ...rackEffects,
  };
}
