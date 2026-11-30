import { ink, pixelTexture } from './cabinetArt';

// Each hexadecimal digit pair encodes one five-pixel glyph row.
const rows: Record<string, string> = {
  A: '0e11111f111111', B: '1e11111e11111e', C: '0f10101010100f',
  D: '1e11111111111e', E: '1f10101e10101f', F: '1f10101e101010',
  G: '0f10101711110f', H: '1111111f111111', I: '1f04040404041f',
  J: '0702020212120c', K: '11121418141211', L: '1010101010101f',
  M: '111b1515111111', N: '11191915131311', O: '0e11111111110e',
  P: '1e11111e101010', Q: '0e11111115120d', R: '1e11111e141211',
  S: '0f10100e01011e', T: '1f040404040404', U: '1111111111110e',
  V: '11111111110a04', W: '11111115151b11', X: '11110a040a1111',
  Y: '11110a04040404', Z: '1f01020408101f', '!': '04040404040004', ' ': '00000000000000',
};

export function createWordmarkTexture(text: string, maxWidth: number) {
  const letters = Array.from(text.toUpperCase());
  if (letters.length === 0 || letters.some((character) => !rows[character])) {
    return undefined;
  }
  const width = letters.length * 6 - 1;
  if (width + 2 > maxWidth) return undefined;
  const cell = Math.min(4, Math.floor((maxWidth - 2) / width));

  return pixelTexture('pixel marquee lettering', width * cell + 2, cell * 7 + 4, (p) => {
    letters.forEach((character, index) => {
      for (let row = 0; row < 7; row++) {
        const rowBits = Number.parseInt(rows[character]!.slice(row * 2, row * 2 + 2), 16);
        for (let column = 0; column < 5; column++) {
          if (rowBits & (1 << (4 - column))) {
            const x = (index * 6 + column) * cell + 1;
            const y = row * cell + 1;
            p.rect('#795052', x, y + 2, cell, cell);
            p.rect(row < 2 ? ink.cream : row < 5 ? ink.ivory : ink.gold, x, y, cell, cell);
          }
        }
      }
    });
  });
}
