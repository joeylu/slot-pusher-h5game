import { FancyButton } from '@pixi/ui';
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';
import { getBearBakerySettlementArt } from '../../assets/pixel/bearBakerySettlementAtlas';
import { getLocale, translate } from '../../services/localization';
import { createBustedResultStamp, createBustedTicketButton, createBustedTicketFrame, createBustedTicketOfficer } from './bustedResultArt';
import { createSettlementFrame, drawSettlementMetric, drawSettlementTitleAccent, SETTLEMENT_HEIGHT, SETTLEMENT_WIDTH } from './bearBakerySettlementArt';
import type { ResultMetric, ResultPanelModel } from './resultPanel';

export type ResultPanelSkinSoundEvent = 'restart' | 'hover' | 'press'
  | 'busted-result' | 'result-cash' | 'result-empty';
export type ResultPanelSkinSoundHandler = (event: ResultPanelSkinSoundEvent) => void;

export type ResultPanelMotion = {
  to(target: Container, props: { alpha?: number; scale?: number }, durationMs?: number): void;
};

export type ResultPanelSkinOptions = {
  width: number;
  height: number;
  model: ResultPanelModel;
  playSound?: ResultPanelSkinSoundHandler;
  motion: ResultPanelMotion;
};

export type ResultPanelSkin = {
  view: Container;
  restartButton: FancyButton;
  metricViews: Container[];
  setRestartState(enabled: boolean): void;
};

