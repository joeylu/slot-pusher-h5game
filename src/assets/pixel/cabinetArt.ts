import { CanvasSource, Texture } from 'pixi.js';

export const ART_SCALE = 3;
export const ART_WIDTH = 360;
export const ART_HEIGHT = 640;

export const ink = {
  void: '#10101f', navy: '#161527', shadow: '#1f1931',
  plumDeep: '#282440', plum: '#393050', plumMid: '#514064', plumLight: '#745477',
  brassDark: '#51324b', bronze: '#805448', brass: '#b67e50',
  gold: '#dfb16e', ivory: '#ffe2a1', cream: '#fff0cd',
  jadeDark: '#113031', jade: '#174647', jadeMid: '#205a55', jadeLight: '#39786b',
  cyanDark: '#22716e', cyan: '#60d5bc', cyanLight: '#a2f0d1',
  redDark: '#6e2940', red: '#b13a4d', coral: '#e36562', pink: '#f89382',
};

type Point = readonly [number, number];
type Painter = ReturnType<typeof createPainter>;

function createPainter(context: CanvasRenderingContext2D) {
  function rect(color: string, x: number, y: number, w: number, h: number) {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  }

  function lightRamp(x: number, y: number, width: number, height: number, axis: 'x' | 'y',
    stops: readonly (readonly [position: number, color: string])[]) {
    const gradient = context.createLinearGradient(x, y, x + (axis === 'x' ? width : 0), y + (axis === 'y' ? height : 0));
    for (const [position, color] of stops) gradient.addColorStop(position, color);
    context.fillStyle = gradient;
    context.fillRect(x, y, width, height);
  }

  function poly(color: string, points: readonly Point[]) {
    const top = Math.min(...points.map((point) => point[1]));
    const bottom = Math.max(...points.map((point) => point[1]));
    for (let y = top; y < bottom; y++) {
      const row = y + 0.5;
      const intersections: number[] = [];
      for (let index = 0; index < points.length; index++) {
        const [ax, ay] = points[index]!;
        const [bx, by] = points[(index + 1) % points.length]!;
        if ((ay <= row && row < by) || (by <= row && row < ay)) {
          intersections.push(ax + (row - ay) * (bx - ax) / (by - ay));
        }
      }
      intersections.sort((a, b) => a - b);
      for (let index = 0; index < intersections.length; index += 2) {
        const start = Math.ceil(intersections[index]! - 0.5);
        const end = Math.ceil(intersections[index + 1]! - 0.5);
        rect(color, start, y, end - start, 1);
      }
    }
  }

  function cut(color: string, x: number, y: number, w: number, h: number, c: number) {
    poly(color, [
      [x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c],
      [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c],
    ]);
  }

  function rounded(color: string, x: number, y: number, width: number, height: number, radius: number) {
    rect(color, x, y + radius, width, height - radius * 2);
    for (let row = 0; row < radius; row++) {
      const distance = radius - row - 0.5;
      const inset = Math.round(radius - Math.sqrt(radius * radius - distance * distance));
      rect(color, x + inset, y + row, width - inset * 2, 1);
      rect(color, x + inset, y + height - 1 - row, width - inset * 2, 1);
    }
  }

  function pattern(rows: readonly string[], colors: Readonly<Record<string, string>>, x: number, y: number) {
    rows.forEach((row, dy) => {
      Array.from(row).forEach((pixel, dx) => {
        const color = colors[pixel];
        if (color) rect(color, x + dx, y + dy, 1, 1);
      });
    });
  }

  return { rect, lightRamp, poly, cut, rounded, pattern };
}

export function pixelTexture(label: string, width: number, height: number, draw: (paint: Painter) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const source = new CanvasSource({
    resource: canvas, width, height, resolution: 1, scaleMode: 'nearest', transparent: true, label,
  });
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create a cabinet pixel texture.');
  draw(createPainter(context));
  return new Texture({ source, label, defaultAnchor: { x: 0, y: 0 } });
}

function rivet(p: Painter, x: number, y: number, bright = false) {
  p.pattern(['.ddd.', 'dmhld', 'dlmld', '.ddd.'], {
    d: '#2d2117', h: bright ? '#ffe0a1' : '#b88d64', l: '#725034', m: '#d3a578',
  }, x, y);
}

