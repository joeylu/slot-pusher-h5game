import { pixelTexture } from './cabinetArt';

export function createBakeryMarqueeBadge() {
  const outline = '#2d1a10';
  return pixelTexture('bakery marquee copper bear badge', 58, 33, (p) => {
    function oval(color: string, centerY: number, radiusX: number, radiusY: number) {
      for (let y = Math.ceil(centerY - radiusY - 0.5); y < centerY + radiusY - 0.5; y++) {
        const vertical = (y + 0.5 - centerY) / radiusY;
        const inset = Math.ceil(29 - radiusX * Math.sqrt(1 - vertical * vertical) - 0.5);
        p.rect(color, inset, y, 58 - inset * 2, 1);
      }
    }

    oval(outline, 16.5, 28, 15.5);
    oval('#9b593c', 16.5, 26.5, 14);
    oval('#e2a277', 15.8, 25.5, 12.8);
    oval('#a56243', 16.5, 25, 12.2);
    oval('#603522', 17, 22.5, 11.2);
    oval('#864731', 16.5, 21.5, 10.3);

    for (const x of [15, 34]) {
      p.rounded(outline, x, 11, 9, 10, 4);
      p.rounded('#bd7138', x + 1, 12, 7, 8, 3);
      p.rect('#eaa45a', x + 2, 13, 4, 2);
    }
    p.rounded(outline, 16, 12, 26, 15, 6);
    p.rounded('#ae602c', 17, 13, 24, 13, 5);
    p.rounded('#e8a055', 18, 13, 22, 11, 4);
    p.rect('#f4b874', 21, 14, 16, 2);
    p.rounded('#ffd393', 23, 20, 12, 5, 2);
    p.rect(outline, 22, 18, 3, 3);
    p.rect(outline, 33, 18, 3, 3);
    p.rect(outline, 28, 21, 2, 2);
    p.rect('#8a451e', 27, 23, 4, 1);

    p.cut(outline, 19, 7, 20, 8, 3);
    p.rounded(outline, 23, 4, 12, 9, 3);
    p.cut('#d4a17c', 21, 8, 16, 5, 2);
    p.rounded('#fce5be', 24, 5, 10, 6, 2);
    p.rect('#fce5be', 22, 8, 14, 3);
    p.rect('#e2b593', 26, 7, 1, 3);
    p.rect('#aa5f48', 23, 12, 12, 1);
  });
}

export function createBakeryLampGlow() {
  const diameter = 34;
  const center = diameter / 2;
  return pixelTexture('bakery amber lamp glow', diameter, diameter, (p) => {
    for (let y = 0; y < diameter; y++) {
      for (let x = 0; x < diameter; x++) {
        const distance = Math.hypot(x + 0.5 - center, y + 0.5 - center) / center;
        const alpha = Math.round(222 * Math.max(0, 1 - distance) ** 2.8);
        if (alpha > 0) {
          const color = distance < 0.28 ? '#ffad37' : '#ff7c22';
          p.rect(color + alpha.toString(16).padStart(2, '0'), x, y, 1, 1);
        }
      }
    }
  });
}

export function createBakeryLampFlare() {
  return pixelTexture('reward lamp hard-edged flare', 34, 34, (p) => {
    p.cut('#e369244a', 5, 5, 24, 24, 7);
    p.cut('#ef8c3890', 7, 7, 20, 20, 6);
    p.cut('#faac43e5', 10, 10, 14, 14, 4);
    p.cut('#ffd875', 12, 12, 10, 10, 3);
    p.cut('#fff2b6', 14, 14, 6, 6, 2);
    p.rect('#fff8e7', 16, 15, 2, 4);
    p.rect('#ffc96ec9', 16, 2, 2, 6);
    p.rect('#ffc96ec9', 16, 26, 2, 6);
    p.rect('#f7a24abe', 2, 16, 6, 2);
    p.rect('#f7a24abe', 26, 16, 6, 2);
    for (const [x, y] of [[6, 7], [26, 7], [6, 24], [26, 24]]) {
      p.rect('#ffcf83b8', x, y, 2, 2);
    }
  });
}

