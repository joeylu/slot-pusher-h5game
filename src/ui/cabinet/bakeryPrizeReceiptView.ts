import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { createBearBakeryPrizes } from '../../assets/pixel/bearBakeryPusherArt';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';
import { ART_SCALE } from '../../assets/pixel/cabinetArt';
import { TRAY_PRIZE_RECEIPT_DELAY } from '../../presentation/trayCoinCartoon';
import { getLocale, translate } from '../../services/localization';

type PrizeTextures = ReturnType<typeof createBearBakeryPrizes>;
export type PrizeReceiptRow = { item: keyof PrizeTextures | 'mittPair'; amount: number };
type Receipt = { rows: PrizeReceiptRow[]; lastContactAt: number };

const nameKey: Record<PrizeReceiptRow['item'], string> = {
  chip: 'game:slot.prizeChip',
  ball: 'game:slot.prizeBall',
  tower: 'game:slot.prizeTower',
  premiumTower: 'game:slot.prizePremiumTower',
  key: 'game:slot.prizeMitt',
  mittPair: 'game:slot.prizeMittPair',
};

const width = 222;
const rowHeight = 43;
const maxRows = 3;
const groupWindowMs = 290;
const settleY = 451;
const entranceMs = 170;
const fadeMs = 180;

function lifetime(receipt: Receipt) {
  return receipt.rows.some(row => row.item === 'premiumTower') ? 1710 : 1240;
}

function makeText(size: number, fill: string) {
  const text = new Text({
    text: '', roundPixels: true,
    style: { fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'], fontSize: size, fontWeight: '900', fill },
  });
  text.anchor.set(0, 0.5);
  return text;
}

export function createBakeryPrizeReceiptView(prizes: PrizeTextures, walletCoin: Texture) {
  const view = new Container({
    label: 'prize exchange receipt', eventMode: 'none', visible: false, x: (180 - width / 2) * ART_SCALE,
  });
  view.scale.set(ART_SCALE);
  const frame = new Graphics();
  const rowViews = Array.from({ length: maxRows }, () => {
    const row = new Container();
    const icon = new Sprite({ texture: prizes.chip, x: 35, y: 21, anchor: 0.5, roundPixels: true });
    const name = makeText(14, bakeryInk.cream);
    name.position.set(69, 12);
    const coin = new Sprite({ texture: walletCoin, x: 77, y: 30, anchor: 0.5, roundPixels: true });
    coin.setSize(14, 14);
    const value = makeText(23, '#ffd276');
    value.position.set(90, 30);
    row.addChild(icon, name, coin, value);
    return { row, icon, name, coin, value };
  });
  view.addChild(frame, ...rowViews.map(({ row }) => row));

  const incoming: Array<{ rows: readonly PrizeReceiptRow[]; contactedAt: number; readyAt: number }> = [];
  const pending: Receipt[] = [];
  let live: Receipt | undefined;
  let shownAt = 0;
  let rendered: Receipt | undefined;
  let renderedCount = 0;

  function redraw(receipt: Receipt) {
    const top = -(receipt.rows.length * rowHeight + 14);
    const premium = receipt.rows.some(row => row.item === 'premiumTower');
    const middle = width / 2;
    frame.clear()
      .chamferRect(-1, top + 3, width + 2, -top, 9).fill({ color: bakeryInk.shadow, alpha: 0.85 })
      .poly([middle - 13, -4, middle + 13, -4, middle, 9]).fill(bakeryInk.shadow)
      .chamferRect(0, top, width, -top, 9).fill(bakeryInk.shadow)
      .chamferRect(2, top + 2, width - 4, -top - 4, 7).fill(premium ? '#ad7043' : bakeryInk.olive)
      .chamferRect(5, top + 4, width - 10, -top - 8, 6).fill(premium ? '#ffd687' : '#c3a273')
      .chamferRect(7, top + 6, width - 14, -top - 12, 5).fill('#3b281c')
      .poly([middle - 9, -3, middle + 9, -3, middle, 6]).fill(premium ? '#ad7043' : bakeryInk.olive)
      .rect(15, top + 3, width - 30, 1).fill(premium ? '#fff0bf' : '#e0be8a');

    const numberFormat = new Intl.NumberFormat(getLocale());
    rowViews.forEach(({ row, icon, name, coin, value }, index) => {
      const entry = receipt.rows[index];
      row.visible = !!entry;
      if (!entry) return;
      row.y = top + 7 + index * rowHeight;
      if (index > 0) frame.rect(18, row.y, width - 36, 1).fill('#80583a');
      frame.chamferRect(14, row.y + 3, 42, 36, 5).fill('#251910')
        .chamferRect(16, row.y + 5, 38, 32, 4).fill('#503928');
      const texture = prizes[entry.item === 'mittPair' ? 'key' : entry.item];
      icon.texture = texture;
      icon.scale.set(Math.min(35 / texture.width, 30 / texture.height));
      name.text = translate(nameKey[entry.item]);
      name.scale.set(1);
      if (name.width > width - 82) name.scale.set((width - 82) / name.width);
      coin.visible = entry.amount > 0;
      value.x = coin.visible ? 90 : 69;
      value.text = coin.visible ? `+${numberFormat.format(entry.amount)}` : '1/2';
      value.scale.set(1);
      if (value.width > width - value.x - 14) value.scale.set((width - value.x - 14) / value.width);
    });
    rendered = receipt;
    renderedCount = receipt.rows.length;
  }

  function show(rows: readonly PrizeReceiptRow[], clock: number) {
    const kind = rows.some(row => row.item === 'premiumTower') ? 'premiumTower'
      : rows.some(row => row.item === 'tower') ? 'tower' : 'prize';
    incoming.push({ rows, contactedAt: clock, readyAt: clock + TRAY_PRIZE_RECEIPT_DELAY[kind] });
  }

  function update(active: boolean, clock: number, still: boolean) {
    let tail = pending[pending.length - 1] ?? live;
    while (incoming[0] && incoming[0].readyAt <= clock) {
      const { rows, contactedAt } = incoming.shift()!;
      for (const row of rows) {
        if (!tail || tail.rows.length >= maxRows || contactedAt - tail.lastContactAt > groupWindowMs) {
          tail = { rows: [], lastContactAt: contactedAt };
          pending.push(tail);
        }
        tail.rows.push(row);
        tail.lastContactAt = contactedAt;
      }
    }
    if (!active) {
      view.visible = false;
      return;
    }

    if (live && clock - Math.max(shownAt, live.lastContactAt) >= lifetime(live)) live = undefined;
    if (!live) {
      live = pending.shift();
      shownAt = clock;
    }
    view.visible = live !== undefined;
    if (!live) return;
    if (rendered !== live || renderedCount !== live.rows.length) redraw(live);

    const enter = Math.min(1, (clock - shownAt) / entranceMs);
    const remaining = lifetime(live) - (clock - Math.max(shownAt, live.lastContactAt));
    const leave = Math.min(1, remaining / fadeMs);
    view.alpha = still ? 1 : Math.min(1, enter * 2.5 + 0.4) * leave;
    const offset = still ? 0 : Math.round(13 * (1 - enter) ** 3 + 4 * (1 - leave));
    view.y = (settleY + offset) * ART_SCALE;
  }

  function refreshCopy() {
    rendered = undefined;
  }

  return { view, show, update, refreshCopy };
}