function rim(p: Painter, x: number, y: number, w: number, h: number, cut: number) {
  p.cut('#25190e', x, y + 4, w, h, cut);
  p.cut('#36351d', x, y, w, h, cut);
  p.cut('#987346', x + 1, y + 1, w - 2, h - 4, cut - 1);
  p.cut('#65482c', x + 2, y + 4, w - 4, h - 6, cut - 1);
  p.cut('#24170e', x + 5, y + 5, w - 10, h - 9, cut - 2);
  p.rect('#d3a76c', x + cut, y + 1, w - cut * 2, 1);
}

function cabinetLamp(p: Painter, x: number, y: number) {
  p.cut('#302013', x - 6, y - 6, 12, 12, 4);
  p.cut('#63391e', x - 5, y - 5, 10, 10, 3);
  p.cut('#975829', x - 4, y - 4, 8, 8, 2);
  p.cut('#bc7938', x - 3, y - 3, 6, 6, 2);
  p.rect('#e3ab62', x - 1, y - 2, 2, 3);
  p.rect('#cb8a45', x - 2, y + 1, 4, 1);
}

export const bakeryMarqueeMount = { x: 50, y: 46 };
const bakeryMarqueeLamps = [85, 109, 134, 226, 251, 275].map((x) => ({ x, y: 62 }));
const bakeryOuterLamps = [
  ...[66, 109, 148, 214, 252, 294].map((x) => ({ x, y: 10 })),
  ...[11, 349].flatMap((x) => [111, 150, 191, 232, 319, 358, 397, 439, 478, 518, 557, 594].map((y) => ({ x, y }))),
];
export const cabinetLampPositions = [...bakeryOuterLamps, ...bakeryMarqueeLamps];

function paintBakeryOuterRail(p: Painter) {
  p.rect('#352218', 0, 0, ART_WIDTH, ART_HEIGHT);
  p.rounded('#21190e', 1, 1, 358, 638, 23);
  p.rounded('#8e7951', 3, 3, 354, 634, 22);
  p.rounded('#2e301b', 4, 4, 352, 631, 20);
  p.rounded('#565432', 6, 5, 348, 628, 19);
  p.rounded('#645c35', 8, 6, 344, 625, 18);
  p.rounded('#3b3c22', 11, 9, 338, 621, 15);
  p.rounded('#232416', 16, 14, 328, 612, 11);
  p.rounded('#947045', 19, 17, 322, 607, 9);
  p.rounded('#9e7849', 22, 19, 316, 603, 7);
  p.rect('#b7a06a', 31, 4, 298, 1);
  p.rect('#736d43', 6, 28, 1, 583);
  p.rect('#5f5934', 352, 28, 1, 583);
  p.rect('#8f7849', 28, 632, 304, 1);
}

function paintBakeryRailFittings(p: Painter) {
  for (const y of [36, 95, 253, 303, 610]) {
    for (const x of [1, 341]) {
      p.cut('#2b1a10', x, y - 1, 18, 9, 2);
      p.cut('#9c4c31', x + 1, y, 16, 7, 1);
      p.rect('#c48259', x + 2, y + 1, 14, 2);
      p.rect('#f0bb85', x + 3, y + 1, 1, 4);
      p.rect('#693a26', x + 2, y + 6, 14, 1);
    }
  }
  for (const y of [1, 624]) {
    for (const x of [35, 325]) {
      p.cut('#291a11', x - 5, y, 10, 15, 2);
      p.cut('#8b462d', x - 4, y + 1, 8, 13, 1);
      p.rect('#bc7c54', x - 3, y + 2, 5, 9);
      p.rect('#f1c18a', x - 2, y + 2, 2, 5);
      p.rect('#613824', x - 3, y + 11, 6, 2);
    }
  }
}

