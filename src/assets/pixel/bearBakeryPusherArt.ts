import { pixelTexture } from './cabinetArt.ts';

type Painter = Parameters<Parameters<typeof pixelTexture>[3]>[0];

export const PAYOUT_COIN_ANGLE = -Math.PI / 12;

function drawWheat(p: Painter, x: number, y: number) {
  p.poly('#96501d', [[x, y + 12], [x + 11, y], [x + 13, y + 1], [x + 2, y + 14]]);
  for (const [dx, dy] of [[2, 9], [5, 6], [8, 3]] as const) {
    p.poly('#ffe7a0', [[x + dx, y + dy], [x + dx - 1, y + dy - 4],
      [x + dx + 1, y + dy - 5], [x + dx + 3, y + dy - 2]]);
    p.poly('#ffcb57', [[x + dx, y + dy + 1], [x + dx + 4, y + dy - 1],
      [x + dx + 6, y + dy], [x + dx + 4, y + dy + 2]]);
  }
}

function drawWalletFace(p: Painter, width: number, height: number) {
  p.cut('#512810', 0, 2, width, height - 2, 6);
  p.cut('#b26a1f', 1, 1, width - 2, height - 2, 5);
  p.cut('#ffdb72', 1, 0, width - 2, height - 5, 5);
  p.cut('#ad601c', 3, 2, width - 6, height - 8, 4);
  p.cut('#e9a32a', 4, 3, width - 8, height - 10, 3);
  p.rect('#fff1a8', 7, 1, 5, 1);
  for (let x = 6; x < width - 5; x += 3) p.rect('#e6a544', x, height - 4, 1, 2);
  drawWheat(p, (width - 14) / 2, Math.floor((height - 19) / 2));
}

function drawCoinEdge(p: Painter, gold: boolean) {
  p.cut('#51311b', 0, 0, 20, 8, 3);
  p.cut(gold ? '#e6a32c' : '#ae8545', 1, 1, 18, 5, 2);
  p.rect(gold ? '#ffdf77' : '#e8c77a', 4, 1, 12, 1);
  for (let x = 3; x < 18; x += 2) p.rect(gold ? '#975019' : '#795335', x, 4, 1, 2);
}

export function createBearBakeryCoins() {
  const walletCoin = pixelTexture('bakery gold wheat coin', 22, 23, (p) => drawWalletFace(p, 22, 23));
  const walletCoinEdge = pixelTexture('bakery gold coin edge', 20, 8, (p) => drawCoinEdge(p, true));
  const trayCoin = pixelTexture('bakery gold payout coin', 24, 26, (p) => drawWalletFace(p, 24, 26));
  const coin = pixelTexture('bakery brass bear paw token', 16, 16, (p) => {
    p.pattern([
      '.....dddddd.....', '...ddhhhhhhdd...', '..dhhhggghhhgd..', '.dhhggggggggld.',
      '.dhggkggkgggld.', 'dhggkkggkkgggld', 'dhgkggggggkggld', 'dhggggkkgggggld',
      'dhgggkkkkggggld', 'dhggkkkkkkgggld', '.dlggkkkkgggld.', '.dllggggggglld.',
      '..dlllllllled..', '...delileled....', '.....ddddd......', '................',
    ], { d: '#4c321d', h: '#f0ce83', g: '#caa057', k: '#50351f', l: '#9d743b', e: '#79502c', i: '#c89652' }, 0, 0);
  });
  const coinEdge = pixelTexture('bakery brass token edge', 20, 8, (p) => drawCoinEdge(p, false));
  return { walletCoin, walletCoinEdge, trayCoin, coin, coinEdge };
}

