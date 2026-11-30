import type { BattleSnapshot } from './battlePhysics.ts';
import type { BoardLayout, PieceKind } from './boardLayouts.ts';
import type { PusherMotion } from './pusherTiming.ts';

export interface PusherCoin {
  id: number;
  x: number;
  y: number;
  angle: number;
  piece?: PieceKind;
  value?: number;
  tip?: number;
}

export interface PusherReleaseSlot {
  id: number;
  x: number;
  y: number;
}

export type PlannedCoin = PusherReleaseSlot & { drift: number };
export type StoredCoin = [id: number, x: number, y: number, vx: number, vy: number, angle: number, spin: number];
export type StoredPiece = { id: number; piece: PieceKind; value: number };

export interface PusherSnapshot {
  version: 1;
  phase: number;
  motion?: PusherMotion;
  motorCoins?: number;
  remainderMs: number;
  random: number;
  nextId: number;
  pending: PlannedCoin[];
  coins: StoredCoin[];
  layout?: BoardLayout;
  pieces?: StoredPiece[];
  battle?: BattleSnapshot;
}

export interface PusherExit extends PusherCoin {
  kind: 'player' | 'covered' | 'spill';
  velocity?: { x: number; y: number };
  spin?: number;
}

export interface PushProgress {
  elapsed: number;
  slots: PusherReleaseSlot[];
  landed: number;
  recovered: number;
}
