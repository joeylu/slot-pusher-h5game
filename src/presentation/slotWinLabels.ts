import { Container, Graphics, Text } from 'pixi.js';
import { translate } from '../services/localization';
import { SLOT_LINES } from '../game/rules/slotMath';

type Point = Readonly<{ x: number; y: number }>;
export type SlotWinLine = { points: readonly Point[]; multiplier: number };

export function createSlotWinLabels(parent: Container) {
  const layer = new Container({ label: 'winning line multipliers', eventMode: 'none', visible: false });
  const badges = SLOT_LINES.map(() => {
    const view = new Container({ visible: false });
    const plate = new Graphics();
    const text = new Text({
      style: { fontFamily: ['Consolas', 'monospace'], fontSize: 39, fontWeight: '900', fill: '#fff0bd' },
    });
    text.anchor.set(0.5);
    text.y = -2;
    view.addChild(plate, text);
    layer.addChild(view);
    return { view, plate, text, y: 0 };
  });
  parent.addChild(layer);

  function show(lines: readonly SlotWinLine[], color: number, core: number) {
    const usedRows = new Map<number, number>();
    badges.forEach((badge, index) => {
      const line = lines[index];
      badge.view.visible = false;
      if (!line) return;
      const end = line.points[line.points.length - 1]!;
      const lane = usedRows.get(end.y) ?? 0;
      usedRows.set(end.y, lane + 1);
      badge.y = end.y + 48 - lane * 45;
      badge.view.position.set(end.x + 95, badge.y);
      badge.text.text = translate('game:slot.winMultiplier', { multiplier: line.multiplier });
      badge.plate.clear()
        .chamferRect(-48, -21, 96, 46, 8).fill('#281910')
        .chamferRect(-45, -21, 90, 40, 7).fill(color)
        .chamferRect(-41, -18, 82, 33, 5).fill('#523321')
        .rect(-30, -19, 60, 2).fill(core);
    });
    layer.visible = true;
  }

  function draw(lineCount: number, age: number, lineBeat: number, fade: number, still: boolean) {
    for (let index = 0; index < Math.min(lineCount, badges.length); index++) {
      const badge = badges[index]!;
      const elapsed = age - index * lineBeat - 116;
      const entrance = Math.max(0, Math.min(1, elapsed / 145));
      badge.view.visible = still || elapsed >= 0;
      badge.view.alpha = fade * (still ? 1 : Math.min(1, 0.35 + entrance * 3));
      const bounce = still ? 0 : Math.sin(entrance * Math.PI) * (1 - entrance);
      badge.view.y = badge.y - Math.round(18 * bounce);
      badge.view.scale.set(1 + bounce * 0.3);
    }
  }

  return {
    show, draw,
    clear() { layer.visible = false; },
    destroy() { layer.destroy({ children: true }); },
  };
}