const prizePixels = {
  chip: [
    '...dddddddd...', '..dhhcchhhhd..', '.dhcgggggcchd.', 'dhcgggggggcchd',
    'dhggggcggggghd', 'dcgggchcggggcd', 'dcggchhhcgggcd', 'dhgggchcgggghd',
    'dhcgggcgggcchd', '.dhcgggggcchd.', '..dlhcchhlld..', '...dddddddd...',
  ],
  ball: [
    '.......dddd.......', '......drrrd.......', '....ddrhrbrdd.....',
    '...dccrrrbrccd....', '..dcccrbbbccccd...', '.dcccccbdccccccd..',
    '.dcycccycccyccyd..', 'drrccccycccyyrrrd.', 'drrrccyrrrryrrrrd.',
    'drrrrcyrrrrrrrrsd.', 'drrrprrrrrrrrsssd.', 'drrrpprrrrrsssssd.',
    '.dgrrrprrssssggd..', '.dgggrrssssgggd...', '..dggggggggggd....',
    '...ddssssssdd.....', '.....dddddd.......', '..................',
  ],
  // The saved "key" piece still completes the same pair bonus.
  key: [
    '.....dddddd.......', '...ddrrrccrdd.....', '..dccrrrccrrd.....',
    '..dccrrrccrrd.....', '.drrrcccrrccd.....', '.drrrcccrrccddd...',
    '.drrrcccrrcrrrdd..', '.dcccrrrccrrcrrd..', '.dcccrrrccrrccld..',
    '.dcccrrrccccccld..', '.drrrcccrrrccldd..', '.drrrcccrrrlld....',
    '..drrccclllld.....', '..ddllllllld......', '...dcccccccd......',
    '...dchchchcd......', '...dchchchcd......', '...ddddddddd......',
  ],
} as const;

const prizeColors = {
  chip: { d: '#381e16', h: '#ffad75', c: '#ffedb2', g: '#bb5936', l: '#803c28' },
  ball: {
    d: '#3d1320', r: '#c82949', b: '#8e1932', p: '#e74558', s: '#9e1d39',
    c: '#fff0cf', y: '#edc68d', h: '#ff9a8e', g: '#edaa41',
  },
  key: { d: '#3c1c15', r: '#c73227', c: '#ffe2aa', l: '#8b231d', h: '#cf9656' },
};

function createBearBakeryPrize(piece: keyof typeof prizePixels) {
  const pixels = prizePixels[piece];
  const label = {
    chip: 'bakery prize chip',
    ball: 'bakery strawberry cream reward ball',
    key: 'bakery gingham oven mitt',
  }[piece];
  return pixelTexture(label, Math.max(...pixels.map((row) => row.length)), pixels.length,
    (p) => p.pattern(pixels, prizeColors[piece], 0, 0));
}

function createBearBakeryCoinTower(premium = false) {
  const layers = premium ? 7 : 4;
  const layerStep = 4;
  const coinHeight = 12;
  const face = premium ? '#ffcf45' : '#eba33b';
  const rim = premium ? '#fff29c' : '#ffda79';
  const edge = premium ? '#cc861e' : '#ad611e';
  const label = premium ? 'bakery tall wheat gold coin tower' : 'bakery short wheat gold coin tower';
  return pixelTexture(label, 24, coinHeight + (layers - 1) * layerStep, (p) => {
    // Paint the lowest coin first so each visible rim keeps its curved underside.
    for (let layer = layers - 1; layer >= 0; layer--) {
      const y = layer * layerStep;
      p.poly('#4c2916', [[7, y], [17, y], [22, y + 2], [24, y + 5], [24, y + 8],
        [21, y + 10], [16, y + 12], [8, y + 12], [3, y + 10], [0, y + 8], [0, y + 5], [2, y + 2]]);
      p.poly(edge, [[2, y + 4], [22, y + 4], [23, y + 7], [21, y + 9], [16, y + 11],
        [8, y + 11], [3, y + 9], [1, y + 7]]);
      p.poly(rim, [[7, y + 1], [17, y + 1], [21, y + 2], [23, y + 5],
        [21, y + 7], [16, y + 9], [8, y + 9], [3, y + 7], [1, y + 5], [3, y + 2]]);
      p.poly(face, [[7, y + 2], [17, y + 2], [21, y + 4], [21, y + 5], [17, y + 7],
        [7, y + 7], [3, y + 5], [3, y + 4]]);
      p.rect(face, 12, y + 9, 5, 1);
      p.rect(rim, 17, y + 8, 1, 2);
      p.rect(face, 19, y + 7, 1, 2);
    }
    p.pattern(['.......w...', '.....w.w...', '...w.wwww..', '..wwwwww...', '.wwwwww....', 'ww.w.......'],
      { w: '#8b4b19' }, 7, 2);
  });
}

export function createBearBakeryPrizes() {
  return {
    chip: createBearBakeryPrize('chip'),
    ball: createBearBakeryPrize('ball'),
    key: createBearBakeryPrize('key'),
    tower: createBearBakeryCoinTower(),
    premiumTower: createBearBakeryCoinTower(true),
  };
}
