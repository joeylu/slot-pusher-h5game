import { ART_SCALE } from '../../assets/pixel/cabinetArt';
import { DESIGN_WIDTH } from '../../config/layout';
import { BOARD_DEPTH } from '../../game/physics/boardLayouts';
import { RESERVE_LIMIT } from '../../game/rules/reserveRules';
import { STAKES } from '../../game/rules/slotMath';

export const reserveRowY = [522, 551] as const;
export const reserveColumns = 10;
export const cabinetHeightScale = 0.9;
const boardBounds = { x: 108, y: 837, width: 864, height: 534 };
export const stakeRowBounds = { x: 34, y: 582, width: 156, height: 50, gap: 5 };
export const stakeButtonWidth = 48;
export const walletWidth = 128;
export const walletX = (DESIGN_WIDTH / ART_SCALE - walletWidth) / 2;
export const walletCoinX = 12;
export const walletCoinY = 34;
export const mittDisplayX = walletX + walletWidth + 5;
export const mittDisplayY = 24;
export const mittSlotWidth = 13;
export const mittSlotY = 4;
export const mittSlotHeight = 14;
export const mittSlotOffsets = [3, 18] as const;
export const toCabinetPixels = (value: number) => value * ART_SCALE;
export const reelWindow = { x: toCabinetPixels(35), y: toCabinetPixels(72), width: toCabinetPixels(290), height: toCabinetPixels(171) };

export const cabinetLayout = {
  reelCenters: [300, 471, 642].map((y) => [249, 540, 831].map((x) => ({ x, y }))),
  reelCellWidth: 291,
  reelCellHeight: 171,
  reelRibbonOutlets: [
    { x: reelWindow.x + toCabinetPixels(16), y: reelWindow.y + reelWindow.height / 2 },
    { x: reelWindow.x + reelWindow.width - toCabinetPixels(16), y: reelWindow.y + reelWindow.height / 2 },
  ] as const,
  board: boardBounds,
  frontLip: boardBounds.y + boardBounds.height * 1.98 / BOARD_DEPTH,
  feedShelfOffset: -23 * ART_SCALE,
  mouth: { x: 540, y: 810 },
  tray: { x: 540, y: 1437 },
  walletIntake: { x: toCabinetPixels(walletX + walletCoinX), y: toCabinetPixels(walletCoinY) },
  mittSockets: mittSlotOffsets.map((left) => ({
    x: toCabinetPixels(mittDisplayX + left + mittSlotWidth / 2),
    y: toCabinetPixels(mittDisplayY + mittSlotY + mittSlotHeight / 2),
  })),
  reserveStakeOrigins: STAKES.map((_, index) => ({
    x: toCabinetPixels(stakeRowBounds.x + index * (stakeButtonWidth + stakeRowBounds.gap) + stakeButtonWidth / 2),
    y: toCabinetPixels(stakeRowBounds.y + stakeRowBounds.height / 2),
  })) as readonly { x: number; y: number }[],
  reserveSlots: reserveRowY.flatMap((rowY) =>
    Array.from({ length: reserveColumns }, (_, column) => ({
      x: toCabinetPixels(45 + column * 30),
      y: toCabinetPixels(rowY + 14),
    })),
  ).slice(0, RESERVE_LIMIT),
  collectionSlots: Array.from({ length: 20 }, (_, index) => ({
    x: (57 + index * 13) * ART_SCALE,
    y: (492 + (index % 3)) * ART_SCALE,
  })) as readonly { x: number; y: number }[],
};
