import { Graphics, type Container } from 'pixi.js';

type Point = Readonly<{ x: number; y: number }>;
type Kind = 'hatch' | 'landing' | 'followLanding' | 'plate' | 'rail' | 'railScrape'
  | 'tray' | 'chip' | 'ball' | 'tower' | 'premiumTower' | 'spill';
type Mark = { kind: Kind; at: Point; direction: number; age: number };

const duration = {
  hatch: 420, landing: 385, followLanding: 190, plate: 320, rail: 220, railScrape: 255, tray: 240,
  chip: 355, ball: 380, tower: 560, premiumTower: 695, spill: 295,
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function ring(group: Graphics, x: number, y: number, horizontal: number, vertical: number, color: number, alpha: number, width = 5) {
  group.chamferRect(x - horizontal, y - vertical, horizontal * 2, vertical * 2, Math.min(17, vertical - 2))
    .stroke({ color, width, alpha });
}

function paint(group: Graphics, { kind, at: { x, y }, age, direction }: Mark, still: boolean) {
  const progress = age / duration[kind];
  const power = (1 - progress) ** 1.4;
  const expansion = still ? 0.34 : 1 - (1 - progress) ** 3;
  switch (kind) {
    case 'hatch': {
      const spread = Math.round(87 + 54 * expansion);
      const flash = Math.min(1, power * 1.9);
      group.chamferRect(x - spread - 8, y - 23, (spread + 8) * 2, 48, 13).fill({ color: 0xa85423, alpha: flash * 0.85 })
        .chamferRect(x - spread, y - 15, spread * 2, 31, 8).fill({ color: 0xfbb449, alpha: flash })
        .rect(x - spread + 19, y - 7, (spread - 19) * 2, 10).fill({ color: 0xfff0bf, alpha: flash });
      for (const side of [-1, 1]) {
        const signX = x + side * (spread + 26 * expansion);
        group.poly([signX, y + 12, signX + side * 33, y + 30, signX + side * 22, y + 43, signX - side * 13, y + 19])
          .fill({ color: 0xffd586, alpha: flash });
      }
      return;
    }
    case 'landing': {
      const light = Math.min(1, power * 2.1);
      const reach = 67 + 101 * expansion;
      ring(group, x, y, reach, 24 + 37 * expansion, 0xffdb85, light, 12);
      ring(group, x, y, reach * 0.72, 16 + 26 * expansion, 0xfff3c8, light * 0.82, 5);
      for (const side of [-1, 1]) {
        group.poly([x + side * 29, y + 4, x + side * reach, y + 17, x + side * (reach - 18), y + 31])
          .fill({ color: 0xffb85d, alpha: light * 0.85 });
      }
      if (age < 105) group.chamferRect(x - 35, y - 13, 70, 26, 7)
        .fill({ color: 0xffefd1, alpha: 0.9 * (1 - age / 105) });
      return;
    }
    case 'followLanding':
      ring(group, x, y, 26 + 59 * expansion, 10 + 18 * expansion, 0xffca72, power, 6);
      group.rect(x - 46 * expansion, y - 3, 92 * expansion, 6).fill({ color: 0xffedb5, alpha: power * 0.82 });
      return;
    case 'plate': {
      const width = Math.round(125 + 218 * expansion);
      const flash = Math.min(1, power * 1.55);
      group.chamferRect(x - width, y - 11, width * 2, 22, 6).fill({ color: 0xe58436, alpha: flash * 0.71 })
        .rect(x - width + 12, y - 4, width * 2 - 24, 8).fill({ color: 0xffdf87, alpha: flash });
      return;
    }
    case 'rail': {
      const slide = direction * (12 + Math.round(17 * expansion));
      group.rect(x + Math.min(0, slide), y - 7, Math.abs(slide), 6)
        .rect(x + direction * 4 - 4, y - 3, 8, 13).fill({ color: 0xffd18b, alpha: power });
      return;
    }
    case 'tray':
      ring(group, x, y - 1, 15 + 43 * expansion, 7 + 9 * expansion, 0xffd773, power, 4);
      group.rect(x - 4, y - 24 - 15 * expansion, 8, 14)
        .rect(x - 9, y - 18 - 15 * expansion, 18, 4).fill({ color: 0xffedb6, alpha: power * 0.96 });
      return;
    case 'chip':
      ring(group, x, y - 2, 22 + 64 * expansion, 8 + 12 * expansion, 0xffc778, power, 6);
      ring(group, x, y - 4, 17 + 42 * expansion, 6 + 7 * expansion, 0xffeed1, power * 0.77, 3);
      return;
    case 'ball': {
      const offset = still ? 0 : Math.round(35 * expansion);
      group.moveTo(x - 55 + offset, y - 7)
        .lineTo(x - 41 + offset, y - 38).lineTo(x - 13 + offset, y - 56)
        .lineTo(x + 12 + offset, y - 48).lineTo(x + 32 + offset, y - 23)
        .stroke({ color: 0xc6e9b5, width: 5, alpha: power });
      ring(group, x, y, 13 + 31 * expansion, 7 + 6 * expansion, 0x9bc38e, power, 4);
      return;
    }
    case 'tower':
    case 'premiumTower': {
      const color = kind === 'premiumTower' ? 0xffdf8c : 0xefae5c;
      for (const delay of [0, 150]) {
        if (age < delay || (delay > 0 && still)) continue;
        const time = clamp((age - delay) / (kind === 'premiumTower' ? 480 : 360));
        if (time >= 1) continue;
        const reach = still ? 0.42 : 1 - (1 - time) ** 3;
        const scale = delay ? 1.38 : 1;
        ring(group, x, y - 4, (28 + 59 * reach) * scale, (9 + 15 * reach) * scale, color, (1 - time) ** 2, delay ? 4 : 7);
      }
      return;
    }
    case 'spill': {
      const length = 14 + 39 * expansion;
      for (const offset of [3, 32]) {
        const base = x + direction * (length - offset);
        group.moveTo(base - direction * 22, y - 24).lineTo(base, y - 5).lineTo(base - direction * 22, y + 14)
          .stroke({ color: offset === 3 ? 0xf2ac75 : 0xb66c47, width: offset === 3 ? 7 : 6, alpha: power });
      }
      return;
    }
    case 'railScrape': {
      const dx = Math.cos(direction), dy = Math.sin(direction);
      for (const distance of [18, 38, 62]) {
        const start = distance * expansion;
        group.moveTo(x + start * dx - 8 * dy, y + start * dy + 8 * dx)
          .lineTo(x + (start + 33) * dx - 10 * dy, y + (start + 33) * dy + 10 * dx)
          .stroke({ color: 0xf6bd88, width: distance === 38 ? 7 : 4, alpha: power });
      }
    }
  }
}

export function createCabinetContactMarks(parent: Container, board: Container, reduced: MediaQueryList) {
  const boardLayer = new Graphics({ label: 'board contact lights', eventMode: 'none', visible: false });
  const trayLayer = new Graphics({ label: 'chute and tray contact lights', eventMode: 'none', visible: false });
  board.addChild(boardLayer);
  parent.addChild(trayLayer);
  const marks: Mark[] = [];

  function add(kind: Kind, at: Point, direction = 1) {
    if (marks.length >= 22) marks.shift();
    marks.push({ kind, at, direction, age: 0 });
  }

  return {
    add,
    update(ms: number, plateFrontY?: number) {
      if (!marks.length && !trayLayer.visible) return;
      boardLayer.clear();
      trayLayer.clear();
      for (let i = marks.length - 1; i >= 0; i--) {
        const mark = marks[i]!;
        mark.age += ms;
        if (mark.age >= duration[mark.kind]) marks.splice(i, 1);
        else {
          if (mark.kind === 'plate' && plateFrontY !== undefined) mark.at = { x: mark.at.x, y: plateFrontY };
          const inBoard = mark.kind === 'landing' || mark.kind === 'followLanding' || mark.kind === 'rail'
            || mark.kind === 'plate' || mark.kind === 'railScrape';
          paint(inBoard ? boardLayer : trayLayer, mark, reduced.matches);
        }
      }
      boardLayer.visible = trayLayer.visible = marks.length > 0;
    },
    destroy() {
      boardLayer.destroy();
      trayLayer.destroy();
    },
  };
}
