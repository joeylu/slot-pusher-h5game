import { Graphics } from 'pixi.js';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';

export function drawBakeryPanel(x: number, y: number, width: number, height: number, warning = false) {
  const frame = warning ? '#714336' : bakeryInk.olive;
  const trim = warning ? '#be795e' : bakeryInk.brass;
  return new Graphics()
    .chamferRect(x, y + 7, width, height, 14).fill(bakeryInk.shadow)
    .chamferRect(x, y, width, height, 14).fill(frame)
    .chamferRect(x + 3, y + 3, width - 6, height - 9, 11).fill(trim)
    .chamferRect(x + 8, y + 8, width - 16, height - 22, 8).fill(bakeryInk.cocoa)
    .rect(x + 17, y + 3, width - 34, 2).fill('#d9b483')
    .rect(x + 20, y + 12, width - 40, 2).fill(bakeryInk.copper)
    .rect(x + 16, y + 17, 6, 6).rect(x + width - 22, y + 17, 6, 6).fill(bakeryInk.amber);
}

export function createBakeryBearBadge() {
  return new Graphics({ label: 'bear bakery emblem', eventMode: 'none' })
    .chamferRect(-29, -22, 58, 44, 10).fill(bakeryInk.shadow)
    .chamferRect(-27, -21, 54, 41, 9).fill(bakeryInk.copper)
    .chamferRect(-24, -18, 48, 35, 8).fill(bakeryInk.walnut)
    .chamferRect(-18, -8, 12, 12, 3).chamferRect(6, -8, 12, 12, 3).fill('#c27639')
    .chamferRect(-16, -5, 32, 19, 5).fill('#e5a051')
    .chamferRect(-7, 5, 14, 7, 2).fill('#f7cc8b')
    .rect(-8, 1, 3, 3).rect(5, 1, 3, 3).rect(-2, 6, 4, 2).fill(bakeryInk.shadow)
    .chamferRect(-12, -17, 24, 10, 3).rect(-8, -10, 16, 5).fill('#f5deba')
    .rect(-8, -7, 16, 2).fill('#ab603f');
}