export function createBakeryCabinetFoot() {
  return pixelTexture('bear bakery cabinet display shelf', 360, 64, (p) => {
    p.rect('#21150f', 0, 0, 360, 64);
    p.cut('#2c2519', 2, 0, 356, 63, 13);
    p.cut('#8d7149', 4, 0, 352, 60, 11);
    p.cut('#3c3922', 6, 0, 348, 58, 10);
    p.cut('#65492d', 11, 12, 338, 43, 7);
    p.cut('#2f2f1a', 10, 1, 340, 14, 7);
    p.cut('#a7834b', 13, 2, 334, 9, 5);
    p.cut('#3e4125', 15, 4, 330, 6, 3);
    p.rect('#e1c081', 31, 2, 298, 1);
    for (const x of [147, 180, 213]) {
      p.cut('#663c1e', x - 5, 2, 10, 10, 3);
      p.cut('#a26630', x - 4, 3, 8, 8, 3);
      p.cut('#d8974e', x - 2, 5, 4, 4, 1);
    }

    p.cut('#25170f', 93, 14, 193, 42, 4);
    p.lightRamp(97, 19, 185, 29, 'y', [[0, '#b77a3a65'], [0.40, '#96622b2a'], [1, '#130b075b']]);
    p.rect('#ac8152', 95, 16, 189, 3);
    p.rect('#7a5334', 95, 49, 189, 4);
    for (const x of [99, 159, 220, 279]) {
      p.rect('#795d40', x, 19, 4, 30);
      p.rect('#b18a5d', x + 1, 19, 1, 28);
    }
    for (const x of [129, 190, 250]) {
      p.cut('#be9b76', x - 20, 43, 40, 5, 2);
      p.rect('#e6cbaa', x - 16, 43, 32, 1);
    }

    p.poly('#352418', [[20, 54], [26, 18], [51, 18], [59, 54], [51, 54], [48, 45], [29, 45], [28, 54]]);
    p.poly('#b07b4b', [[23, 52], [28, 20], [49, 20], [56, 52], [52, 52], [49, 43], [28, 43], [27, 52]]);
    p.poly('#30231a', [[30, 23], [47, 23], [50, 41], [28, 41]]);
    p.cut('#cf9d65', 33, 28, 12, 10, 3);
    p.cut('#3c2a20', 34, 29, 10, 8, 2);
    p.rect('#cf9d65', 33, 27, 3, 2);
    p.rect('#cf9d65', 42, 27, 3, 2);
    p.rect('#cf9d65', 36, 32, 1, 1);
    p.rect('#cf9d65', 41, 32, 1, 1);

    p.poly('#b06b43', [[64, 40], [86, 40], [82, 53], [68, 53]]);
    p.rect('#e4a069', 63, 40, 24, 3);
    p.poly('#687044', [[73, 40], [66, 32], [62, 31], [66, 37], [76, 41], [83, 36], [87, 29], [79, 32], [76, 39]]);
    for (const [x, y] of [[66, 27], [75, 22], [83, 28]] as const) {
      p.cut('#f8dbab', x - 4, y - 3, 8, 7, 2);
      p.rect('#cd8f3d', x - 1, y - 1, 2, 2);
    }

    for (const x of [300, 314, 326]) {
      p.poly('#6c4225', [[x - 7, 41], [x - 2, 24], [x + 4, 17], [x + 10, 18], [x + 12, 24], [x + 6, 42]]);
      p.poly('#d19048', [[x - 5, 39], [x, 24], [x + 5, 19], [x + 10, 20], [x + 10, 25], [x + 5, 40]]);
      p.poly('#f6c875', [[x + 1, 26], [x + 8, 24], [x + 7, 27], [x, 29]]);
    }
    p.cut('#473021', 294, 35, 51, 20, 5);
    p.cut('#b5834b', 296, 37, 47, 16, 4);
    for (const y of [40, 44, 48]) p.rect('#805330', 298, y, 43, 2);
    p.cut('#c29356', 293, 35, 53, 5, 2);
    p.poly('#ab5d42', [[309, 39], [319, 41], [329, 39], [329, 46], [320, 44], [310, 46]]);
    p.rect('#e1986b', 318, 41, 4, 4);
  });
}
