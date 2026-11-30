import { BOARD_KINDS, type BoardKind } from '../physics/boardLayouts.ts';
import { CABINET_NUDGE_MOTION } from '../physics/cabinetNudge.ts';
import type { PusherReleaseSlot, PusherSnapshot, PushProgress } from '../physics/pusherState.ts';
import { PARK_FORWARD_MOTION, SUPPORTED_LIP_MOTION, insertSettleAt } from '../physics/pusherTiming.ts';
import { RESERVE_LIMIT } from '../rules/reserveRules.ts';
import { SLOT_LINES, SLOT_PAYTABLE, STAKE_MIN, STAKE_UNIT, STARTING_BALANCE, type SlotResult, type SlotSymbol, type Stake } from '../rules/slotMath.ts';

export const START_GRID: SlotSymbol[][] = [
  ['cherry', 'bell', 'gem'], ['bar', 'seven', 'citrus'], ['gem', 'plum', 'cherry'],
];

export interface SpinTurn {
  stake: Stake;
  result: SlotResult;
  seed: number;
  elapsed: number;
  paid: boolean;
  boardMotion?: PusherSnapshot['motion'];
}

export interface OpenTable {
  kind: BoardKind;
  keys: number;
  batch: PushProgress | null;
}

export interface Session {
  version: 3;
  balance: number;
  stake: Stake;
  grid: SlotSymbol[][];
  winLines: number[];
  jackpot: boolean;
  reserve: number;
  soundOn: boolean;
  turn: SpinTurn | null;
  table: OpenTable | null;
  nudgeSeed?: number;
  nudgeCount?: number;
  nudge?: { x: number; motion?: typeof CABINET_NUDGE_MOTION };
  endReason?: 'busted' | 'cashed-out';
}

type LegacyPush = PushProgress & { replay: boolean };
type LegacyCore = Pick<Session, 'balance' | 'stake' | 'grid' | 'soundOn'> & { slotWin: number; dropCount: number };
type LegacySession = LegacyCore & {
  version: 1;
  turn: (PushProgress & { stake: Stake; result: SlotResult; phase: 'spinning' | 'pushing' }) | null;
};
type PreviousSession = LegacyCore & Pick<Session, 'reserve' | 'turn' | 'table'> & { version: 2 };

export interface SessionSave {
  session: Session;
  board: PusherSnapshot;
  legacyPush?: LegacyPush;
  legacyInsert?: true;
}

export function newSession(): Session {
  return {
    version: 3, balance: STARTING_BALANCE, stake: 1, grid: START_GRID,
    winLines: [], jackpot: false, reserve: 0, soundOn: true, turn: null, table: null,
  };
}

export function canResumeSession(save: SessionSave | null): save is SessionSave {
  if (!save || save.session.endReason !== undefined) return false;
  const { balance, turn, table } = save.session;
  return balance >= STAKE_MIN || Boolean(turn || save.legacyPush || table);
}

const pieces = ['coin', 'chip', 'ball', 'key', 'tower'];
const fixtures = ['rail', 'block', 'spill', 'bumper', 'magnet', 'vent', 'gate', 'vault'];
const nonnegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const count = (value: unknown): value is number => nonnegative(value) && Number.isSafeInteger(value);
const stake = (value: unknown): value is Stake => value === 1 || value === 2 || value === 3;
const unit = (value: unknown): value is number => nonnegative(value) && value <= 1;
const symbol = (value: unknown): value is SlotSymbol => typeof value === 'string' && Object.prototype.hasOwnProperty.call(SLOT_PAYTABLE, value);

function grid(value: unknown): value is SlotSymbol[][] {
  return Array.isArray(value) && value.length === 3 && value.every((row) => Array.isArray(row) && row.length === 3 && row.every(symbol));
}

function validLines(value: unknown): value is number[] {
  return Array.isArray(value) && value.length <= SLOT_LINES.length
    && value.every((line) => count(line) && line < SLOT_LINES.length) && new Set(value).size === value.length;
}

function validResult(result: SlotResult, bet: Stake): boolean {
  return Boolean(result && grid(result.grid) && count(result.win) && count(result.extra) && count(result.tier)
    && validLines(result.winLines) && result.dropCount === bet + result.extra && result.dropCount <= RESERVE_LIMIT);
}

