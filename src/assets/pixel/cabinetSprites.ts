import type { CanvasSource, Texture } from 'pixi.js';
import { pixelTexture } from './cabinetArt';
import { createBearBakeryCoins, createBearBakeryPrizes } from './bearBakeryPusherArt';

export type CabinetSymbol = 'cherry' | 'seven' | 'gem' | 'plum' | 'bell' | 'citrus' | 'bar';

function createSymbolOutline(symbol: Texture<CanvasSource>) {
  const source = symbol.source.resource as HTMLCanvasElement;
  const context = source.getContext('2d');
  if (!context) throw new Error('Could not read the reel symbol canvas.');
  const { width, height } = source;
  const { data } = context.getImageData(0, 0, width, height);
  const radius = 3;
  function opaque(x: number, y: number) {
    return x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] >= 128;
  }

  return pixelTexture('winning pastry edge ' + symbol.label, width + radius * 2, height + radius * 2, (p) => {
    for (let y = -radius; y < height + radius; y++) {
      for (let x = -radius; x < width + radius; x++) {
        if (opaque(x, y)) continue;
        let nearest = radius ** 2 + 1;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const distance = dx * dx + dy * dy;
            if (distance < nearest && opaque(x + dx, y + dy)) nearest = distance;
          }
        }
        if (nearest <= 2) p.rect('#fff0b8', x + radius, y + radius, 1, 1);
        else if (nearest <= 5) p.rect('#ffbd63d9', x + radius, y + radius, 1, 1);
        else if (nearest <= 9) p.rect('#e78a3d5e', x + radius, y + radius, 1, 1);
      }
    }
  });
}

