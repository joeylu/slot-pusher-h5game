import { pixelTexture } from './cabinetArt';

export function createBearBakeryMenuFrame() {
  return pixelTexture('bear bakery start menu frame', 290, 333, (p) => {
    function lamp(x: number, y: number) {
      p.cut('#4b321a', x - 7, y - 7, 14, 14, 4);
      p.cut('#aa5914', x - 6, y - 6, 12, 12, 4);
      p.cut('#e88415', x - 5, y - 5, 10, 10, 3);
      p.cut('#ffc74c', x - 4, y - 4, 8, 8, 2);
      p.cut('#fff2ae', x - 2, y - 3, 5, 5, 1);
    }

    p.cut('#1d130d', 0, 13, 290, 320, 22);
    p.cut('#3a351f', 1, 8, 288, 320, 21);
    p.cut('#9d7d4c', 3, 10, 284, 316, 20);
    p.cut('#36361e', 5, 12, 280, 312, 18);
    p.cut('#67633a', 7, 14, 276, 308, 17);
    p.cut('#4d4c29', 10, 17, 270, 302, 15);
    p.cut('#bf955e', 14, 21, 262, 294, 13);
    p.cut('#7a4f32', 16, 23, 258, 290, 12);
    p.cut('#391f14', 18, 25, 254, 286, 10);
    p.lightRamp(20, 148, 250, 151, 'y', [[0, '#b76b3638'], [0.34, '#7c45231d'], [1, '#21120c85']]);
    p.rect('#583223', 19, 147, 252, 5);
    p.rect('#b47950', 19, 147, 252, 1);

    p.cut('#20170f', 40, 0, 210, 26, 12);
    p.cut('#c39c67', 42, 1, 206, 23, 11);
    p.cut('#575333', 44, 3, 202, 19, 9);
    p.cut('#32321a', 47, 5, 196, 15, 7);
    p.rect('#a8935c', 56, 5, 178, 1);
    for (const x of [73, 100, 190, 217]) lamp(x, 12);

    for (const x of [8, 282]) {
      for (const y of [35, 302]) {
        p.cut('#41251b', x - 8, y, 16, 10, 2);
        p.cut('#ba7048', x - 7, y + 1, 14, 8, 1);
        p.rect('#f0b48a', x - 5, y + 2, 10, 2);
      }
      for (const y of [107, 167, 234]) lamp(x, y);
    }
    for (const x of [42, 248]) {
      p.cut('#49281c', x - 5, 311, 10, 17, 2);
      p.cut('#c47b50', x - 4, 312, 8, 15, 1);
      p.rect('#efb387', x - 3, 314, 6, 3);
    }
    for (const x of [115, 145, 175]) lamp(x, 321);

    for (const x of [28, 224]) {
      for (const y of [288, 296]) {
        p.cut('#a95338', x, y, 38, 4, 1);
        p.rect('#cf7e54', x + 1, y, 36, 1);
      }
    }

    for (const direction of [-1, 1]) {
      const base = 145 + 71 * direction;
      for (let row = 0; row < 21; row++) {
        p.rect('#bd793d', base + direction * Math.floor(row * 0.75), 180 - row, 2, 2);
      }
      for (const [x, y] of [[3, 174], [8, 168], [13, 162]] as const) {
        const leaf = base + x * direction;
        p.poly('#f4c77c', [[leaf, y + 5], [leaf - 5 * direction, y + 1],
          [leaf - 5 * direction, y - 4], [leaf - direction, y - 2]]);
        p.poly('#d99851', [[leaf, y + 5], [leaf + 6 * direction, y + 1],
          [leaf + 8 * direction, y + 2], [leaf + 5 * direction, y + 5]]);
      }
    }
  });
}

export function createBearBakeryMenuIllustrationTrim() {
  return pixelTexture('bear bakery menu illustration trim', 266, 132, (p) => {
    for (const x of [4, 254]) {
      p.rect('#26170e', x, 12, 8, 114);
      p.rect('#8e613b', x + 1, 12, 5, 113);
      p.rect('#c99966', x + 2, 12, 1, 113);
      p.rect('#68402a', x + 5, 12, 2, 113);
    }

    p.poly('#26170e', [[0, 17], [1, 10], [12, 1], [254, 1], [265, 10], [266, 17],
      [254, 17], [254, 12], [249, 7], [17, 7], [12, 12], [12, 17]]);
    p.poly('#95653e', [[1, 15], [3, 10], [13, 2], [253, 2], [263, 10], [265, 15],
      [256, 15], [255, 11], [250, 6], [16, 6], [11, 11], [10, 15]]);
    p.rect('#deb47b', 14, 2, 238, 1);
    p.rect('#ba8a58', 4, 10, 6, 1);
    p.rect('#ba8a58', 256, 10, 6, 1);

    p.cut('#271710', 3, 122, 260, 10, 3);
    p.cut('#a77249', 5, 123, 256, 6, 2);
    p.rect('#d5a372', 8, 123, 250, 1);
    p.rect('#68412c', 7, 127, 252, 2);
  });
}

export const bearBakeryMenuButtonPalettes = {
  menuAmber: { rim: '#e9ad51', face: '#cf811e', top: '#e59930', edge: '#643415', gleam: '#ffe1a0', labelInk: '#fff0c7' },
  menuOlive: { rim: '#a4854c', face: '#4b4b23', top: '#625b2d', edge: '#343017', gleam: '#dcc489', labelInk: '#fff0c7' },
  menuCopper: { rim: '#ca865c', face: '#9c492e', top: '#ab5938', edge: '#5f2b18', gleam: '#f2bd93', labelInk: '#fff0c7' },
};

export function createBearBakeryMenuButton(skin: keyof typeof bearBakeryMenuButtonPalettes, width: number, height: number) {
  const palette = bearBakeryMenuButtonPalettes[skin];
  return pixelTexture('bear bakery menu button ' + skin, width, height, (p) => {
    p.cut('#21140e', 0, 3, width, height - 3, 11);
    p.cut(palette.edge, 1, 2, width - 2, height - 5, 10);
    p.cut(palette.rim, 1, 0, width - 2, height - 6, 10);
    p.cut(palette.gleam, 3, 2, width - 6, height - 10, 8);
    p.cut(palette.edge, 5, 4, width - 10, height - 13, 7);
    p.cut(palette.face, 6, 5, width - 12, height - 15, 7);
    p.rect(palette.top, 13, 6, width - 26, 4);
    for (const x of [13, width - 13]) {
      const y = Math.floor((height - 6) / 2);
      p.cut('#492818', x - 4, y - 4, 8, 8, 2);
      p.cut('#dfa044', x - 3, y - 3, 6, 6, 2);
      p.rect('#fff0bc', x - 2, y - 2, 3, 2);
    }
  });
}
