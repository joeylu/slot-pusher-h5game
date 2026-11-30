import { Container, Graphics, Sprite } from 'pixi.js';
import type { createCabinetView } from '../ui/cabinet/createCabinetView';
import type { SlotWinFrame, SlotWinGrade } from './arcadeEffects';
import { SLOT_LINES, SLOT_REELS, type SlotSymbol } from '../game/rules/slotMath';
import { REVEAL_MS, STOP_TIMES } from '../game/session/roundTiming';

type View = ReturnType<typeof createCabinetView>;
const RAMP_IN_MS = 150;
const RAMP_OUT_MS = 180;
const FINAL_REEL = STOP_TIMES.length - 1;
const WAITING_START = STOP_TIMES[FINAL_REEL - 1];
const WAITING_END = STOP_TIMES[FINAL_REEL];
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const WIN_SYMBOL_STYLE = {
  small: { zoom: 0.23, edge: 0.74, light: 0.24 },
  medium: { zoom: 0.28, edge: 0.86, light: 0.30 },
  big: { zoom: 0.34, edge: 0.96, light: 0.37 },
  jackpot: { zoom: 0.38, edge: 1, light: 0.43 },
} satisfies Record<SlotWinGrade, { zoom: number; edge: number; light: number }>;

function stopForGrid(column: number, grid: SlotSymbol[][]): number {
  const strip = SLOT_REELS[column];
  return strip.findIndex((_, stop) => grid.every((row, index) => row[column] === strip[(stop + index) % strip.length]));
}

function easedTravel(elapsed: number, duration: number, distance: number): number {
  if (elapsed <= 0) return 0;
  if (elapsed >= duration) return distance;
  const speed = distance / (duration - (RAMP_IN_MS + RAMP_OUT_MS) / 2);
  if (elapsed < RAMP_IN_MS) return speed * elapsed ** 2 / (2 * RAMP_IN_MS);
  const remaining = duration - elapsed;
  if (remaining < RAMP_OUT_MS) return distance - speed * remaining ** 2 / (2 * RAMP_OUT_MS);
  return speed * (elapsed - RAMP_IN_MS / 2);
}

