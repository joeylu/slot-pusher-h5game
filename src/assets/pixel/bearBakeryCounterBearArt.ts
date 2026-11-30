import { pixelTexture } from './cabinetArt';

type BearFace = 'rest' | 'blink' | 'cheer' | 'watchReels' | 'watchTray' | 'caught';

const outline = '#311a10';
const furShadow = '#a85727';
const fur = '#e69949';
const furLit = '#f9b565';
const cream = '#ffe0af';

function createBearHead(face: BearFace) {
  return pixelTexture(`counter bear ${face} face`, 43, 36, (p) => {
    p.rounded(outline, 4, 13, 35, 23, 9);
    p.rounded(furShadow, 6, 15, 31, 19, 8);
    p.rounded(fur, 6, 15, 31, 17, 7);
    p.rounded(furLit, 9, 17, 24, 5, 2);
    p.rounded('#cc7351', 7, 25, 6, 4, 2);
    p.rounded('#cc7351', 30, 25, 6, 4, 2);
    p.rounded(cream, 13, 26, 17, 8, 4);

    if (face === 'blink') {
      p.rect(outline, 11, 23, 6, 2);
      p.rect(outline, 26, 23, 6, 2);
    } else if (face === 'cheer') {
      for (const x of [11, 26]) {
        p.rect(outline, x, 23, 6, 2);
        p.rect(outline, x + 2, 21, 2, 2);
      }
    } else if (face === 'caught') {
      for (const x of [10, 25]) {
        p.rect(outline, x + 1, 16, 6, 1);
        p.rounded('#fff2d4', x, 19, 8, 8, 2);
        p.rect(outline, x + 1, 21, 4, 5);
        p.rect('#fff2d4', x + 1, 21, 1, 1);
      }
    } else if (face === 'watchReels' || face === 'watchTray') {
      const lookingUp = face === 'watchReels';
      for (const x of [11, 26]) {
        p.rounded(cream, x, 19, 6, 7, 2);
        p.rect(outline, x + 1, lookingUp ? 19 : 22, 4, 4);
        p.rect('#fff2d4', x + 1, lookingUp ? 19 : 22, 1, 1);
        if (lookingUp) p.rect(furShadow, x, 17, 5, 1);
      }
    } else {
      p.rect(outline, 12, 21, 4, 5);
      p.rect(outline, 27, 21, 4, 5);
      p.rect('#fff2d4', 12, 21, 1, 1);
      p.rect('#fff2d4', 27, 21, 1, 1);
    }
    p.rect(outline, 20, 27, 3, 2);
    if (face === 'cheer') {
      p.rounded(outline, 18, 29, 7, 4, 2);
      p.rect('#d27655', 20, 31, 3, 1);
    } else if (face === 'caught') {
      p.rounded(outline, 19, 29, 5, 5, 2);
      p.rect('#d27655', 20, 32, 3, 1);
    } else if (face === 'watchReels') {
      p.rect(outline, 20, 31, 3, 1);
    } else {
      p.rect('#87451e', 18, 30, 7, 1);
    }
  });
}

export function createBakeryCounterBearArt() {
  const ear = pixelTexture('counter bear ear', 13, 14, (p) => {
    p.rounded(outline, 0, 0, 13, 14, 6);
    p.rounded(furShadow, 2, 2, 10, 10, 4);
    p.rounded(furLit, 3, 3, 7, 5, 2);
  });
  const hat = pixelTexture('counter bear chef hat', 43, 16, (p) => {
    p.cut(outline, 9, 4, 25, 12, 4);
    p.rounded(outline, 14, 0, 15, 12, 4);
    p.cut('#d7a477', 11, 6, 21, 8, 3);
    p.cut('#fce7c3', 12, 5, 19, 7, 3);
    p.rounded('#fff0d2', 16, 2, 11, 9, 3);
    p.rect('#dcb58e', 16, 6, 2, 4);
    p.rect('#dcb58e', 25, 6, 1, 4);
    p.rect('#aa6249', 13, 12, 17, 2);
    p.rect('#efb489', 16, 12, 9, 1);
  });
  const body = pixelTexture('counter bear bakery jacket', 43, 19, (p) => {
    p.cut(outline, 6, 1, 31, 17, 5);
    p.cut('#9f552f', 8, 3, 27, 13, 4);
    p.cut(outline, 1, 5, 14, 11, 3);
    p.cut('#ede0ba', 3, 6, 11, 8, 2);
    p.rect('#d2ae83', 3, 10, 9, 3);
    p.cut('#efd9ae', 12, 4, 18, 12, 3);
    p.rect('#c89d70', 19, 6, 7, 10);
    p.cut('#722b23', 13, 5, 17, 9, 2);
    p.poly('#ce5e45', [[14, 6], [21, 8], [29, 6], [29, 12], [22, 11], [14, 12]]);
    p.rect('#f99b70', 20, 8, 3, 3);
    p.rect('#784e32', 21, 14, 2, 2);
  });
  const sleeve = pixelTexture('counter bear free sleeve', 10, 17, (p) => {
    p.cut(outline, 0, 0, 10, 17, 2);
    p.cut('#b68c68', 1, 1, 8, 15, 2);
    p.rect('#f2d5a8', 2, 1, 4, 12);
  });
  const paw = pixelTexture('counter bear free paw', 13, 12, (p) => {
    p.rounded(outline, 0, 0, 13, 12, 5);
    p.rounded(furShadow, 1, 1, 11, 10, 4);
    p.rounded(fur, 2, 1, 9, 8, 3);
    p.rect(furLit, 4, 2, 5, 2);
  });

  const arm = pixelTexture('counter bear paw and wooden paddle', 20, 41, (p) => {
    p.cut(outline, 6, 13, 7, 23, 2);
    p.rect('#9b572e', 8, 16, 3, 18);
    p.rect('#d79551', 8, 16, 1, 17);
    p.cut(outline, 1, 0, 17, 21, 4);
    p.cut('#a85d31', 2, 1, 15, 19, 3);
    p.cut('#dca35a', 3, 2, 13, 15, 3);
    p.rect('#ffcf83', 5, 3, 8, 2);
    p.rect('#f2bc70', 5, 5, 2, 10);
    p.rect('#b67339', 9, 5, 1, 12);
    p.rect('#b67339', 13, 6, 1, 10);
    p.cut(outline, 4, 29, 15, 11, 4);
    p.cut(furShadow, 6, 30, 12, 8, 3);
    p.cut(fur, 6, 30, 10, 7, 3);
    p.rect(furLit, 8, 31, 5, 2);
  });

  return {
    body, arm, ear, hat, sleeve, paw,
    rest: createBearHead('rest'),
    blink: createBearHead('blink'),
    cheer: createBearHead('cheer'),
    watchReels: createBearHead('watchReels'),
    watchTray: createBearHead('watchTray'),
    caught: createBearHead('caught'),
  };
}
