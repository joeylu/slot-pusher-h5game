import { Container, Graphics, Rectangle, Sprite, type Texture } from 'pixi.js';
import { createBearBakeryMenuFrame, createBearBakeryMenuIllustrationTrim } from '../../assets/pixel/bearBakeryMenuArt';
import { createBearBakeryPaytableFrame, createBearBakeryPaytableRow } from '../../assets/pixel/bearBakeryPaytableArt';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';
import { getBearBakerySettlementArt } from '../../assets/pixel/bearBakerySettlementAtlas';
import { ART_SCALE } from '../../assets/pixel/cabinetArt';
import { createWordmarkTexture } from '../../assets/pixel/cabinetWordmark';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../../config/layout';
import { SLOT_PAYTABLE, type SlotSymbol } from '../../game/rules/slotMath';
import { createBakeryBearBadge } from './bearBakeryPanelArt';
import { createSettlementFrame, drawSettlementMetric, drawSettlementTitleAccent, SETTLEMENT_HEIGHT, SETTLEMENT_WIDTH } from '../panels/bearBakerySettlementArt';
import type { createCabinetButtonFactory } from './cabinetButtons';
import { artSprite, label, updateText } from './cabinetDisplayObjects';
import { cabinetHeightScale, toCabinetPixels } from './cabinetGeometry';
import type { CabinetCallbacks, CabinetCopy, CabinetHud } from './cabinetModel';

interface CabinetOverlayOptions {
  addButton: ReturnType<typeof createCabinetButtonFactory>;
  addLampGlows: (parent: Container, positions: readonly { x: number; y: number }[]) => Sprite[];
  callbacks: Pick<CabinetCallbacks, 'newGame' | 'continueGame' | 'showRules' | 'closeRules' | 'cancelCashOut' | 'confirmCashOut'>;
  menuHero: Texture;
  ownedTextures: Texture[];
  symbolTextures: Readonly<Record<SlotSymbol, Texture>>;
}