function validProgress(progress: PushProgress): boolean {
  return nonnegative(progress.elapsed) && count(progress.landed) && count(progress.recovered)
    && Array.isArray(progress.slots) && progress.slots.length <= RESERVE_LIMIT && progress.landed <= progress.slots.length
    && progress.slots.every((slot) => slot && count(slot.id) && unit(slot.x) && unit(slot.y));
}

function validPending(board: PusherSnapshot, slots: PusherReleaseSlot[]): boolean {
  return board.pending.length === slots.length
    && slots.every((slot) => board.pending.some((pending) => pending.id === slot.id && pending.x === slot.x && pending.y === slot.y));
}

function validBoard(board: PusherSnapshot): boolean {
  if (board?.version !== 1 || !count(board.nextId) || !count(board.phase) || !count(board.random) || !nonnegative(board.remainderMs)
    || !Array.isArray(board.coins) || board.coins.length > 400 || !Array.isArray(board.pending) || board.pending.length > RESERVE_LIMIT
    || !board.coins.every((coin) => Array.isArray(coin) && coin.length === 7 && count(coin[0]) && coin.every(Number.isFinite))
    || !board.pending.every((coin) => coin && count(coin.id) && unit(coin.x) && unit(coin.y) && Number.isFinite(coin.drift))) return false;
  if (board.motion === PARK_FORWARD_MOTION || board.motion === SUPPORTED_LIP_MOTION) {
    if (board.phase !== 0 || (board.motorCoins !== undefined
      && (!count(board.motorCoins) || board.motorCoins > RESERVE_LIMIT))) return false;
  } else if (board.motion !== undefined || board.motorCoins !== undefined) return false;
  if (board.layout !== undefined && (!board.layout || !BOARD_KINDS.includes(board.layout.kind)
    || !unit(board.layout.leftWall) || !unit(board.layout.rightWall) || !Array.isArray(board.layout.features)
    || board.layout.features.length >= 40 || !board.layout.features.every((feature) =>
      feature && unit(feature.x) && unit(feature.y) && unit(feature.width) && unit(feature.height)
      && (feature.kind === undefined || fixtures.includes(feature.kind))
      && (!('id' in feature) || count(feature.id))
      && (!('requiredHits' in feature) || (count(feature.requiredHits) && feature.requiredHits >= 1 && feature.requiredHits <= 32))
      && (!('angle' in feature) || Number.isFinite(feature.angle))))) return false;
  if (board.pieces !== undefined && (!Array.isArray(board.pieces) || board.pieces.length > board.coins.length
    || !board.pieces.every((piece) => piece && count(piece.id) && pieces.includes(piece.piece)
      && count(piece.value) && piece.value <= 200))) return false;
  const battle = (board as { battle?: unknown }).battle;
  return battle === undefined || validBattle(battle);
}

function validBattle(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const { fixtures: states, tick, charges, vaultOpened, struckCoins, heavyStrike } = value as {
    fixtures?: Array<{ id: unknown; hits: unknown; cooldown: unknown; spent: unknown }>;
    tick?: unknown; charges?: unknown; vaultOpened?: unknown; struckCoins?: unknown; heavyStrike?: unknown;
  };
  return count(tick) && count(charges) && typeof vaultOpened === 'boolean' && (struckCoins === undefined || count(struckCoins))
    && (heavyStrike === undefined || typeof heavyStrike === 'boolean')
    && Array.isArray(states) && states.length < 40
    && states.every((state) => state && count(state.id) && count(state.hits) && count(state.cooldown) && typeof state.spent === 'boolean');
}

function validActivity(session: Session | PreviousSession, board: PusherSnapshot): boolean {
  const { turn, table } = session;
  if (!count(session.reserve) || session.reserve > RESERVE_LIMIT) return false;
  if (turn !== null && (!turn || table !== null || !stake(turn.stake) || !nonnegative(turn.elapsed)
    || !count(turn.seed) || turn.seed > 0xffffffff || typeof turn.paid !== 'boolean'
    || (turn.boardMotion !== undefined && turn.boardMotion !== PARK_FORWARD_MOTION && turn.boardMotion !== SUPPORTED_LIP_MOTION)
    || !validResult(turn.result, turn.stake))) return false;
  if (table !== null && (!table || table.kind !== board.layout?.kind || !count(table.keys)
    || table.keys > 2 || (table.batch !== null && !table.batch))) return false;
  const batch = table?.batch;
  return batch ? validProgress(batch) && batch.slots.length > 0
    && (board.motion === undefined || board.motorCoins === batch.slots.length)
    && batch.elapsed <= insertSettleAt(batch.slots.length, board.motion) && validPending(board, batch.slots)
    : board.pending.length === 0 && (board.motorCoins ?? 0) === 0;
}

