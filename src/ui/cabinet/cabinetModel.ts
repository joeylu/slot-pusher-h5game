import type { SlotWinFrame } from '../../presentation/arcadeEffects';
import type { Stake } from '../../game/rules/slotMath';

export interface CabinetCopy {
  title: string;
  balance: string;
  stake: string;
  spin: string;
  newGame: string;
  continueGame: string;
  soundOn: string;
  soundOff: string;
  rules: string;
  closeRules: string;
  emptyTitle: string;
  language: string;
  pause: string;
  settings?: string;
  reserve?: string;
  insert?: string;
  hold?: string;
  cashOutAction?: string;
  cashOutTitle?: string;
  cashOutCancel?: string;
  cashOutConfirm?: string;
}

export interface CabinetHud {
  screen: 'ready' | 'play' | 'rules' | 'empty';
  balance: number;
  displayBalance?: number;
  stake: Stake;
  canSpin: boolean;
  canContinue: boolean;
  soundOn: boolean;
  coverOpen: number;
  coverPulse?: number;
  phase?: 'idle' | 'spinning' | 'reveal' | 'choose' | 'feeding' | 'closing';
  impact?: number;
  jackpotLight?: number;
  slotJackpotArrival?: number;
  reserve?: number;
  displayReserve?: number;
  selectedAmount?: number;
  canInsert?: boolean;
  canHold?: boolean;
  keys?: number;
  jackpot?: boolean;
  walletPulse?: number;
  largePayout?: boolean;
  payoutLead?: { x: number; y: number };
  reelFocus?: number;
  spinTension?: number;
  slotWin?: SlotWinFrame;
  keyAward?: number;
  caught?: boolean;
  caughtProgress?: number;
  policeProgress?: number;
  idleMotionMs?: number;
  caughtFade?: number;
  saveWarning?: boolean;
  cashOutOpen?: boolean;
  canCashOut?: boolean;
}

export interface CabinetCallbacks {
  selectStake(stake: Stake): void;
  spin(): void;
  newGame(): void;
  continueGame(): void;
  toggleSound(): void;
  toggleLocale(): void;
  pause(): void;
  showRules(): void;
  closeRules(): void;
  settingsChanged?: (open: boolean) => void;
  selectAmount?: (count: number) => void;
  insert?: () => void;
  hold?: () => void;
  requestCashOut?: () => void;
  cancelCashOut?: () => void;
  confirmCashOut?: () => void;
  nudge?: (point: { x: number; y: number }) => void;
}
