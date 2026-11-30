import { Container, Graphics, Sprite } from 'pixi.js';
import { getBearBakerySettlementArt } from '../../assets/pixel/bearBakerySettlementAtlas';

export const SETTLEMENT_WIDTH = 605;
export const SETTLEMENT_HEIGHT = 538;

export function createSettlementFrame(height: number, counterY: number) {
  const { header, leftRail, rightRail, footer, counter } = getBearBakerySettlementArt();
  const frame = new Container({ label: 'illustrated bakery settlement frame', eventMode: 'none' });
  const inside = new Graphics()
    .chamferRect(22, 42, SETTLEMENT_WIDTH - 44, height - 55, 21).fill('#2c1a11')
    .chamferRect(34, 58, SETTLEMENT_WIDTH - 68, height - 96, 18).fill('#3e281a');
  const top = new Sprite(header);
  const bottom = new Sprite({ texture: footer, y: height - footer.height });
  const rails = [leftRail, rightRail].map((texture, index) => {
    const rail = new Sprite({ texture, x: index === 0 ? 0 : SETTLEMENT_WIDTH - texture.width, y: header.height });
    rail.height = height - header.height - footer.height;
    return rail;
  });
  const shelf = new Sprite({ texture: counter, x: (SETTLEMENT_WIDTH - counter.width) / 2, y: counterY });
  frame.addChild(inside, ...rails, top, bottom, shelf);
  return frame;
}

export function drawSettlementTitleAccent(centerY: number) {
  return new Graphics({ eventMode: 'none' })
    .chamferRect(104, centerY - 8, 67, 6, 2)
    .chamferRect(92, centerY + 5, 79, 7, 2)
    .chamferRect(434, centerY - 8, 67, 6, 2)
    .chamferRect(434, centerY + 5, 79, 7, 2).fill('#b16c49');
}

export function drawSettlementMetric(width: number, height: number, labelTab: number) {
  const plate = new Graphics({ eventMode: 'none' })
    .chamferRect(0, 3, width, height, 16).fill('#24160d')
    .chamferRect(1, 0, width - 2, height - 2, 16).fill('#986236')
    .chamferRect(4, 3, width - 8, height - 8, 13).fill('#cb985c')
    .chamferRect(8, 7, width - 16, height - 16, 11).fill('#21150e')
    .chamferRect(12, 10, width - 24, height - 21, 8).fill('#362013')
    .rect(21, 4, width - 42, 2).fill('#eed098');
  if (labelTab > 0) {
    plate.chamferRect(12, 10, labelTab, height - 21, 10).fill('#d5a260')
      .rect(23, 12, labelTab - 22, 2).fill('#ecc58b');
  }
  return plate;
}