export function createResultPanelSkin(options: ResultPanelSkinOptions): ResultPanelSkin {
  const { width, height, model, playSound, motion } = options;
  const busted = model.resultState === 'game_over' && model.variant === 'busted';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = new Container({ label: 'geminants-result-panel' });
  const safeWidth = Math.max(320, width);
  const safeHeight = Math.max(480, height);
  const addedRows = 86 * Math.max(0, model.metrics.length - 1);
  const panelHeight = SETTLEMENT_HEIGHT + addedRows;
  const panelScale = Math.min(900 / SETTLEMENT_WIDTH, safeWidth * 0.88 / SETTLEMENT_WIDTH, (safeHeight - 38) / panelHeight);
  const panel = new Container({ label: busted ? 'bear bakery citation ticket' : 'bear bakery result card' });
  panel.scale.set(panelScale);
  panel.position.set((safeWidth - SETTLEMENT_WIDTH * panelScale) / 2, (safeHeight - panelHeight * panelScale) / 2);

  const backdrop = new Graphics().rect(0, 0, safeWidth, safeHeight)
    .fill({ color: busted ? '#34160e' : '#22140c', alpha: busted ? 0.84 : 0.70 });
  backdrop.eventMode = 'static';
  panel.addChild(busted
    ? createBustedTicketFrame(SETTLEMENT_WIDTH, panelHeight, 390 + addedRows)
    : createSettlementFrame(panelHeight, 258 + addedRows));
  root.addChild(backdrop, panel);

  if (busted) {
    addBustedHeader(panel, motion, reducedMotion);
  } else {
    const title = new Text({
      text: translate(model.resultState === 'game_complete' ? 'game:cashout.complete' : 'game:slot.finalTitle'),
      style: { fill: bakeryInk.cream, fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'], fontSize: 48, fontWeight: '900' },
    });
    title.anchor.set(0.5);
    title.position.set(SETTLEMENT_WIDTH / 2, 127);
    if (title.width > 252) title.scale.set(252 / title.width);
    panel.addChild(drawSettlementTitleAccent(127), title);
  }

  const metricViews = model.metrics.map((metric, index) => {
    const row = createResultMetricRow(metric, model, busted ? 68 : 80, busted);
    row.position.set(101, (busted ? 239 : 176) + index * 86);
    return row;
  });

  const restartButton = createResultButton(translate('system:result.restart'), reducedMotion ? undefined : motion, playSound, busted);
  restartButton.position.set(SETTLEMENT_WIDTH / 2, (busted ? 446 : 428) + addedRows);
  panel.addChild(...metricViews, restartButton);
  if (!reducedMotion) {
    root.alpha = 0;
    motion.to(root, { alpha: 1 }, 160);
  }
  playSound?.(busted ? 'busted-result' : model.resultState === 'game_complete' ? 'result-cash' : 'result-empty');

  return {
    view: root,
    restartButton,
    metricViews,
    setRestartState(enabled) {
      restartButton.enabled = enabled;
      restartButton.alpha = enabled ? 1 : 0.62;
    },
  };
}

function addBustedHeader(panel: Container, motion: ResultPanelMotion, reducedMotion: boolean): void {
  const officer = createBustedTicketOfficer();
  officer.position.set(136, 130);
  const ticketTitle = new Text({
    text: translate('game:slot.caughtTicket'),
    style: { fill: '#612d28', fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'], fontSize: 40, fontWeight: '900' },
  });
  ticketTitle.anchor.set(0.5);
  ticketTitle.position.set(348, 96);
  if (ticketTitle.width > 303) ticketTitle.scale.set(303 / ticketTitle.width);
  const stamp = createBustedResultStamp(translate('game:slot.busted'), 362);
  stamp.rotation = -0.13;
  stamp.position.set(346, 172);
  const separator = new Graphics({ eventMode: 'none' })
    .rect(95, 221, 415, 3).fill('#a96a54');
  panel.addChild(officer, ticketTitle, separator, stamp);

  if (!reducedMotion) {
    const restingScale = stamp.scale.x;
    stamp.scale.set(restingScale * 1.42);
    stamp.alpha = 0.12;
    motion.to(stamp, { alpha: 1, scale: restingScale }, 190);
  }
}

function createResultMetricRow(metric: ResultMetric, model: ResultPanelModel, height: number, busted: boolean): Container {
  const row = new Container();
  const label = new Text({
    text: translate(metric.label),
    style: { fill: '#301c10', fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'], fontSize: 35, fontWeight: '900' },
  });
  label.anchor.set(0.5);
  label.position.set(83, height / 2 - 1);
  if (label.width > 115) label.scale.set(115 / label.width);
  const value = new Text({
    text: formatGeminantsResultMetric(metric, model),
    style: { fill: busted ? '#682d26' : '#f9d89e', fontFamily: ['Consolas', 'Microsoft YaHei', 'monospace'], fontSize: 58, fontWeight: '800' },
  });
  value.anchor.set(0.5);
  value.position.set(274, height / 2);
  if (value.width > 209) value.scale.set(209 / value.width);
  const backing = busted
    ? new Graphics({ eventMode: 'none' })
      .chamferRect(0, 0, 403, height, 7).fill('#a9694b')
      .chamferRect(2, 2, 399, height - 4, 6).fill('#f4d9ab')
      .rect(8, 8, 143, height - 16).fill('#dab18a')
      .rect(154, 8, 2, height - 16).fill('#ba8261')
    : drawSettlementMetric(403, height, 141);
  row.addChild(backing, label, value);
  return row;
}

function formatGeminantsResultMetric(metric: ResultMetric, model: ResultPanelModel): string {
  if (metric.kind === 'completion') {
    return model.resultState === 'game_complete' ? translate('system:result.complete') : translate('system:result.incomplete');
  }
  if (metric.value === null) {
    throw new Error('Declared score and time result metrics require a finite value.');
  }
  const number = Number.isInteger(metric.value)
    ? metric.value.toLocaleString(getLocale())
    : metric.value.toLocaleString(getLocale(), { maximumFractionDigits: 2 });
  return metric.unit ? `${number} ${translate(metric.unit)}` : number;
}

function createResultButton(label: string, motion: ResultPanelMotion | undefined,
  playSound: ResultPanelSkinSoundHandler | undefined, busted: boolean): FancyButton {
  const createView = (tint: number) => busted
    ? createBustedTicketButton(tint)
    : new Sprite({ texture: getBearBakerySettlementArt().amberButton, tint });
  const button = new FancyButton({
    defaultView: createView(0xffffff),
    hoverView: createView(0xfff3da),
    pressedView: createView(0xdfb078),
    disabledView: createView(0xb79a7c),
    text: new Text({ text: label, style: { fill: busted ? '#fff0ce' : '#301b0e', fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'], fontSize: 36, fontWeight: '900' } }),
    anchor: 0.5,
    padding: 14,
  });
  button.onHover.connect(() => {
    motion?.to(button, { scale: 1.03 }, 80);
    playSound?.('hover');
  });
  button.onOut.connect(() => motion?.to(button, { scale: 1 }, 80));
  button.onDown.connect(() => {
    motion?.to(button, { scale: 0.97 }, 70);
    playSound?.('press');
  });
  button.onUp.connect(() => motion?.to(button, { scale: 1.03 }, 70));
  button.onUpOut.connect(() => motion?.to(button, { scale: 1 }, 70));
  return button;
}