export function createReels(view: View) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { reelCenters, reelCellWidth, reelCellHeight } = view.layout;
  const symbolSize = Math.min(reelCellWidth * 0.6, reelCellHeight * 0.85);
  const columns = STOP_TIMES.map((_, column) => {
    const layer = new Container({ label: 'reel symbols', eventMode: 'none' });
    const ghosts = Array.from({ length: 5 }, () => new Sprite({ texture: view.textures.symbols.cherry, anchor: 0.5 }));
    const symbols = Array.from({ length: 5 }, () => new Sprite({ texture: view.textures.symbols.cherry, anchor: 0.5 }));
    const outlines = Array.from({ length: 5 }, () => new Sprite({
      texture: view.textures.symbolOutlines.cherry, anchor: 0.5, visible: false,
    }));
    const highlights = Array.from({ length: 5 }, () => new Sprite({
      texture: view.textures.symbols.cherry, anchor: 0.5, blendMode: 'add', tint: 0xffce91, visible: false,
    }));
    layer.addChild(...ghosts, ...outlines, ...symbols, ...highlights);
    view.reelLayer.addChild(layer);
    const { x, y } = reelCenters[0][column];
    return { ghosts, outlines, symbols, highlights, x, y };
  });
  const pendingMatch = new Graphics({ label: 'matching stopped reel symbols', eventMode: 'none', visible: false });
  const finalLamps = [0, 1, 2, 3, 4].map((index) => {
    const { x, y } = columns[FINAL_REEL];
    const lampY = y + 383 - index * 93;
    return new Graphics({ label: 'final reel lamp', alpha: 0, eventMode: 'none' })
      .chamferRect(x + 120, lampY - 12, 17, 24, 4).fill('#9d5a23')
      .chamferRect(x + 123, lampY - 9, 11, 18, 3).fill('#faae48')
      .rect(x + 126, lampY - 6, 4, 7).fill('#fff0bd');
  });
  view.reelLayer.addChild(pendingMatch, ...finalLamps);

  let evaluatedGrid: SlotSymbol[][] | undefined;
  let evaluatedOrigin: SlotSymbol[][] | undefined;
  let reelStarts: { tape: SlotSymbol[]; distance: number }[] = [];
  let hasPendingMatch = false;

  function drawPendingMatch(grid: SlotSymbol[][]): void {
    const cells = new Set<number>();
    for (const [first, second] of SLOT_LINES) {
      if (grid[first][0] !== grid[second][1]) continue;
      cells.add(first * 3);
      cells.add(second * 3 + 1);
    }
    hasPendingMatch = cells.size > 0;
    pendingMatch.clear();
    for (const index of cells) {
      const { x, y } = reelCenters[Math.floor(index / 3)][index % 3];
      pendingMatch.chamferRect(x - 123, y - 62, 246, 124, 14)
        .stroke({ color: '#ce863b', width: 5 })
        .rect(x - 73, y - 60, 146, 3).fill('#ffd38e');
    }
  }

  function draw(
    grid: SlotSymbol[][], elapsed = REVEAL_MS, origin: SlotSymbol[][] = grid,
    winningLines: readonly number[] = [], win?: SlotWinFrame,
  ): void {
    if (grid !== evaluatedGrid || origin !== evaluatedOrigin) {
      evaluatedGrid = grid;
      evaluatedOrigin = origin;
      drawPendingMatch(grid);
      reelStarts = SLOT_REELS.map((strip, column) => {
        const stop = Math.max(0, stopForGrid(column, grid));
        const distance = 14 + column * 6;
        const tape = Array.from({ length: distance + 5 }, (_, index) => strip[(stop + index - 1 + strip.length) % strip.length]);
        for (let row = 0; row < 3; row++) {
          tape[1 + row] = grid[row][column];
          tape[1 + distance + row] = origin[row][column];
        }
        return { tape, distance };
      });
    }
    const waiting = hasPendingMatch && elapsed >= WAITING_START && elapsed < WAITING_END;
    const waitingProgress = clamp01((elapsed - WAITING_START) / (WAITING_END - WAITING_START));
    const still = reducedMotion.matches;
    const winFade = win?.fade ?? 0;
    pendingMatch.visible = waiting;
    pendingMatch.alpha = still ? 0.75 : 0.48 + waitingProgress * 0.52;
    finalLamps.forEach((lamp, index) => {
      lamp.alpha = !waiting ? 0 : still ? 0.65 : 0.18 + 0.82 * clamp01(waitingProgress * 6 - index);
    });

    for (let column = 0; column < columns.length; column++) {
      const stoppedAt = STOP_TIMES[column];
      const spinning = elapsed < stoppedAt;
      const { tape, distance } = reelStarts[column];
      const { symbols, ghosts, outlines, highlights, x, y } = columns[column];
      // Only the already stopped symbols can trigger this longer-looking brake.
      const brake = column === FINAL_REEL && waiting && !still ? 42 * Math.sin(Math.PI * waitingProgress) ** 2 : 0;
      const travel = spinning ? easedTravel(elapsed + brake, stoppedAt, distance) : distance;
      const pace = spinning ? (travel - easedTravel(elapsed + brake - 16, stoppedAt, distance)) / 16 : 0;
      const streak = still ? 0 : clamp01((pace - 0.008) / 0.022);
      const passed = Math.floor(travel);
      const slide = spinning ? travel - passed : 0;
      const stopAge = elapsed - stoppedAt;
      const stopProgress = stopAge / (column === FINAL_REEL ? 178 : 138);
      const stopHit = stopProgress >= 0 && stopProgress < 1 ? (1 - stopProgress) ** 2 : 0;
      const rebound = still ? 0 : (column === FINAL_REEL ? 40 : 29) * stopHit * Math.sin(stopProgress * Math.PI * 3);
      for (let index = 0; index < symbols.length; index++) {
        const row = index - 1;
        const sprite = symbols[index];
        const ghost = ghosts[index];
        const outline = outlines[index];
        const highlight = highlights[index];
        sprite.visible = spinning || (row >= 0 && row < 3);
        ghost.visible = sprite.visible && streak > 0.04;
        outline.visible = highlight.visible = false;
        if (!sprite.visible) continue;
        const symbol = spinning ? tape[1 + distance - passed + row] : grid[row][column];
        sprite.texture = view.textures.symbols[symbol];
        const winLine = spinning ? -1 : winningLines.findIndex((line) => SLOT_LINES[line]?.[column] === row);
        const isWinner = winLine >= 0;
        const style = isWinner && win ? WIN_SYMBOL_STYLE[win.grade] : undefined;
        const cellDelay = win?.grade === 'small' ? column * 64 : win?.grade === 'medium' ? column * 27 : 0;
        const age = win ? win.age - winLine * win.lineBeatMs - cellDelay : 0;
        const envelope = style ? (still ? 1 : clamp01((age + 10) / 34)) * winFade : 0;
        const spring = still || age < 0 ? 0 : clamp01(1 - Math.abs(age - 53) / 82);
        const pop = still ? 0.27 : 0.59 + 0.41 * spring;
        const lift = style ? 32 * style.zoom * envelope * spring : 0;
        const size = symbolSize * (1 + (style?.zoom ?? 0) * envelope * pop);
        sprite.width = size * (1 - streak * 0.12);
        sprite.height = size * (1 + streak * 0.27);
        sprite.tint = winningLines.length > 0 && !isWinner ? 0xa28870 : streak > 0.35 ? 0xe7c59d : 0xffffff;
        sprite.position.set(x, Math.round(y + (row + slide) * reelCellHeight + rebound - lift));
        if (style && envelope > 0) {
          outline.texture = view.textures.symbolOutlines[symbol];
          outline.setSize(sprite.width * outline.texture.width / sprite.texture.width,
            sprite.height * outline.texture.height / sprite.texture.height);
          outline.position.set(sprite.x, sprite.y);
          outline.alpha = style.edge * envelope;
          outline.visible = true;
          highlight.texture = sprite.texture;
          highlight.setSize(sprite.width, sprite.height);
          highlight.position.set(sprite.x, sprite.y);
          highlight.alpha = style.light * envelope * (still ? 0.55 : pop);
          highlight.visible = true;
        }
        if (ghost.visible) {
          ghost.texture = sprite.texture;
          ghost.setSize(sprite.width, size * (1.2 + streak * 0.25));
          ghost.tint = 0xef9a54;
          ghost.alpha = streak * 0.33;
          ghost.position.set(x, sprite.y - Math.round(48 * streak));
        }
      }
    }
  }

  return { draw };
}
