export const STOP_TIMES = [680, 930, 1190] as const;
export const REVEAL_MS = 1370;
export const OPEN_MS = 315;
export const FALL_MS = 400;
export const COIN_INTERVAL_MS = 56;
export const CLOSE_MS = 330;

export function revealAt(dropCount: number): number {
  return REVEAL_MS + (dropCount === 20 ? 390 : 0);
}
