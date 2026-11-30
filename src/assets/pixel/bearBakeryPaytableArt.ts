import { pixelTexture } from './cabinetArt';
import { bakeryInk } from './bearBakeryPalette';

export function createBearBakeryPaytableFrame() {
  return pixelTexture('bear bakery paytable frame', 280, 432, (p) => {
    function arch(color: string, inset: number) {
      p.poly(color, [
        [13 + inset, 38], [19 + inset, 29 + inset], [32 + inset, 20 + inset],
        [55, 11 + inset], [86, 5 + inset], [119, 2 + inset], [161, 2 + inset],
        [194, 5 + inset], [225, 11 + inset], [248 - inset, 20 + inset],
        [261 - inset, 29 + inset], [267 - inset, 38],
      ]);
    }

    arch(bakeryInk.shadow, 0);
    arch('#c99c61', 2);
    arch('#826137', 4);
    arch('#3d3e23', 6);

    for (const [x, y] of [[42, 29], [67, 21], [94, 16], [186, 16], [213, 21], [238, 29]] as const) {
      p.cut('#62411f', x - 7, y - 7, 14, 14, 4);
      p.cut('#ca6e1b', x - 6, y - 6, 12, 12, 4);
      p.cut('#ffae34', x - 5, y - 5, 10, 10, 3);
      p.cut('#ffe8a0', x - 4, y - 4, 8, 8, 2);
      p.cut('#ffbb44', x - 3, y - 3, 6, 6, 2);
      p.rect('#fff2ba', x - 2, y - 2, 4, 1);
    }

    p.cut(bakeryInk.shadow, 0, 34, 280, 398, 16);
    p.cut('#96703e', 2, 36, 276, 391, 14);
    p.cut('#ba8a51', 4, 37, 272, 388, 12);
    p.cut('#654829', 8, 41, 264, 382, 10);
    p.rect('#2c1b12', 10, 63, 260, 313);
    p.rect('#494624', 10, 382, 260, 39);
    p.rect('#f1cc87', 11, 374, 258, 2);
    p.rect('#ad7844', 11, 376, 258, 5);
    p.rect('#edc583', 10, 421, 260, 2);
    p.rect('#c99d63', 4, 65, 1, 308);
    p.rect('#ba8b52', 274, 65, 1, 308);

    p.cut('#b3844d', 10, 39, 260, 25, 5);
    p.rect('#f3c985', 15, 39, 250, 2);
    p.rect('#74502d', 10, 62, 260, 2);
    for (const y of [44, 51]) {
      p.cut('#e7b478', 26, y, 228, 7, 2);
      p.cut('#823e28', 27, y + 1, 226, 5, 2);
    }

    p.poly('#392719', [[1, 54], [3, 43], [12, 34], [20, 34], [20, 45], [10, 57], [1, 57]]);
    p.poly('#c49b60', [[2, 54], [5, 43], [13, 36], [18, 36], [18, 44], [9, 55], [2, 55]]);
    p.poly('#392719', [[279, 54], [277, 43], [268, 34], [260, 34], [260, 45], [270, 57], [279, 57]]);
    p.poly('#c49b60', [[278, 54], [275, 43], [267, 36], [262, 36], [262, 44], [271, 55], [278, 55]]);
    p.rect('#f2cc89', 12, 36, 6, 1);
    p.rect('#f2cc89', 262, 36, 6, 1);

    p.cut(bakeryInk.shadow, 64, 27, 152, 39, 12);
    p.cut('#e3ba76', 66, 28, 148, 36, 11);
    p.cut('#a47c45', 68, 30, 144, 33, 10);
    p.cut('#454326', 70, 32, 140, 29, 9);

    for (const [left, top, width, height, corner] of [
      [1, 376, 15, 26, 4], [264, 376, 15, 26, 4], [1, 400, 42, 30, 11], [237, 400, 42, 30, 11],
    ] as const) {
      p.cut('#392316', left, top, width, height, corner);
      p.cut('#ce8b60', left + 1, top + 1, width - 2, height - 3, corner - 1);
      p.cut('#81462e', left + 3, top + 3, width - 6, height - 6, corner - 2);
    }

    for (const [x, y] of [
      [12, 44], [268, 44], [76, 47], [204, 47], [8, 387], [272, 387],
      [19, 414], [261, 414], [32, 423], [248, 423],
    ] as const) {
      p.cut('#3d2817', x - 3, y - 3, 7, 7, 2);
      p.cut('#d7a047', x - 2, y - 2, 5, 5, 1);
      p.rect('#ffe4a0', x - 1, y - 1, 2, 1);
    }
  });
}

export function createBearBakeryPaytableRow() {
  return pixelTexture('bear bakery paytable row', 244, 41, (p) => {
    p.cut('#66472c', 0, 0, 244, 41, 8);
    p.cut('#c7985d', 0, 0, 244, 40, 7);
    p.cut('#845e38', 1, 1, 242, 39, 7);
    p.cut('#291a11', 2, 2, 240, 37, 6);
    p.rect('#362317', 9, 35, 226, 2);

    p.cut('#130e0a', 176, 5, 63, 33, 6);
    p.cut('#d99769', 177, 4, 61, 32, 6);
    p.cut('#a66345', 178, 5, 59, 30, 5);
    p.cut('#87452f', 180, 6, 55, 28, 4);
    p.rect('#edb38a', 184, 5, 47, 1);
    p.rect('#61301f', 184, 33, 47, 1);
  });
}

export function createBearBakeryPaytableButton(width: number, height: number) {
  return pixelTexture('bear bakery paytable return button', width, height, (p) => {
    p.cut('#21150e', 0, 2, width, height - 2, 9);
    p.cut('#864812', 1, 1, width - 2, height - 4, 8);
    p.cut('#ffd17c', 2, 0, width - 4, height - 7, 7);
    p.cut('#edab3d', 3, 2, width - 6, height - 10, 6);
    p.cut('#e29a2c', 5, 4, width - 10, height - 13, 5);
    p.rect('#ffe4ab', 10, 1, width - 20, 1);
    p.rect('#b96617', 8, height - 8, width - 16, 2);
  });
}