function validNudgeState(session: Session, board: PusherSnapshot): boolean {
  const { nudgeSeed, nudgeCount, nudge, endReason, table, turn } = session;
  if (nudgeSeed === undefined) return nudgeCount === undefined && nudge === undefined && endReason === undefined;
  if (!count(nudgeSeed) || nudgeSeed > 0xffffffff || !count(nudgeCount)) return false;
  if (endReason !== undefined) {
    return (endReason === 'cashed-out' || (endReason === 'busted' && nudgeCount > 0))
      && nudge === undefined && turn === null && table === null && session.reserve === 0;
  }
  return nudge === undefined || Boolean(nudge && unit(nudge.x) && nudgeCount > 0 && table && !table.batch && board.motion
    && (nudge.motion === undefined || nudge.motion === CABINET_NUDGE_MOTION));
}

export function readSessionSave(value: unknown): SessionSave | null {
  if (!value || typeof value !== 'object') return null;
  const { session, board, replay } = value as { session: Session | LegacySession | PreviousSession; board: PusherSnapshot; replay?: 1 };
  if (!session || !count(session.balance) || !stake(session.stake) || !grid(session.grid)
    || typeof session.soundOn !== 'boolean' || !validBoard(board)) return null;
  if (session.version === 3) {
    return validLines(session.winLines) && typeof session.jackpot === 'boolean' && validActivity(session, board)
      && validNudgeState(session, board)
      ? { session, board } : null;
  }
  if ((session.version !== 1 && session.version !== 2) || !count(session.balance * STAKE_UNIT)
    || !count(session.slotWin) || !count(session.dropCount) || session.dropCount > RESERVE_LIMIT) return null;
  const migrated: Session = {
    ...newSession(), balance: session.balance * STAKE_UNIT, stake: session.stake,
    grid: session.grid, winLines: session.slotWin > 0 ? scanWinLines(session.grid) : [],
    jackpot: session.slotWin > 0 && session.dropCount === RESERVE_LIMIT, soundOn: session.soundOn,
  };
  if (session.version === 1) return migrateOriginal(session, migrated, board, replay === 1);
  if (!validActivity(session, board)) return null;
  migrated.reserve = session.reserve;
  if (session.turn) migrated.turn = { ...session.turn, result: scaleLegacyWin(session.turn.result) };
  if (session.table) {
    const { kind, keys, batch } = session.table;
    migrated.table = { kind, keys, batch };
  }
  return migrated.table?.batch ? { session: migrated, board, legacyInsert: true } : { session: migrated, board };
}

function scaleLegacyWin(result: SlotResult): SlotResult {
  return { ...result, win: result.win * STAKE_UNIT };
}

function scanWinLines(symbols: SlotSymbol[][]): number[] {
  return SLOT_LINES.flatMap(([left, middle, right], i) =>
    symbols[left][0] === symbols[middle][1] && symbols[left][0] === symbols[right][2] ? [i] : []);
}

function migrateOriginal(legacy: LegacySession, session: Session, board: PusherSnapshot, replay: boolean): SessionSave | null {
  const { turn } = legacy;
  if (!turn) return turn === null ? { session, board } : null;
  if (!stake(turn.stake) || !validResult(turn.result, turn.stake) || !validProgress(turn)) return null;
  if (turn.phase === 'spinning') {
    session.turn = {
      stake: turn.stake, result: scaleLegacyWin(turn.result), elapsed: turn.elapsed,
      paid: legacy.slotWin > 0, seed: (board.random ^ board.nextId) >>> 0,
    };
    return { session, board };
  }
  if (turn.phase !== 'pushing' || turn.slots.length !== turn.result.dropCount || (replay && !validPending(board, turn.slots))) return null;
  return { session, board, legacyPush: { slots: turn.slots, elapsed: turn.elapsed, landed: turn.landed, recovered: turn.recovered, replay } };
}