export function createCabinetSprites() {
  // Saved slot IDs remain stable. Their artwork follows the existing payout order.
  const cherry = pixelTexture('bakery toast', 48, 48, (p) => {
    const crust = [[6, 12], [12, 7], [20, 7], [24, 9], [29, 7], [36, 7], [42, 12],
      [44, 19], [40, 24], [39, 41], [9, 41], [8, 24], [4, 20]] as const;
    p.poly('#3f2118', crust);
    p.poly('#bc682b', [[7, 14], [13, 9], [21, 9], [24, 11], [29, 9], [35, 9], [40, 14],
      [42, 20], [38, 23], [37, 39], [11, 39], [10, 23], [6, 20]]);
    p.poly('#f2b356', [[9, 14], [14, 10], [21, 10], [24, 12], [30, 10], [35, 10], [40, 15],
      [39, 20], [35, 23], [35, 36], [13, 36], [13, 22], [8, 19]]);
    p.cut('#ffe5aa', 13, 14, 22, 21, 4);
    p.rect('#edc486', 17, 19, 3, 2);
    p.rect('#edc486', 26, 27, 3, 2);
    p.rect('#f4cc8e', 20, 31, 2, 2);
  });
  const citrus = pixelTexture('bakery croissant', 48, 48, (p) => {
    p.poly('#422317', [[3, 30], [5, 23], [11, 16], [17, 10], [23, 7], [31, 8], [37, 13],
      [43, 21], [46, 31], [44, 39], [38, 39], [28, 33], [19, 32], [10, 37], [4, 36]]);
    p.poly('#ac5828', [[5, 29], [8, 23], [15, 15], [23, 9], [31, 10], [36, 15], [42, 23],
      [44, 31], [42, 37], [37, 36], [28, 31], [19, 30], [10, 35], [6, 34]]);
    p.poly('#e69a42', [[6, 28], [10, 21], [17, 15], [23, 10], [29, 11], [35, 16],
      [40, 22], [42, 29], [37, 30], [29, 27], [19, 27], [11, 32], [7, 32]]);
    p.poly('#ffc974', [[12, 21], [16, 17], [20, 17], [21, 26], [17, 28], [15, 22]]);
    p.poly('#ffd381', [[23, 12], [29, 12], [33, 15], [34, 22], [30, 27], [24, 26], [26, 20]]);
    p.poly('#ffc36a', [[36, 18], [40, 23], [40, 28], [36, 30], [34, 29], [37, 23]]);
    p.rect('#be6a32', 8, 29, 3, 3);
    p.rect('#ffd184', 39, 31, 3, 2);
  });
  const plum = pixelTexture('bakery matcha roll', 48, 48, (p) => {
    p.cut('#35301c', 4, 8, 40, 34, 10);
    p.cut('#63723c', 6, 10, 36, 30, 8);
    p.cut('#89954b', 7, 11, 31, 26, 7);
    p.poly('#a4aa58', [[9, 18], [16, 12], [26, 13], [33, 19], [33, 32], [26, 37],
      [15, 36], [9, 31]]);
    p.poly('#f2db9d', [[11, 21], [17, 17], [25, 17], [30, 21], [31, 28], [27, 33],
      [19, 33], [15, 29], [15, 24], [20, 21], [25, 22], [26, 26], [23, 28], [20, 27],
      [21, 25], [19, 25], [19, 28], [22, 30], [26, 29], [27, 24], [24, 20], [18, 20], [13, 24], [11, 26]]);
    p.rect('#a8ac56', 15, 13, 7, 1);
    p.rect('#505e35', 35, 30, 5, 3);
  });
  const bell = pixelTexture('bakery caramel pudding', 48, 48, (p) => {
    p.cut('#423126', 3, 33, 42, 9, 4);
    p.cut('#baa18a', 5, 33, 38, 7, 3);
    p.cut('#f4e4c2', 7, 32, 34, 6, 3);
    p.poly('#62321c', [[11, 14], [14, 10], [34, 10], [37, 14], [40, 34], [35, 37],
      [13, 37], [8, 34]]);
    p.poly('#d18a3c', [[13, 15], [35, 15], [38, 33], [34, 35], [13, 35], [10, 32]]);
    p.poly('#f9ca67', [[14, 16], [28, 16], [31, 33], [13, 33], [11, 31]]);
    p.cut('#91451e', 12, 11, 24, 11, 3);
    p.rect('#91451e', 28, 18, 5, 6);
    p.rect('#91451e', 15, 17, 4, 5);
    p.cut('#b9652c', 14, 11, 20, 6, 2);
    p.rect('#efac5f', 16, 12, 11, 1);
    p.rect('#ffe4a3', 13, 27, 3, 5);
  });
  const gem = pixelTexture('bakery strawberry cake', 48, 48, (p) => {
    p.poly('#502719', [[5, 25], [25, 14], [33, 14], [45, 22], [45, 40], [6, 42]]);
    p.poly('#f3e2b4', [[7, 25], [26, 16], [33, 16], [43, 22], [41, 25], [8, 29]]);
    p.poly('#e7a458', [[8, 28], [43, 25], [43, 38], [8, 40]]);
    p.poly('#fff0c5', [[8, 29], [43, 26], [43, 31], [8, 34]]);
    p.poly('#b74745', [[8, 34], [43, 31], [43, 34], [8, 37]]);
    p.rect('#f18166', 16, 34, 6, 2);
    p.rect('#f18166', 30, 33, 6, 2);
    p.cut('#892b2b', 23, 6, 14, 14, 4);
    p.cut('#ce473d', 24, 8, 12, 10, 3);
    p.rect('#ffac79', 25, 10, 2, 2);
    p.rect('#f7c67b', 29, 14, 1, 1);
    p.poly('#617847', [[28, 8], [28, 4], [31, 6], [34, 4], [33, 8]]);
  });
  const bar = pixelTexture('bakery bear bun', 48, 48, (p) => {
    p.cut('#4d291b', 5, 8, 14, 17, 4);
    p.cut('#4d291b', 29, 8, 14, 17, 4);
    p.cut('#4d291b', 5, 15, 38, 27, 8);
    p.cut('#b96532', 7, 10, 12, 15, 4);
    p.cut('#b96532', 29, 10, 12, 15, 4);
    p.cut('#c87534', 7, 17, 34, 23, 7);
    p.cut('#efaa58', 8, 17, 31, 19, 6);
    p.cut('#f9ce87', 14, 28, 20, 10, 4);
    p.rect('#603328', 16, 23, 3, 4);
    p.rect('#603328', 29, 23, 3, 4);
    p.rect('#633728', 22, 30, 4, 2);
    p.rect('#633728', 23, 32, 2, 2);
    p.rect('#f2b76d', 9, 12, 4, 3);
    p.rect('#f2b76d', 35, 12, 4, 3);
  });
  const seven = pixelTexture('bakery birthday cake', 48, 48, (p) => {
    p.cut('#593027', 3, 37, 42, 7, 3);
    p.cut('#e3bd78', 5, 37, 38, 5, 2);
    p.cut('#783b30', 7, 23, 34, 17, 5);
    p.cut('#bd6451', 9, 25, 30, 13, 4);
    p.cut('#f6d4a5', 8, 22, 32, 7, 3);
    p.rect('#f6d4a5', 12, 26, 3, 5);
    p.rect('#f6d4a5', 31, 26, 4, 4);
    p.cut('#c68c61', 15, 15, 19, 10, 3);
    p.cut('#fff0c5', 15, 15, 19, 6, 3);
    p.cut('#db8d56', 18, 29, 12, 8, 2);
    p.rect('#633728', 20, 31, 2, 2);
    p.rect('#633728', 26, 31, 2, 2);
    p.rect('#633728', 23, 34, 2, 1);
    p.rect('#b84e50', 22, 9, 4, 9);
    p.rect('#f8a27c', 22, 10, 2, 6);
    p.cut('#ed9b36', 21, 3, 6, 7, 2);
    p.rect('#ffe383', 23, 5, 2, 3);
  });

  const spark = pixelTexture('stepped spark stamp', 7, 7, (p) => {
    p.pattern(['...x...', '...h...', '..xwx..', 'xhwgwhx', '..xwx..', '...h...', '...x...'], {
      x: '#f6b766', h: '#ffdb8b', w: '#fff2c7', g: '#ffffff',
    }, 0, 0);
  });
  const symbols: Record<CabinetSymbol, typeof cherry> = { cherry, seven, gem, plum, bell, citrus, bar };
  const symbolOutlines = {} as Record<CabinetSymbol, Texture>;
  for (const name of Object.keys(symbols) as CabinetSymbol[]) {
    symbolOutlines[name] = createSymbolOutline(symbols[name]);
  }
  return { symbols, symbolOutlines, prizes: createBearBakeryPrizes(), ...createBearBakeryCoins(), spark };
}