export function createBakeryMarquee() {
  return pixelTexture('bakery arched marquee', 260, 29, (p) => {
    const arch = [[1, 24], [4, 16], [10, 9], [21, 4], [35, 2], [225, 2], [239, 4],
      [250, 9], [256, 16], [259, 24], [255, 28], [5, 28]] as const;
    p.poly('#271b11', arch);
    p.poly('#aa8a58', [[3, 23], [8, 13], [18, 7], [35, 3], [225, 3], [242, 7], [252, 13], [257, 23], [254, 26], [6, 26]]);
    p.poly('#534f2e', [[6, 23], [11, 15], [22, 9], [36, 6], [224, 6], [238, 9], [249, 15], [254, 23], [251, 25], [9, 25]]);
    p.poly('#302c19', [[10, 22], [16, 15], [26, 11], [39, 9], [221, 9], [234, 11], [244, 15], [250, 22], [247, 23], [13, 23]]);
    p.rect('#ded0a0', 36, 4, 188, 1);
    p.rect('#907951', 13, 24, 234, 1);
    for (const { x, y } of bakeryMarqueeLamps) cabinetLamp(p, x - bakeryMarqueeMount.x, y - bakeryMarqueeMount.y);
  });
}

export function createCabinetArt() {
  const cabinet = pixelTexture('bear bakery cabinet and coin deck', ART_WIDTH, ART_HEIGHT, (p) => {
    paintBakeryOuterRail(p);
    p.rect('#927047', 24, 60, 312, 549);
    p.lightRamp(24, 60, 312, 549, 'x', [[0, '#38200c44'], [0.18, '#38200c00'],
      [0.76, '#1f120800'], [1, '#1f120868']]);
    for (const [x, y] of [[21, 25], [334, 25], [21, 603], [334, 603]] as const) rivet(p, x, y);

    p.cut('#805c40', 29, 20, 302, 32, 7);
    p.cut('#98724a', 30, 20, 299, 30, 6);
    p.rect('#bd9863', 38, 20, 278, 1);
    p.rect('#7c5037', 38, 49, 278, 1);
    p.rect('#744a31', 26, 56, 308, 1);

    rim(p, 28, 65, 304, 184, 9);
    for (let index = 0; index < 3; index++) {
      const x = 35 + index * 97;
      p.rect('#1f150f', x, 71, 96, 173);
      for (let row = 0; row < 3; row++) {
        const y = 73 + row * 57;
        p.rect('#2d1b12', x + 2, y, 92, 55);
        p.lightRamp(x + 3, y + 2, 90, 50, 'y', [[0, '#170d08a1'], [0.22, '#b16e3427'],
          [0.70, '#38221400'], [1, '#1a0e08a6']]);
        p.rect('#533823', x + 4, y + 1, 88, 1);
        p.rect('#1d110b', x + 3, y + 50, 90, 4);
        p.rect('#5d3e29', x + 3, y + 54, 90, 1);
      }
    }
    p.lightRamp(37, 73, 286, 169, 'x', [[0, '#180e094f'], [0.24, '#21100800'],
      [0.75, '#21100800'], [1, '#170d095c']]);
    p.cut('#291c13', 29, 242, 302, 40, 6);
    p.rect('#543825', 35, 248, 290, 30);

    rim(p, 26, 273, 308, 186, 8);
    p.rect('#291c13', 33, 278, 294, 180);
    p.rect('#342e1d', 36, 279, 288, 178);
    p.poly('#3b3521', [[53, 289], [307, 289], [319, 451], [41, 451]]);
    p.poly('#423a24', [[85, 296], [275, 296], [297, 449], [63, 449]]);
    p.poly('#49402a', [[125, 313], [235, 313], [251, 446], [109, 446]]);
    p.lightRamp(36, 289, 288, 168, 'y', [[0, '#25140c9c'], [0.29, '#2b190f4c'],
      [0.66, '#bb6b231c'], [0.86, '#68412305'], [1, '#24160c86']]);
    p.lightRamp(36, 289, 288, 168, 'x', [[0, '#25130c62'], [0.21, '#2c120900'],
      [0.76, '#2c120900'], [1, '#1f110a6a']]);
    for (let y = 302; y < 446; y += 3) {
      const offset = (y * 17) % 13;
      for (let x = 47 + offset; x < 314; x += 13) p.rect('#aa794423', x, y, 1, 1);
    }
    p.rect('#302417', 36, 279, 288, 13);
    p.rect('#734931', 36, 280, 288, 6);
    p.rect('#a8744d', 40, 280, 280, 2);
    p.rect('#d1a775', 52, 280, 256, 1);
    p.rect('#37251b', 37, 286, 286, 4);
    for (const x of [31, 322]) {
      p.rect('#231a10', x - 2, 282, 9, 141);
      p.rect('#66603a', x - 1, 283, 7, 140);
      p.rect('#a98352', x, 284, 4, 137);
      p.rect('#4e442a', x + 1, 285, 2, 135);
      p.rect('#d6ad76', x, 288, 1, 130);
      for (const y of [286, 334, 382, 416]) rivet(p, x, y);
    }
    for (const x of [24, 322]) {
      p.cut('#716443', x, 420, 14, 39, 3);
      p.cut('#291d12', x + 1, 422, 12, 35, 2);
      p.rect('#9a7452', x + 2, 423, 2, 32);
      p.rect('#b78957', x + 10, 424, 1, 31);
      for (let y = 427; y < 451; y += 6) {
        p.rect('#4f3e2a', x + 4, y, 6, 2);
        p.rect('#8a6040', x + 4, y, 4, 1);
      }
    }

    p.cut('#38281c', 24, 506, 312, 130, 8);
    p.cut('#876241', 25, 508, 310, 127, 7);
    p.cut('#51402c', 27, 511, 306, 122, 6);
    p.rect('#ba8d5b', 35, 511, 290, 1);
    p.rect('#644831', 27, 581, 306, 50);
    p.rect('#916540', 37, 581, 286, 1);
    p.rect('#49311d', 35, 631, 290, 2);
    p.cut('#2b1e13', 31, 530, 298, 47, 4);
    p.rect('#7f6545', 38, 531, 284, 1);

    paintBakeryRailFittings(p);
    for (const { x, y } of bakeryOuterLamps) cabinetLamp(p, x, y);
  });

  const reelOverlay = pixelTexture('reel glass and track dividers', 292, 174, (p) => {
    for (const x of [0, 97, 194, 291]) {
      p.rect('#21150e', x, 0, 2, 174);
      if (x < 290) p.rect('#855d3d', x + 2, 3, 1, 166);
    }
    p.rect('#21150ec4', 0, 0, 292, 4);
    p.rect('#26190f99', 0, 170, 292, 4);
    for (const x of [7, 104, 201]) {
      p.poly('#f7cb9711', [[x, 5], [x + 60, 5], [x + 34, 25], [x, 50]]);
      p.poly('#f2c48b0b', [[x + 15, 6], [x + 39, 6], [x + 7, 39], [x + 3, 42]]);
    }
  });

  const counterTrim = pixelTexture('cabinet counter sill and end caps', 308, 40, (p) => {
    p.cut('#2e2116', 2, 0, 304, 5, 2);
    p.cut('#96734b', 4, 1, 300, 3, 1);
    p.rect('#cca675', 10, 2, 288, 1);
    p.rect('#6d4a31', 11, 4, 286, 1);
    p.rect('#39241942', 12, 5, 284, 1);

    p.cut('#2e2116', 0, 35, 308, 5, 2);
    p.cut('#93663e', 3, 36, 302, 3, 1);
    p.rect('#d1a373', 10, 36, 288, 1);
    p.rect('#634029', 8, 37, 292, 1);

    for (const x of [2, 298]) {
      p.cut('#302217', x, 4, 8, 34, 3);
      p.cut('#9a7249', x + 1, 5, 6, 31, 2);
      p.rect('#d4ac77', x + 2, 8, 1, 23);
      p.rect('#63422b', x + 5, 8, 1, 23);
      rivet(p, x + 2, 9);
      rivet(p, x + 2, 27);
    }
  });

  const pusherHousing = pixelTexture('fixed pusher motor housing', 288, 18, (p) => {
    for (const x of [0, 194]) {
      p.cut('#281a10', x, 2, 94, 16, 5);
      p.cut('#925d3c', x, 0, 94, 14, 5);
      p.rect('#b78052', x + 6, 1, 82, 2);
      p.rect('#d7a974', x + 7, 1, 80, 1);
      p.rect('#683f29', x + 8, 5, 78, 6);
      p.rect('#ac744d', x + 9, 11, 76, 2);
      p.rect('#4a2d1d', x + 8, 13, 78, 2);
    }
    p.rect('#535032', 94, 0, 100, 3);
    p.rect('#b28b58', 96, 0, 96, 1);
    p.poly('#67432d', [[87, 3], [97, 3], [102, 15], [93, 15]]);
    p.poly('#67432d', [[201, 3], [191, 3], [186, 15], [195, 15]]);
    p.rect('#be9360', 92, 5, 2, 8);
    p.rect('#be9360', 194, 5, 2, 8);
    for (const x of [28, 248]) {
      p.cut('#c29155', x, 5, 12, 11, 2);
      p.cut('#2a1b10', x + 2, 6, 8, 10, 2);
      p.rect('#865237', x + 3, 7, 6, 7);
    }
    for (const x of [11, 80, 202, 271]) rivet(p, x, 6);
  });

  const pusher = pixelTexture('upper brass shelf with aligned blade edge', 288, 43, (p) => {
    p.poly('#27190f', [[8, 1], [280, 1], [288, 43], [0, 43]]);
    p.poly('#9a633d', [[13, 0], [275, 0], [285, 32], [3, 32]]);
    p.poly('#c88c57', [[15, 2], [273, 2], [281, 28], [7, 28]]);
    p.poly('#ad733e', [[17, 4], [271, 4], [279, 27], [9, 27]]);
    p.poly('#855824', [[26, 7], [262, 7], [270, 26], [18, 26]]);
    p.poly('#b0732a', [[29, 9], [259, 9], [267, 24], [21, 24]]);
    p.poly('#cb8a36', [[41, 11], [247, 11], [252, 22], [36, 22]]);
    p.rect('#db9e51', 29, 8, 230, 1);
    p.rect('#6e4926', 20, 26, 248, 2);
    p.rect('#d09949', 9, 28, 270, 1);
    p.rect('#9f6128', 6, 29, 276, 8);
    p.rect('#734f2a', 4, 37, 280, 3);
    p.rect('#ad7a3e', 1, 40, 286, 1);
    p.rect('#d8a556', 0, 41, 288, 1);
    p.rect('#ffe2a1', 0, 42, 288, 1);
    for (const x of [27, 247]) {
      p.cut('#a1724d', x, 1, 14, 8, 2);
      p.rect('#523723', x + 3, 3, 8, 4);
      p.rect('#d1a26e', x + 3, 2, 8, 1);
    }
    for (const x of [12, 44, 124, 159, 239, 271]) rivet(p, x, 31);
  });

  const shutter = pixelTexture('armored rolling shutter', 288, 221, (p) => {
    p.rect('#30261a', 0, 0, 288, 221);
    for (let row = 0; row < 13; row++) {
      const y = row * 17;
      p.rect('#b08b60', 0, y, 288, 1);
      p.rect(row % 2 ? '#64543b' : '#6d583d', 0, y + 1, 288, 10);
      p.rect('#54432e', 0, y + 9, 288, 4);
      p.rect('#3c2d20', 0, y + 13, 288, 3);
      p.rect('#302116', 0, y + 16, 288, 1);
      const offset = (12 - row) * 3;
      p.poly('#c59c6a22', [[42 + offset, y + 1], [82 + offset, y + 1], [74 + offset, y + 9], [34 + offset, y + 9]]);
    }
    for (const x of [2, 278]) {
      p.rect('#372a1e', x, 0, 8, 221);
      p.rect('#a5845b', x + 1, 0, 2, 221);
      p.rect('#715b42', x + 4, 0, 1, 221);
    }
    p.rect('#c69c6a', 10, 215, 268, 2);
    p.rect('#87573c', 10, 217, 268, 3);
    p.rect('#2b1e13', 10, 220, 268, 1);
    for (const x of [15, 269]) rivet(p, x, 213, true);
  });

  return { cabinet, reelOverlay, counterTrim, pusherHousing, pusher, shutter };
}