export function createCabinetOverlays({
  addButton, addLampGlows, callbacks, menuHero, ownedTextures, symbolTextures,
}: CabinetOverlayOptions) {
  const modal = new Container({ label: 'cabinet modal' });
  modal.scale.y = 1 / cabinetHeightScale;
  modal.hitArea = new Rectangle(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT);
  modal.eventMode = 'static';
  const modalShade = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: '#20110a', alpha: 0.72 });
  const rulesShade = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: '#160e08', alpha: 0.64 });
  const cashOutShade = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: '#22140c', alpha: 0.70 });
  modal.addChild(modalShade, rulesShade, cashOutShade);

  function addWordmark(parent: Container, x: number, y: number, size: number, maxWidth: number) {
    const fallback = label(x, y, size, '#ffdb91', { weight: '900', spacing: 2 });
    fallback.style.stroke = { color: '#57301c', width: toCabinetPixels(1.5) };
    const wordmark = new Sprite();
    wordmark.anchor.set(0.5);
    wordmark.position.set(toCabinetPixels(x), toCabinetPixels(y));
    wordmark.scale.set(ART_SCALE);
    parent.addChild(fallback, wordmark);

    const rendered = new Map<string, Texture | undefined>();
    return (value: string) => {
      if (!rendered.has(value)) {
        const texture = createWordmarkTexture(value, maxWidth);
        if (texture) ownedTextures.push(texture);
        rendered.set(value, texture);
      }
      const texture = rendered.get(value);
      wordmark.visible = Boolean(texture);
      fallback.visible = !texture;
      if (texture) wordmark.texture = texture;
      else updateText(fallback, value, maxWidth);
    };
  }

  const startPanel = new Container();
  const rulesPanel = new Container();
  const cashOutPanel = new Container({ label: 'cash out confirmation' });
  modal.addChild(startPanel, rulesPanel, cashOutPanel);
  const startMetal = createBearBakeryMenuFrame();
  const startIllustrationTrim = createBearBakeryMenuIllustrationTrim();
  const rulesFrame = createBearBakeryPaytableFrame();
  const rulesRow = createBearBakeryPaytableRow();
  ownedTextures.push(startMetal, startIllustrationTrim, rulesFrame, rulesRow);
  startPanel.addChild(artSprite(startMetal, 35, 161));
  const rulesBadgeRim = new Graphics()
    .ellipse(toCabinetPixels(180), toCabinetPixels(113), toCabinetPixels(29), toCabinetPixels(20)).fill('#29170e')
    .ellipse(toCabinetPixels(180), toCabinetPixels(112), toCabinetPixels(27), toCabinetPixels(18)).fill('#ce8b65')
    .ellipse(toCabinetPixels(180), toCabinetPixels(113), toCabinetPixels(24), toCabinetPixels(15)).fill('#824932');
  const rulesBadge = createBakeryBearBadge();
  rulesBadge.position.set(toCabinetPixels(180), toCabinetPixels(112));
  rulesBadge.scale.set(2.1);
  rulesPanel.addChild(artSprite(rulesFrame, 40, 100), rulesBadgeRim, rulesBadge);
  const settlementArt = getBearBakerySettlementArt();
  const settlementScale = DESIGN_WIDTH * 0.88 / SETTLEMENT_WIDTH;
  const settlementDecor = new Container({
    x: (DESIGN_WIDTH - SETTLEMENT_WIDTH * settlementScale) / 2,
    y: (DESIGN_HEIGHT - SETTLEMENT_HEIGHT * settlementScale) / 2,
    eventMode: 'none',
  });
  settlementDecor.scale.set(settlementScale);
  const cashOutPlate = drawSettlementMetric(318, 84, 0);
  cashOutPlate.position.set(144, 169);
  const cashOutCoin = new Sprite({ texture: settlementArt.coin, x: 218, y: 211, anchor: 0.5 });
  settlementDecor.addChild(createSettlementFrame(SETTLEMENT_HEIGHT, 258), drawSettlementTitleAccent(127), cashOutPlate, cashOutCoin);
  cashOutPanel.addChild(settlementDecor);

  const settlementX = (x: number) => (settlementDecor.x + x * settlementScale) / ART_SCALE;
  const settlementY = (y: number) => (settlementDecor.y + y * settlementScale) / ART_SCALE;
  const settlementSize = (length: number) => length * settlementScale / ART_SCALE;
  const cashOutTitle = label(settlementX(SETTLEMENT_WIDTH / 2), settlementY(127), settlementSize(48), bakeryInk.cream, { weight: '900' });
  const cashOutAmount = label(settlementX(355), settlementY(211), settlementSize(58), '#f9d89e', { weight: '900', font: ['Consolas', 'monospace'] });
  cashOutPanel.addChild(cashOutTitle, cashOutAmount);
  const cancelCashOut = addButton(cashOutPanel, settlementX(77), settlementY(385), settlementSize(218), settlementSize(84),
    settlementSize(36), 'bakeryAmber', () => callbacks.cancelCashOut?.(), undefined, settlementArt.amberButton);
  const confirmCashOut = addButton(cashOutPanel, settlementX(309), settlementY(385), settlementSize(218), settlementSize(84),
    settlementSize(36), 'bakeryCopper', () => callbacks.confirmCashOut?.(), undefined, settlementArt.copperButton);

  const bakeryFront = artSprite(menuHero, 54, 190);
  bakeryFront.scale.set(toCabinetPixels(252) / menuHero.width);
  const startBadge = createBakeryBearBadge();
  startBadge.position.set(toCabinetPixels(180), toCabinetPixels(169));
  startBadge.scale.set(ART_SCALE * 1.05);
  startPanel.addChild(bakeryFront, artSprite(startIllustrationTrim, 47, 184), startBadge);
  const menuLights = addLampGlows(startPanel, [
    ...[108, 135, 225, 252].map((x) => ({ x, y: 173 })),
    ...[43, 317].flatMap((x) => [268, 328, 395].map((y) => ({ x, y }))),
    ...[150, 180, 210].map((x) => ({ x, y: 482 })),
  ]);
  const showStartTitle = addWordmark(startPanel, 180, 333, 27, 136);
  const continueSavedGame = addButton(startPanel, 81, 352, 198, 43, 22, 'menuAmber', callbacks.continueGame);
  const newGame = addButton(startPanel, 81, 395, 198, 43, 22, 'menuAmber', callbacks.newGame);
  const startRules = addButton(startPanel, 122, 441, 116, 36, 15, 'menuCopper', callbacks.showRules);
  const rulesTitle = label(180, 145, 23, '#ffe2aa', { weight: '900', spacing: 1 });
  rulesPanel.addChild(rulesTitle);
  const paySymbols = (Object.keys(SLOT_PAYTABLE) as SlotSymbol[]).sort((a, b) => SLOT_PAYTABLE[b] - SLOT_PAYTABLE[a]);
  for (const [index, symbol] of paySymbols.entries()) {
    const rowY = 170 + Math.round(index * 42.5);
    rulesPanel.addChild(artSprite(rulesRow, 58, rowY));
    for (const symbolX of [97, 148, 199]) {
      const stamp = artSprite(symbolTextures[symbol], symbolX, rowY + 20);
      stamp.anchor.set(0.5);
      stamp.scale.set(ART_SCALE * 0.94);
      rulesPanel.addChild(stamp);
    }
    const rate = label(265, rowY + 20, 23, '#ffe2aa', { weight: '900' });
    updateText(rate, `×${SLOT_PAYTABLE[symbol]}`, 53);
    rulesPanel.addChild(rate);
  }
  const closeRules = addButton(rulesPanel, 117, 482, 126, 40, 20, 'paytableGold', callbacks.closeRules);

  let lampTime = 0;

  function paint(copy: CabinetCopy, hud: CabinetHud, showingCashOut: boolean) {
    const isPlaying = hud.screen === 'play';
    const showingRules = hud.screen === 'rules';
    const isEmpty = hud.screen === 'empty';
    modal.visible = !isPlaying || showingCashOut;
    modalShade.visible = !showingRules && !showingCashOut;
    rulesShade.visible = showingRules;
    cashOutShade.visible = showingCashOut;
    cashOutPanel.visible = showingCashOut;
    if (showingCashOut) {
      updateText(cashOutTitle, copy.cashOutTitle ?? '', settlementSize(252));
      updateText(cashOutAmount, String(hud.balance), settlementSize(172));
    }
    const confirmEnabled = showingCashOut && hud.canCashOut === true;
    cancelCashOut.paint(copy.cashOutCancel ?? '', confirmEnabled && Boolean(callbacks.cancelCashOut));
    confirmCashOut.paint(copy.cashOutConfirm ?? '', confirmEnabled && Boolean(callbacks.confirmCashOut));
    rulesPanel.visible = showingRules;
    startPanel.visible = !showingRules && !isPlaying;
    const canContinueSavedGame = hud.canContinue && !isEmpty;
    continueSavedGame.button.visible = canContinueSavedGame;
    continueSavedGame.paint(copy.continueGame, startPanel.visible && canContinueSavedGame);
    newGame.button.y = toCabinetPixels(canContinueSavedGame ? 395 : 368);
    newGame.paint(copy.newGame, startPanel.visible, canContinueSavedGame ? 'menuOlive' : 'menuAmber');
    startRules.paint(copy.rules, startPanel.visible);
    showStartTitle(isEmpty ? copy.emptyTitle : copy.title);
    updateText(rulesTitle, copy.rules, 119);
    closeRules.paint(copy.closeRules, showingRules);
  }

  function updateMenuLights(deltaMS: number, still: boolean) {
    if (startPanel.visible) {
      lampTime = (lampTime + deltaMS) % 6400;
      const phase = lampTime * Math.PI / 3200;
      menuLights.forEach((light, index) => {
        const base = still ? 0.60 : 0.60 + 0.14 * Math.sin(phase + index * 0.52);
        light.alpha = index < 4 ? Math.min(1, base + 0.18) : base * 0.76;
      });
    }
  }

  return { container: modal, paint, updateMenuLights };
}
