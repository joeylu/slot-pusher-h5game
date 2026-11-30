import { Container, type PointData } from 'pixi.js';
import { subscribeToLocaleChanges, translate } from '../../services/localization';
import type { RoundControls } from '../../app/gameRuntime';
import type { PrizeReceiptRow } from '../../ui/cabinet/bakeryPrizeReceiptView';
import { createCabinetNudgeView } from '../../ui/cabinet/cabinetNudgeView';
import { createCabinetEffectsPreview, type CabinetEffectsGroup } from '../../ui/cabinet/cabinetEffectsPreview';
import { createResultPanelController, type ResultState } from '../../ui/panels/resultPanel';
import { OUTER_LAMP_BOOST } from '../../ui/cabinet/cabinetLampMotion';
import { createArcadeEffects, type SlotWinGrade } from '../../presentation/arcadeEffects';
import { createBoard, PREMIUM_TOWER_VALUE, type BattleFeatureKind, type BoardFeature, type BoardKind } from '../physics/boardLayouts';
import { createBoardPresentation } from '../../presentation/boardPresentation';
import { createCabinetAudio } from '../../presentation/cabinetAudio';
import { advanceCabinetNudge, CABINET_NUDGE_MOTION, CABINET_NUDGE_SETTLE_MS, CABINET_STRONG_PULSE_TIMES, CABINET_STRONG_SHAKE_MS,
  createCabinetNudgeInput, drawCabinetNudge, type CabinetNudgeGrade } from '../physics/cabinetNudge';
import { createCoinView, type TrayReward, type TrayRewardCue } from '../../presentation/coinView';
import type { BattleEvent } from '../physics/battlePhysics';
import { toggleCabinetLocale } from '../../presentation/cabinetCopy';
import type { PusherExit, PusherSnapshot, PushProgress } from '../physics/pusherState';
import { SUPPORTED_LIP_MOTION, insertSettleAt } from '../physics/pusherTiming';
import { advanceInsertBatch } from '../physics/pusherTurn';
import { createReels } from '../../presentation/reels';
import { creditReserve, RESERVE_LIMIT, resolvePusherAwards, type PushAwards } from '../rules/reserveRules';
import { CLOSE_MS, OPEN_MS, STOP_TIMES, revealAt } from './roundTiming';
import { restorePlaySession } from './restorePlaySession';
import type { OpenTable, Session, SessionSave, SpinTurn } from './session';
import { affordableStake, SLOT_LINES, SLOT_PAYTABLE, spinSlot, STAKE_MIN, STAKE_UNIT, walletStake, type SlotSymbol, type Stake } from '../rules/slotMath';
import { createTable } from '../../presentation/tableView';
import { createWalletPayout, type PayoutReceipt, type TrayDrop } from '../../presentation/walletPayout';

const SHOW_EFFECTS_PREVIEW = false;
const MAX_NUDGE_FRAME_MS = 250;
const LAST_STOP_MS = STOP_TIMES[STOP_TIMES.length - 1];
const NO_ACTION_DELAY_MS = 950;
const LARGE_WALLET_PAYOUT = 100;
const BUSTED_FADE_MS = 360;
const BUSTED_PRESENTATION_MS = CABINET_STRONG_SHAKE_MS * OUTER_LAMP_BOOST;
const LANDING_CUES = ['land', 'land-alt', 'land-soft'] as const;
const KNOCK_CUES = { light: 'knock-light', medium: 'knock-mid' } as const;
const SHAKE_CUES = ['knock-heavy', 'shake-metal', 'shake-coins', 'shake'] as const;
const REEL_MISS_DELAY_MS = 82;
const PAYLINE_PITCHES = [0, 4, 7, 9, 12] as const;
const REEL_RUN_CUES = ['reel-gear-fast', 'reel-gear-mid', 'reel-run'] as const;
const REEL_STOP_CUES = ['stop', 'reel-stop-middle', 'reel-last'] as const;
const SLOT_PAYOUT_FEEDBACK = {
  small: { delay: 90, impact: 0.41, waves: 1, coinLimit: 6 },
  medium: { delay: 150, impact: 0.62, waves: 1, coinLimit: 10 },
  big: { delay: 205, impact: 0.83, waves: 2, coinLimit: 16 },
  jackpot: { delay: 290, impact: 1, waves: 3, coinLimit: 20 },
} satisfies Record<SlotWinGrade, { delay: number; impact: number; waves: number; coinLimit: number }>;
const SLOT_WIN_CUES = {
  small: { melody: 'win', accent: undefined, volume: 0.68, ribbon: 0.78 },
  medium: { melody: 'win-medium', accent: 'win-chord-mid', volume: 0.73, ribbon: 0.83 },
  big: { melody: 'win-big', accent: 'win-chord-big', volume: 0.82, ribbon: 0.87 },
  jackpot: { melody: 'jackpot', accent: 'win-chord-jackpot', volume: 0.92, ribbon: 0.93 },
} as const;

export async function playSession(
  root: HTMLElement, round: RoundControls, checkpoint: SessionSave | null,
  startCue: 'start' | 'continue' | 'restart',
  rememberSession: (checkpoint: SessionSave) => void,
) {
  const restored = await restorePlaySession(checkpoint);
  const { pusher, session, nudgeSeed } = restored;
  let { insertAnchor, pendingBoardAwards } = restored;

  let selectedAmount = 1;
  let spinReservePreview = session.turn ? previewBaseReserve(session.reserve, session.turn) : undefined;
  let showRules = false;
  let cashOutOpen = false;
  let destroyed = false;
  let ending = false;
  let motionClock = 0;
  let visibleMittCount = session.table?.batch ? pendingBoardAwards.keys : session.table?.keys ?? 0;
  let coverOpen = session.table ? 1 : 0;
  let closing = false;
  let noActionFor = 0;
  let impact = 0;
  let trayPulse = 0;
  let jackpotLight = 0;
  let slotJackpotArrival = 0;
  let traySoundDelay = 0;
  let reserveCelebrationCount = 0;
  let reserveSoundDelay = 0;
  let walletPulse = 0;
  let walletAwardHold = 0;
  let payoutLead: PointData | undefined;
  let keyAward = 0;
  let walletSoundDelay = 0;
  let trailDelay = 0;
  let collectSoundAt = -1000;
  let landingSoundAt = -1000;
  let nextCoinContactAt = 0;
  let nudgeSoundAt = -1000;
  let nudgeElapsed = 0;
  let nudgeAnchor: PusherSnapshot | null = null;
  let nudgeImpulseSeed = 0;
  let strongStartedAt: number | undefined;
  let resetNudgeClock = false;
  let busted: { elapsed: number; impulseSeed: number; x: number } | undefined;
  const nudgeInput = createCabinetNudgeInput();
  const battleSounds = new Map<BattleEvent['kind'] | 'gate-hit', number>();
  let motorAdvancing = false;
  let resultCuePlayed = false;
  const audio = createCabinetAudio(() => !destroyed && session.soundOn);
  const { sound } = audio;
  const wallet = createWalletPayout();
  const localEffects = SHOW_EFFECTS_PREVIEW && import.meta.env.DEV;
  const previewWallet = localEffects ? createWalletPayout() : undefined;
  let previewUntil = 0;
  let previewGrid: SlotSymbol[][] | undefined;
  let previewLines: number[] = [];
  let previewBoard = false;
  let previewRevealAt: number | undefined;
  let previewReelStops: { age: number; next: number } | undefined;
  let previewShake: { age: number; mode: 'strong' | 'caught' | 'police' } | undefined;
  let previewResult: ReturnType<typeof createResultPanelController> | undefined;
  let previewKeys: number | undefined;
  const jackpotReceipts = new WeakSet<PayoutReceipt>();
  let boardPayoutReceipt = session.table?.batch ? wallet.begin(pendingBoardAwards.amount) : undefined;

  const { app, view, destroy } = await createTable(root, {
    selectStake, selectAmount, spin, insert, hold, newGame, nudge: knockCabinet, continueGame() {},
    requestCashOut, cancelCashOut, confirmCashOut,
    showRules: () => {
      if (interactive() && !cashOutOpen && previewUntil === 0 && !previewResult) {
        showRules = true;
        sound('ui-open');
        draw();
      }
    },
    closeRules,
    settingsChanged: (open) => sound(open ? 'ui-open' : 'ui-close'),
    toggleSound,
    toggleLocale: () => { if (interactive() && !cashOutOpen) { sound('select'); toggleCabinetLocale(); } },
    pause: pauseRound,
  });
  const reels = createReels(view);
  const camera = createBoardPresentation(view.root, view.layout.board, {
    pusher: view.pusherLayer, coins: view.coinLayer,
  });
  const coinView = createCoinView(view, pusher, window.matchMedia('(prefers-reduced-motion: reduce)'));
  const effects = createArcadeEffects(view.effectsLayer, view.textures.spark, camera.effectsLayer, view.reserveEffectsLayer,
    { layer: view.reelCelebrationLayer, resultLayer: view.slotResultLayer,
      outlet: view.layout.mouth, reelOutlets: view.layout.reelRibbonOutlets });
  const nudgeView = createCabinetNudgeView(view.root);
  const overlayScale = 1.9;
  const overlay = new Container();
  overlay.scale.set(overlayScale);
  const effectsPreview = localEffects ? createCabinetEffectsPreview(previewGroups(), canPreviewEffects) : undefined;
  if (effectsPreview) {
    effectsPreview.view.position.set(24, app.screen.height - 24);
    app.stage.addChild(effectsPreview.view);
  }
  app.stage.addChild(overlay);
  round.setPauseOverlayHost({
    parent: overlay, ticker: app.ticker, width: app.screen.width / overlayScale, height: app.screen.height / overlayScale,
    playSound(event) {
      if (event === 'result-empty' || event === 'result-cash' || event === 'busted-result') {
        if (resultCuePlayed) return;
        resultCuePlayed = true;
        sound(event);
      } else if (event === 'resume') {
        sound('ui-resume');
      } else if (event === 'menu') {
        sound('ui-close');
      }
    },
  });

  const unsubscribeSound = audio.observeSettings();

  function closeRules(): void {
    if (!interactive() || !showRules) return;
    showRules = false;
    sound('ui-close');
    draw();
  }
  function previewBaseReserve(reserve: number, turn: SpinTurn) {
    return creditReserve(reserve, Math.min(turn.stake, turn.result.dropCount)).reserve;
  }

  function visibleReserve() {
    return Math.max(0, (spinReservePreview ?? session.reserve) - coinView.pendingReserve());
  }

  function winningPaths(turn: SpinTurn) {
    return turn.result.winLines.map((index) => SLOT_LINES[index]
      .map((row, column) => view.layout.reelCenters[row][column]));
  }

  function rememberCheckpoint(override?: Partial<Session>, board = insertAnchor ?? nudgeAnchor ?? pusher.snapshot()): void {
    // A running insert or nudge continues from its replay anchor.
    rememberSession(structuredClone({ session: { ...session, ...override }, board }));
  }

  function interactive(): boolean {
    return !destroyed && !ending && !busted && app.ticker.speed > 0;
  }

  function controlsReady(): boolean {
    return interactive() && previewUntil === 0 && !previewResult && !previewWallet?.pending()
      && !cashOutOpen && !session.nudge && !showRules && !view.isSettingsOpen();
  }

  function canPreviewEffects(): boolean {
    return controlsReady() && !session.turn && !session.table?.batch && !closing
      && !wallet.pending() && !coinView.hasPendingPayout() && !coinView.pendingReserve() && !effects.slotWinFrame();
  }

  function canNudge(): boolean {
    const table = session.table;
    return controlsReady() && Boolean(table && !table.batch && pusher.motion) && coverOpen === 1 && !closing
      && coinView.pendingReserve() === 0 && !coinView.hasPendingPayout() && !wallet.pending();
  }

  function showNudge(grade: CabinetNudgeGrade, x: number): void {
    nudgeView.shake(grade, x);
    if (grade === 'strong') {
      strongStartedAt = Date.now();
      return;
    }
    const now = performance.now();
    if (grade !== 'light' || now - nudgeSoundAt >= 78) {
      sound(KNOCK_CUES[grade], 1, grade === 'light' ? 0.45 : 0.67);
      nudgeSoundAt = now;
    }
  }

  function playShakePulses(previous: number, next: number, caught = false): void {
    for (const [index, at] of CABINET_STRONG_PULSE_TIMES.entries()) {
      if (at < previous || at >= next) continue;
      sound(SHAKE_CUES[index], caught ? 0.84 : 1, index === 0 ? 0.67 : 0.55);
    }
  }

  function knockCabinet(point: { x: number }): void {
    if (previewUntil > 0 || previewResult) return;
    if (busted) return;
    if (!interactive() || cashOutOpen || showRules || view.isSettingsOpen()) return;
    const board = view.layout.board;
    const x = Math.max(0, Math.min(1, (point.x - board.x) / board.width));
    if (!canNudge()) {
      nudgeInput.reset();
      showNudge('light', x);
      return;
    }
    const grade = nudgeInput.tap(performance.now());
    if (grade !== 'strong') {
      showNudge(grade, x);
      return;
    }

    const attempt = (session.nudgeCount ?? 0) + 1;
    const { caught, impulseSeed } = drawCabinetNudge(nudgeSeed, attempt);
    const anchor = pusher.canonicalizeTurnStart();
    if (caught) {
      session.nudgeCount = attempt;
      session.endReason = 'busted';
      busted = { elapsed: 0, impulseSeed, x };
      view.root.interactiveChildren = false;
      view.effectsLayer.visible = false;
      camera.effectsLayer.visible = false;
      camera.reset();
      rememberCheckpoint({ table: null, reserve: 0 }, anchor);
      showNudge('strong', x);
      audio.stopMusic();
      sound('busted-alarm');
      draw();
      return;
    }

    const table = session.table;
    if (!table) return;
    session.nudgeCount = attempt;
    session.nudge = { x, motion: CABINET_NUDGE_MOTION };
    nudgeAnchor = anchor;
    nudgeElapsed = 0;
    nudgeImpulseSeed = impulseSeed;
    pendingBoardAwards = resolvePusherAwards([], table.keys);
    collectSoundAt = -1000;
    boardPayoutReceipt = wallet.begin();
    showNudge('strong', x);
    draw();
  }

  function pauseRound(): void {
    if (!interactive() || cashOutOpen) return;
    nudgeInput.reset();
    nudgeView.resetShake(true);
    resetNudgeClock = true;
    round.pause();
  }

  function canCashOut(): boolean {
    return interactive() && previewUntil === 0 && !previewResult && !showRules && !view.isSettingsOpen()
      && !session.turn && !session.table?.batch && !session.nudge && !closing
      && (!session.table || coverOpen === 1) && !wallet.pending() && !coinView.hasPendingPayout()
      && coinView.pendingReserve() === 0;
  }

  function requestCashOut(): void {
    if (cashOutOpen || !canCashOut()) return;
    cashOutOpen = true;
    sound('ui-open');
    nudgeInput.reset();
    nudgeView.resetShake(true);
    resetNudgeClock = true;
    draw();
  }

  function cancelCashOut(): void {
    if (!cashOutOpen || ending) return;
    cashOutOpen = false;
    sound('ui-close');
    draw();
  }

  function confirmCashOut(): void {
    if (!cashOutOpen || !canCashOut()) return;
    sound('cash-confirm');
    ending = true;
    session.endReason = 'cashed-out';
    session.table = null;
    session.reserve = 0;
    rememberCheckpoint();
    cashOutOpen = false;
    draw();
    round.finish('cash-out', session.balance);
  }

  function canSpin(): boolean {
    return controlsReady() && !session.turn && !session.table && !closing
      && !wallet.pending() && session.balance >= walletStake(session.stake);
  }

  function canInsert(): boolean {
    return controlsReady() && !closing && Boolean(session.table && !session.table.batch) && coverOpen === 1
      && wallet.trayAmount() === 0 && !coinView.hasPendingPayout()
      && coinView.pendingReserve() === 0
      && selectedAmount <= session.reserve && pusher.canPlanRelease(selectedAmount);
  }

  function canHold(): boolean {
    return controlsReady() && !closing && Boolean(session.table && !session.table.batch) && coverOpen === 1
      && coinView.pendingReserve() === 0
      && (session.balance >= STAKE_MIN || !wallet.pending())
      && (session.balance >= STAKE_MIN || !hasUsableReserve()) && !coinView.hasPendingPayout();
  }

  function hasUsableReserve(): boolean {
    return session.reserve > 0 && pusher.canPlanRelease(1);
  }

  function selectStake(stake: Stake): void {
    if (!controlsReady() || session.turn || session.table || closing || session.balance < walletStake(stake)) return;
    session.stake = stake;
    sound('select');
    draw();
  }

  function selectAmount(count: number): void {
    const available = Math.min(visibleReserve(), session.reserve);
    if (!interactive() || cashOutOpen || session.nudge || !session.table || showRules || view.isSettingsOpen() || !available) return;
    const selection = Math.min(available, Math.max(1, Math.round(count)));
    if (selection === selectedAmount) return;
    selectedAmount = selection;
    sound('select');
    draw();
  }

  function toggleSound(): void {
    if (!interactive() || cashOutOpen) return;
    session.soundOn = !session.soundOn;
    audio.setCabinetSoundEnabled(session.soundOn);
    sound('select');
    draw();
  }

  function spin(): void {
    if (!canSpin()) return;
    nudgeInput.reset();
    const stake = session.stake;
    const result = spinSlot(stake, Math.random);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    session.balance -= walletStake(stake);
    session.winLines = [];
    session.jackpot = false;
    effects.clearSlotWin();
    const turn: SpinTurn = { stake, result, seed, elapsed: 0, paid: false, boardMotion: SUPPORTED_LIP_MOTION };
    session.turn = turn;
    impact = 0.28;
    sound('pull');
    startReelSounds(0);
    spinReservePreview = previewBaseReserve(session.reserve, turn);
    coinView.queueReserveFill(session.reserve, spinReservePreview, [view.layout.reserveStakeOrigins[stake - 1]]);
    const finalReserve = creditReserve(session.reserve, turn.result.dropCount);
    // If this spin fits only its base coins, celebrate as soon as they settle.
    if (spinReservePreview === finalReserve.reserve) reserveCelebrationCount = finalReserve.added;
    draw();
  }

  function startReelSounds(elapsed: number): void {
    for (const [index, cue] of REEL_RUN_CUES.entries()) {
      if (elapsed < STOP_TIMES[index]) sound(cue, 1, index === 2 ? 0.47 : 0.51, elapsed / 1000);
    }
  }

  function open(turn: SpinTurn): void {
    nudgeInput.reset();
    const board = createBoard(turn.seed, undefined, false, turn.boardMotion ?? 'legacy');
    camera.reset();
    coinView.resetBoard();
    pusher.replaceBoard(board.snapshot);
    const credit = creditReserve(session.reserve, turn.result.dropCount);
    const afterBase = spinReservePreview ?? session.reserve;
    if (credit.reserve > afterBase) {
      const winningCells = [...new Set(winningPaths(turn).flat())];
      coinView.queueReserveFill(afterBase, credit.reserve, winningCells);
      reserveCelebrationCount = credit.added;
    }
    spinReservePreview = undefined;
    session.reserve = credit.reserve;
    session.grid = turn.result.grid;
    session.winLines = turn.result.winLines;
    session.jackpot = turn.result.dropCount === 20 && turn.result.win > 0;
    session.stake = affordableStake(session.balance, session.stake) ?? 1;
    session.turn = null;
    session.table = { kind: board.kind, keys: 0, batch: null };
    visibleMittCount = 0;
    selectedAmount = 1;
    coverOpen = 0;
    noActionFor = 0;
    sound('cover');
  }

  function insert(): void {
    const table = session.table;
    if (!table || !canInsert()) return;
    const amount = selectedAmount;
    const slots = pusher.planRelease(amount);
    insertAnchor = pusher.canonicalizeTurnStart();
    table.batch = { slots, elapsed: 0, landed: 0, recovered: 0 };
    session.reserve -= amount;
    selectedAmount = Math.max(1, Math.min(amount, session.reserve));
    pendingBoardAwards = resolvePusherAwards([], table.keys);
    collectSoundAt = -1000;
    landingSoundAt = -1000;
    motorAdvancing = false;
    battleSounds.clear();
    boardPayoutReceipt = wallet.begin();
    sound(amount === 1 ? 'insert' : amount < 5 ? 'insert-few' : 'insert-many');
    if (pusher.motion) sound('motor-back', pusher.motion === SUPPORTED_LIP_MOTION ? 1 : 1.15, 0.49);
    const supported = pusher.motion === SUPPORTED_LIP_MOTION;
    effects.release(amount, view.layout.mouth);
    if (!supported) camera.impact('insert', view.layout.mouth, 0.36 + amount / 34);
    draw();
  }

  function hold(): void {
    if (!canHold()) return;
    nudgeInput.reset();
    noActionFor = 0;
    closing = true;
    sound('cover-close');
    if (session.balance >= STAKE_MIN) {
      session.table = null;
    }
    draw();
  }

  function newGame(): void {
    if (session.balance >= STAKE_MIN || session.turn || session.table || ending || wallet.pending()) return;
    finishSession();
  }

  function finishSession(): void {
    if (ending) return;
    ending = true;
    rememberCheckpoint();
    round.finish('insufficient-balance', session.balance);
  }

  function creditWallet(amount: number): void {
    if (!amount) return;
    session.balance += amount;
  }

  function creditSlot(turn: SpinTurn, animate: boolean): void {
    if (turn.paid) return;
    turn.paid = true;
    session.winLines = turn.result.winLines;
    session.jackpot = turn.result.dropCount === 20 && turn.result.win > 0;
    const amount = turn.result.win;
    creditWallet(amount);
    if (!amount) return;
    if (!animate) return;

    const grade = slotWinGrade(turn);
    const cells = [...new Set(winningPaths(turn).flat())];
    const feedback = SLOT_PAYOUT_FEEDBACK[grade];
    const receipt = cells.length > 0
      ? wallet.begin(0, { kind: 'slot', cells, waves: feedback.waves, coinLimit: feedback.coinLimit }, feedback.delay)
      : undefined;
    if (receipt && grade === 'jackpot') jackpotReceipts.add(receipt);
    if (receipt) wallet.credit(receipt, amount);
    showSlotWin(grade, turn.result.grid, turn.result.winLines, amount);
  }

  function showSlotWin(grade: SlotWinGrade, grid: SlotSymbol[][], winLines: readonly number[], amount: number): void {
    const feedback = SLOT_PAYOUT_FEEDBACK[grade];
    impact = feedback.impact;
    if (grade === 'jackpot') jackpotLight = 1;
    if (grade === 'big' || grade === 'jackpot') view.reactCounterBear({ kind: grade === 'jackpot' ? 'jackpot' : 'win' });
    const cues = SLOT_WIN_CUES[grade];
    const premiumSymbol = winLines.some((line) => {
      const symbol = grid[SLOT_LINES[line][0]][0];
      return SLOT_PAYTABLE[symbol] >= SLOT_PAYTABLE.gem;
    });
    const playResult = () => {
      sound(cues.melody, 1, cues.volume);
      if (cues.accent) sound(cues.accent, 1, 0.52);
    };
    if (!winLines.length) {
      playResult();
      return;
    }
    const winningLines = winLines.map((index) => {
      const line = SLOT_LINES[index];
      const points = line.map((row, column) => view.layout.reelCenters[row][column]);
      const symbol = grid[line[0]][0];
      return { points, multiplier: SLOT_PAYTABLE[symbol], symbol };
    });
    view.showWinLights(grade, motionClock, winningLines.map(line => line.symbol));
    effects.win(grade, winningLines, amount, {
      line(index) {
        if (index === 0) sound(premiumSymbol ? 'win-premium-hit' : 'win-common-hit', 1, 0.29);
        if (winLines.length > 1) sound('payline', 2 ** (PAYLINE_PITCHES[index] / 12), index === 0 ? 0.36 : 0.56);
      },
      ribbon: () => sound(grade === 'big' || grade === 'jackpot' ? 'ribbon-grand' : 'ribbon-pop', 1, cues.ribbon),
      result: playResult,
      amountImpact: () => nudgeView.slotReward(grade === 'jackpot'),
    });
  }

  function animateAward(exit: PusherExit, receipt: PayoutReceipt, amount: number, reward?: TrayReward) {
    const drops = wallet.planDrops(receipt, amount);
    const ordinaryCoin = !exit.piece || exit.piece === 'coin';
    const first = ordinaryCoin ? drops.shift() : undefined;
    const destination = ({ slot }: TrayDrop) => slot === null
      ? { at: view.layout.tray }
      : { at: view.layout.collectionSlots[slot], slot };
    const landing = first ? destination(first) : undefined;
    return coinView.queueExit(exit, () => {
      if (first) wallet.land(receipt, first);
      coinView.queueTrayDeposits(landing?.at ?? view.layout.tray, drops.map((drop) => ({
        ...destination(drop), arrive: () => wallet.land(receipt, drop),
      })));
    }, landing, reward);
  }

  function markCoinContacts(): void {
    if (motionClock < nextCoinContactAt) return;
    const contacts = pusher.sampleCoinContacts();
    if (!contacts.length) return;
    nextCoinContactAt = motionClock + 115;
    const board = view.layout.board;
    for (const at of contacts) {
      effects.coinContact({ x: board.x + at.x * board.width, y: board.y + at.y * board.height }, at.railAngle);
    }
  }

  function updateBatch(table: OpenTable, batch: PushProgress, dt: number): void {
    const plateBeforeStep = pusher.pusherY;
    const gate = pusher.features.find(feature => feature.kind === 'gate');
    const { newlyLanded, exits, landings, battleEvents } = advanceInsertBatch(pusher, batch, dt);
    const board = view.layout.board;
    if (!motorAdvancing && pusher.motion && pusher.pusherY > plateBeforeStep) {
      motorAdvancing = true;
      const speed = pusher.motion === SUPPORTED_LIP_MOTION ? 1 : 92 / 50;
      sound('motor-forward', speed, 0.53);
      sound('motor-pressure', speed, 0.62);
    }
    const forwardStop = pusher.forwardStopY - 0.0001;
    if (plateBeforeStep < forwardStop && pusher.pusherY >= forwardStop) {
      const stopAt = { x: board.x + board.width / 2, y: board.y + board.height * pusher.pusherY };
      effects.railStop({ x: board.x + 18, y: stopAt.y }, { x: board.x + board.width - 18, y: stopAt.y });
      if (pusher.motion) {
        effects.land(stopAt, 0.52);
        if (pusher.motion === SUPPORTED_LIP_MOTION) camera.impact('stop', stopAt, 0.8);
        sound('motor-stop');
      }
    }
    for (const [index, coin] of landings.entries()) {
      const first = batch.landed - landings.length + index === 0;
      const landingAt = { x: board.x + coin.x * board.width, y: board.y + coin.y * board.height };
      effects.coinLand(landingAt, first);
      if (first) {
        effects.plateEdge({ x: board.x + board.width / 2, y: board.y + board.height * pusher.pusherY });
        if (pusher.motion === SUPPORTED_LIP_MOTION) camera.impact('insert', landingAt, 0.72);
      }
    }
    if (batch.landed > 0) markCoinContacts();
    for (const event of battleEvents) {
      if (event.kind === 'strike' && pusher.motion === SUPPORTED_LIP_MOTION) continue;
      const fixture = event.kind === 'vault' ? pusher.vaultFeature
        : event.kind === 'break' || event.gateHits !== undefined ? gate : undefined;
      showFixtureImpact(event, fixture);
      const cueGroup = event.gateHits === undefined ? event.kind : 'gate-hit';
      if (batch.elapsed - (battleSounds.get(cueGroup) ?? -1000) < 105) continue;
      battleSounds.set(cueGroup, batch.elapsed);
      playFixtureSound(event);
    }
    if (newlyLanded && batch.elapsed - landingSoundAt >= 52) {
      landingSoundAt = batch.elapsed;
      const heavy = batch.slots.length >= 5 && batch.landed % 4 === 1;
      sound(newlyLanded > 1 || heavy ? 'land-batch' : LANDING_CUES[batch.landed % LANDING_CUES.length], 1, 0.57);
    }
    collectPhysicsExits(table, exits, batch.elapsed);
    if (batch.elapsed < insertSettleAt(batch.slots.length, pusher.motion)) return;
    finishBatch(table);
  }

  function showFixtureImpact(event: BattleEvent, fixture?: Readonly<BoardFeature>): void {
    const { board } = view.layout;
    const at = { x: board.x + event.x * board.width, y: board.y + event.y * board.height };
    const isBumper = event.kind === 'bounce' && event.gateHits === undefined;
    const localFixture = isBumper || event.kind === 'vent' || event.kind === 'vault';
    if (isBumper) coinView.animateFixture('bumper');
    else if (event.kind === 'vent' || event.kind === 'vault') coinView.animateFixture(event.kind);
    effects.battle(event.kind, at, event.strength, event.gateHits, fixture && {
      width: fixture.width * board.width, height: fixture.height * board.height,
      angle: fixture.angle ?? 0, requiredHits: fixture.requiredHits,
    });
    const heavy = event.kind === 'break' || event.kind === 'vault';
    impact = Math.max(impact, heavy ? 1 : Math.min(0.78, 0.28 + event.strength * 0.18));
    if (!localFixture && event.kind !== 'magnet') {
      coinView.kick(event.x, event.y, heavy ? 1 : 0.55);
      camera.impact('impact', at, heavy ? 1 : Math.min(0.91, 0.36 + event.strength * 0.18));
    }
  }

  function playFixtureSound(event: BattleEvent): void {
    if (event.kind === 'strike') {
      sound('strike');
    } else if (event.kind === 'vent') {
      sound('vent');
    } else if (event.kind === 'vault') {
      sound('vault-unlock');
      sound('vault-slam', 1, 0.58);
    } else if (event.kind === 'break') {
      sound('gate-open');
      sound('break', 1, 0.23);
    } else if (event.kind === 'magnet') {
      sound(event.strength > 1 ? 'magnet-out' : 'magnet-in');
    } else {
      const cue = event.gateHits === undefined ? 'bounce' : event.gateHits === 1 ? 'gate-hit' : 'gate-charge';
      sound(cue, 1, 0.52);
    }
  }

  function collectPhysicsExits(table: OpenTable, exits: PusherExit[], elapsed: number): void {
    const { board } = view.layout;
    const receipt = boardPayoutReceipt;
    for (const exit of exits) {
      const award = resolvePusherAwards([exit], pendingBoardAwards.keys, false, pusher.motion, table.kind);
      let rewardCue: TrayRewardCue | undefined;
      if (award.front) {
        if (award.keys > pendingBoardAwards.keys) {
          rewardCue = award.jackpot ? 'key-pair' : 'key-first';
        }
        if (exit.piece === 'tower') {
          const premium = exit.value === PREMIUM_TOWER_VALUE;
          rewardCue = premium ? 'premium-tower' : 'tower';
          sound('tower', 1, premium ? 0.52 : 0.68);
          if (premium) {
            camera.impact('award', { x: board.x + exit.x * board.width, y: view.layout.frontLip });
          }
        }
        if (exit.piece === 'ball') sound('ball-roll', 1, 0.62);
      }
      addBatchAwards(award, elapsed);
      const reward = award.front && exit.piece && exit.piece !== 'coin' ? { amount: award.amount, cue: rewardCue } : undefined;
      const at = receipt && award.amount ? animateAward(exit, receipt, award.amount, reward)
        : coinView.queueExit(exit, () => {}, undefined, reward);
      if (exit.kind === 'spill') {
        effects.spill(at, exit.x < 0.5 ? -1 : 1);
      }
    }
  }

  function updateNudge(table: OpenTable, nudge: NonNullable<Session['nudge']>, dt: number): void {
    const duration = nudge.motion ? CABINET_STRONG_SHAKE_MS : CABINET_NUDGE_SETTLE_MS;
    const next = Math.min(duration, nudgeElapsed + dt);
    const exits = advanceCabinetNudge(pusher, nudgeElapsed, next - nudgeElapsed, nudgeImpulseSeed, nudge.x, nudge.motion);
    if (nudge.motion) playShakePulses(nudgeElapsed, next);
    nudgeElapsed = next;
    collectPhysicsExits(table, exits, nudgeElapsed);
    markCoinContacts();
    if (nudgeElapsed < duration) return;
    delete session.nudge;
    nudgeAnchor = null;
    finishPhysicsPayout(table);
  }

  function addBatchAwards(awards: PushAwards, elapsed: number): void {
    pendingBoardAwards = {
      amount: pendingBoardAwards.amount + awards.amount, keys: awards.keys,
      front: pendingBoardAwards.front + awards.front, spills: pendingBoardAwards.spills + awards.spills,
      coins: pendingBoardAwards.coins + awards.coins,
      jackpot: pendingBoardAwards.jackpot || awards.jackpot,
    };
    if (awards.jackpot) {
      impact = 1;
    } else if (awards.front) {
      impact = Math.max(impact, Math.min(0.72, 0.22 + awards.front * 0.085));
    } else if (awards.spills && elapsed - collectSoundAt > 100) {
      collectSoundAt = elapsed;
      sound('spill', 1, 0.58);
    }
  }

  function finishBatch(table: OpenTable): void {
    if (!pendingBoardAwards.front && !pendingBoardAwards.spills) {
      const { board, frontLip } = view.layout;
      const plate = { x: board.x + board.width / 2, y: board.y + board.height * pusher.pusherY };
      effects.emptyBatch({ x: plate.x, y: Math.min(frontLip, plate.y) });
    }
    if (pusher.motion !== SUPPORTED_LIP_MOTION && !pendingBoardAwards.amount && !pendingBoardAwards.spills) {
      const nearEdge = coinView.tipAtEdge();
      if (nearEdge) {
        effects.land(nearEdge, 0.32);
        sound('bounce', 0.72);
      }
    }
    table.batch = null;
    insertAnchor = null;
    finishPhysicsPayout(table);
  }

  function finishPhysicsPayout(table: OpenTable): void {
    const { amount, keys, coins, front, spills } = pendingBoardAwards;
    if (!front) {
      sound(spills ? 'push-spill-only' : 'push-empty', 1, 0.72);
    } else if (coins > 0) {
      const cue = coins === 1 ? 'push-one' : coins < 5 ? 'push-few' : 'push-many';
      sound(cue, 1, pendingBoardAwards.jackpot ? 0.53 : 0.78);
    }
    const receipt = boardPayoutReceipt;
    boardPayoutReceipt = undefined;
    creditWallet(amount);
    table.keys = keys;
    session.stake = affordableStake(session.balance, session.stake) ?? 1;
    if (receipt) wallet.credit(receipt, amount);
  }

  function showTrayContacts(contacts: ReturnType<typeof coinView.animateExits>): void {
    if (contacts.length > 0) {
      trayPulse = Math.max(trayPulse, Math.min(1, 0.59 + contacts.length * 0.16));
      const coinContact = contacts.find(contact => contact.piece === 'coin');
      if (coinContact) view.reactCounterBear({ kind: 'coin', at: coinContact.at });
      const ordinaryContacts: typeof contacts = [];
      const prizeRows: PrizeReceiptRow[] = [];
      for (const contact of contacts) {
        const { reward, at, piece } = contact;
        const rewardCue = reward?.cue;
        if (piece !== 'coin' && reward && (reward.amount > 0 || rewardCue === 'key-first')) {
          const item = rewardCue === 'premium-tower' ? 'premiumTower' : rewardCue === 'key-pair' ? 'mittPair' : piece;
          prizeRows.push({ item, amount: reward.amount });
        }
        if (rewardCue === 'key-first' || rewardCue === 'key-pair') {
          const pair = rewardCue === 'key-pair';
          view.showTrayPrizeImpact(at, 'prize', motionClock);
          effects.keyReward(at, view.layout.mittSockets[pair ? 1 : 0], pair);
          sound(rewardCue);
          if (reward?.preview) previewKeys = pair ? 2 : 1;
          else visibleMittCount = Math.max(visibleMittCount, pair ? 2 : 1);
          if (pair) keyAward = 1;
        } else if (rewardCue === 'tower' || rewardCue === 'premium-tower') {
          const premium = rewardCue === 'premium-tower';
          view.showTrayPrizeImpact(at, premium ? 'premiumTower' : 'tower', motionClock);
          effects.towerReward(at, premium);
          sound('tower-catch', 1, premium ? 0.58 : 0.74);
          if (premium) {
            jackpotLight = 1;
            sound('tower-premium', 1, 0.85);
          }
        } else if (contact.piece === 'chip' || contact.piece === 'ball') {
          view.showTrayPrizeImpact(at, 'prize', motionClock);
          effects.prize(contact.piece, contact.at);
          sound(contact.piece, 1, 0.76);
        } else {
          ordinaryContacts.push(contact);
        }
      }
      if (prizeRows.length > 0) view.showPrizeReceipt(prizeRows, motionClock);
      const ordinaryCount = ordinaryContacts.length;
      view.showTrayCoinLandings(ordinaryContacts.filter(contact => contact.piece === 'coin'), motionClock);
      effects.collect(ordinaryContacts.map(contact => contact.at));
      if (ordinaryCount > 0 && traySoundDelay <= 0) {
        sound('tray', Math.min(1.2, 0.85 + trayPulse * 0.26), ordinaryCount > 1 ? 0.52 : 0.43);
        traySoundDelay = 100;
      }
    }
  }

  function previewGroups(): CabinetEffectsGroup[] {
    const grades = [['小奖', 'small'], ['中等奖', 'medium'], ['大赢', 'big'], ['大奖', 'jackpot']] as const;
    const board = view.layout.board;
    const center = { x: board.x + board.width / 2, y: board.y + board.height * 0.65 };
    const play = (label: string, action: () => void, duration = 1200, showBoard = false) => [label, () => {
      effects.clearSlotWin();
      previewUntil = motionClock + duration;
      previewBoard = showBoard;
      action();
      draw();
    }] as const;
    const field = (label: string, action: () => void, duration = 1450) => play(label, action, duration, true);
    return [
      ['中奖演出', grades.map(([label, grade]) => play(label, () => previewSlotWin(grade), 4300))],
      ['灯带', [
        ...grades.map(([label, grade]) => play(label, () => view.showWinLights(grade, motionClock, [], true), 2400)),
        play('大奖入账', () => playPreviewPayout(250, true), 2700),
        play('警灯', () => { previewShake = { age: 0, mode: 'police' }; }, BUSTED_PRESENTATION_MS),
      ]],
      ['转轴与推币', [
        play('转轴与未中奖', () => {
          previewGrid = [['bell', 'plum', 'citrus'], ['cherry', 'cherry', 'gem'], ['bar', 'bell', 'seven']];
          previewReelStops = { age: 0, next: 0 };
          startReelSounds(0);
        }, 1750),
        play('开板镜头', () => { previewRevealAt = motionClock; sound('cover'); }, 1950),
        ...([1, 3, 5] as const).map((count) => field(`投币 ×${count}`, () => {
          sound(count === 1 ? 'insert' : count < 5 ? 'insert-few' : 'insert-many');
          sound('motor-back', 1, 0.49);
          effects.release(count, view.layout.mouth);
          camera.impact('insert', view.layout.mouth, 0.36 + count / 34);
        })),
        field('落币', () => {
          effects.coinLand(center, true);
          effects.coinContact(center);
          effects.plateEdge(center);
          camera.impact('insert', center, 0.72);
          sound('land');
        }),
        field('推板到位', () => {
          effects.railStop({ x: board.x + 18, y: center.y }, { x: board.x + board.width - 18, y: center.y });
          effects.land(center, 0.52);
          camera.impact('stop', center, 0.8);
          sound('motor-stop');
        }),
        field('空推', () => { effects.emptyBatch(center); sound('push-empty'); }),
        ...([-1, 1] as const).map(side => field(side < 0 ? '左侧漏' : '右侧漏', () => previewSpill(side))),
        field('收币', () => previewPrize('coin', 0)),
        play('少量入账', () => playPreviewPayout(30), 2300),
        play('大量入账', () => playPreviewPayout(180), 3000),
      ]],
      ['机关', [
        field('撞击', () => previewFixture('strike', 1)),
        field('弹柱', () => previewFixture('bounce', 1, 'bumper')),
        field('磁铁吸附', () => previewFixture('magnet', 0.8, 'magnet')),
        field('磁铁释放', () => previewFixture('magnet', 1.65, 'magnet')),
        field('喷口', () => previewFixture('vent', 1.2, 'vent')),
        field('挡板受击', () => previewFixture('bounce', 0.6, 'gate', 1)),
        field('挡板充能', () => previewFixture('bounce', 0.6, 'gate', 2)),
        field('挡板破坏', () => previewFixture('break', 1.45, 'gate')),
        field('保险库开启', () => previewFixture('vault', 2.4, 'vault')),
      ]],
      ['奖励', [
        field('奖励球', () => previewPrize('ball', 40)),
        field('筹码', () => previewPrize('chip', 25)),
        field('单只手套', () => previewPrize('key', 0, 'key-first')),
        field('手套配对', () => previewPrize('key', 100, 'key-pair')),
        field('普通币塔', () => previewPrize('tower', 60, 'tower')),
        field('高级币塔', () => previewPrize('tower', 420, 'premium-tower')),
        play('储币格点亮', () => { view.landReserveSlot(0); effects.reserveLand(view.layout.reserveSlots[0]); sound('coin'); }),
        ...[3, 6, 10, RESERVE_LIMIT].map(count => play(count === RESERVE_LIMIT ? '储币格填满' : `储币格 ×${count}`, () => {
          view.celebrateReserve(count);
          effects.reserveFinish(count, view.layout.reserveSlots[0], view.layout.reserveSlots[RESERVE_LIMIT - 1]);
          sound(count === RESERVE_LIMIT ? 'reserve-full' : 'coin');
        })),
      ]],
      ['摇晃与结算', [
        play('轻碰', () => showNudge('light', 0.5), 540),
        play('中等摇晃', () => showNudge('medium', 0.5), 700),
        play('连续摇晃', () => startPreviewShake('strong'), CABINET_STRONG_SHAKE_MS),
        play('被警察抓住', () => startPreviewShake('caught'), BUSTED_PRESENTATION_MS),
        play('普通结算', () => showPreviewResult('game_complete')),
        play('金币耗尽', () => showPreviewResult('game_over')),
      ]],
    ];
  }

  function previewSlotWin(grade: SlotWinGrade): void {
    const symbol = ({ small: 'cherry', medium: 'plum', big: 'gem', jackpot: 'seven' } as const)[grade];
    const count = { small: 1, medium: 2, big: 3, jackpot: 5 }[grade];
    const grid = session.grid.map(row => [...row]);
    previewLines = SLOT_LINES.map((_, index) => index).slice(0, count);
    for (const index of previewLines) {
      SLOT_LINES[index].forEach((row, column) => { grid[row][column] = symbol; });
    }
    previewGrid = grid;
    const cells = [...new Set(previewLines.flatMap(index => SLOT_LINES[index].map((row, column) => view.layout.reelCenters[row][column])))];
    const amount = count * SLOT_PAYTABLE[symbol] * STAKE_UNIT;
    const { delay, waves, coinLimit } = SLOT_PAYOUT_FEEDBACK[grade];
    playPreviewPayout(amount, grade === 'jackpot', { kind: 'slot', cells, waves, coinLimit }, delay);
    showSlotWin(grade, grid, previewLines, amount);
  }

  function playPreviewPayout(amount: number, jackpot = false, source: Parameters<typeof wallet.begin>[1] = { kind: 'tray' }, delay = 180) {
    if (!previewWallet) return;
    const receipt = previewWallet.begin(source.kind === 'tray' ? amount : 0, source, delay);
    if (jackpot) jackpotReceipts.add(receipt);
    previewWallet.credit(receipt, amount);
  }

  function previewFixture(kind: BattleEvent['kind'], strength: number, featureKind?: BattleFeatureKind, gateHits?: number) {
    const boardKinds: Record<BattleFeatureKind, BoardKind> = { bumper: 'ledge', magnet: 'ledge', vent: 'spill', gate: 'keys', vault: 'tower' };
    const feature = featureKind && (pusher.features.find(item => item.kind === featureKind)
      ?? createBoard(1, boardKinds[featureKind]).features.find(item => item.kind === featureKind));
    coinView.setPreviewFixture(feature ? { ...feature, id: undefined } : undefined);
    const event = { kind, strength, gateHits, x: feature ? feature.x : 0.5, y: feature ? feature.y : 0.68 };
    showFixtureImpact(event, feature || undefined);
    playFixtureSound(event);
  }

  function previewSpill(side: -1 | 1): void {
    const at = coinView.queueExit({ id: -1, kind: 'spill', x: side < 0 ? 0.07 : 0.93, y: 0.86, angle: 0, piece: 'coin' }, () => {});
    effects.spill(at, side);
    sound('push-spill-only');
  }

  function previewPrize(piece: NonNullable<PusherExit['piece']>, amount: number, cue?: TrayRewardCue): void {
    const value = cue === 'premium-tower' ? PREMIUM_TOWER_VALUE : undefined;
    coinView.queueExit({ id: -1, kind: 'player', x: 0.5, y: 0.96, angle: 0, piece, value }, () => {}, undefined,
      { amount, cue, preview: true });
    if (piece === 'ball') sound('ball-roll', 1, 0.62);
    if (piece === 'tower') sound('tower', 1, value ? 0.52 : 0.68);
    if (value) camera.impact('award', { x: view.layout.tray.x, y: view.layout.frontLip });
  }

  function startPreviewShake(mode: 'strong' | 'caught'): void {
    previewShake = { age: 0, mode };
    showNudge('strong', 0.5);
    if (mode === 'caught') sound('busted-alarm');
  }

  function closePreviewResult(): void {
    previewResult?.destroy();
    previewResult = undefined;
    previewUntil = 0;
    draw();
  }

  function updateEffectsPreview(dt: number): void {
    if (previewReelStops) {
      const previous = previewReelStops.age;
      previewReelStops.age += dt;
      while (previewReelStops.next < REEL_STOP_CUES.length && previewReelStops.age >= STOP_TIMES[previewReelStops.next]) {
        const index = previewReelStops.next++;
        effects.stop(view.layout.reelCenters[1][index], index, true);
        impact = Math.max(impact, 0.22 + index * 0.1);
        sound(REEL_STOP_CUES[index], 1, index === REEL_STOP_CUES.length - 1 ? 0.64 : 0.7);
      }
      const missAt = LAST_STOP_MS + REEL_MISS_DELAY_MS;
      if (previous < missAt && previewReelStops.age >= missAt) {
        sound('reel-miss-drop', 1, 0.59);
        sound('reel-miss', 1, 0.58);
        previewReelStops = undefined;
      }
    }
    if (previewShake) {
      const { age, mode } = previewShake;
      const next = age + dt;
      if (mode !== 'police') playShakePulses(age, next, mode === 'caught');
      previewShake.age = next;
      if (next >= (mode === 'strong' ? CABINET_STRONG_SHAKE_MS : BUSTED_PRESENTATION_MS)) {
        previewShake = undefined;
        if (mode === 'caught') showPreviewResult('game_over', true);
      }
    }
    if (previewUntil > 0 && motionClock >= previewUntil && !previewResult && !previewWallet?.pending() && !coinView.hasPendingPayout()) {
      previewUntil = 0;
      previewGrid = undefined;
      previewLines = [];
      previewKeys = undefined;
      previewRevealAt = undefined;
      if (previewBoard) {
        previewBoard = false;
        coinView.setPreviewFixture();
      }
    }
  }

  function showPreviewResult(resultState: ResultState, caught = false): void {
    const result = createResultPanelController(async () => { closePreviewResult(); return true; });
    previewResult = result;
    result.setHost({ parent: overlay, width: app.screen.width / overlayScale, height: app.screen.height / overlayScale,
      playSound: event => sound(event) });
    void result.show({ resultState, variant: caught ? 'busted' : 'normal', metrics: [{ kind: 'score', label: translate('game:slot.balance'),
      primary: true, unit: null, value: session.balance }] }).then(() => result.setRestartReady(true)).catch((error: unknown) => {
      if (previewResult === result) closePreviewResult();
      console.error(error);
    });
  }

  function draw(): void {
    effectsPreview?.setEnabled(canPreviewEffects());
    const { table, turn } = session;
    const batch = table?.batch;
    const revealAge = previewRevealAt === undefined ? undefined : motionClock - previewRevealAt;
    const reelAge = previewReelStops?.age ?? turn?.elapsed;
    const phase = previewReelStops ? (previewReelStops.age < LAST_STOP_MS ? 'spinning' : 'reveal')
      : revealAge !== undefined ? (revealAge < 1200 ? 'choose' : 'closing')
      : closing ? 'closing' : table ? batch ? 'feeding' : 'choose'
      : turn ? turn.elapsed >= LAST_STOP_MS ? 'reveal' : 'spinning' : 'idle';
    const displayCover = revealAge === undefined ? (previewBoard ? 1 : coverOpen)
      : Math.min(1, revealAge / OPEN_MS, Math.max(0, 1 - (revealAge - 1200) / CLOSE_MS));
    camera.setOpen(displayCover);
    camera.setReveal(phase === 'choose' && !busted ? displayCover : 0);
    const caughtAge = busted?.elapsed ?? (previewShake?.mode === 'caught' ? previewShake.age : undefined);
    const policeAge = busted?.elapsed ?? (previewShake?.mode !== 'strong' ? previewShake?.age : undefined);
    const caughtFade = caughtAge !== undefined
      ? Math.min(1, Math.max(0, 1 - (CABINET_STRONG_SHAKE_MS - caughtAge) / BUSTED_FADE_MS))
      : 0;
    const winFrame = effects.slotWinFrame();
    const reelFocus = winFrame ? winFrame.fade * (0.65 + SLOT_PAYOUT_FEEDBACK[winFrame.grade].impact * 0.35) : 0;
    const spinTension = reelAge !== undefined && phase === 'spinning' ? Math.max(0, 1 - (LAST_STOP_MS - reelAge) / 650) : 0;
    view.setCollectedCoins(wallet.trayAmount() + (previewWallet?.trayAmount() ?? 0), wallet.traySlots() | (previewWallet?.traySlots() ?? 0));
    view.setHud({
      screen: showRules ? 'rules' : 'play',
      canContinue: false, canSpin: canSpin(), balance: session.balance, stake: session.stake,
      cashOutOpen, canCashOut: canCashOut(),
      displayBalance: session.balance - wallet.outstanding(), walletPulse,
      largePayout: payoutLead !== undefined || walletAwardHold > 0, payoutLead,
      reelFocus, spinTension, slotWin: winFrame, keyAward, caughtFade, caught: caughtAge !== undefined,
      caughtProgress: caughtAge === undefined ? undefined : Math.min(1, caughtAge / CABINET_STRONG_SHAKE_MS),
      policeProgress: policeAge === undefined ? undefined : policeAge / BUSTED_PRESENTATION_MS,
      soundOn: session.soundOn, coverOpen: displayCover,
      coverPulse: 0.5 - 0.5 * Math.cos((motionClock % 1800) / 1800 * Math.PI * 2),
      idleMotionMs: motionClock,
      phase, jackpot: previewGrid ? winFrame?.grade === 'jackpot' : session.jackpot, impact: Math.max(impact, trayPulse * 0.6),
      jackpotLight, slotJackpotArrival,
      reserve: session.reserve, displayReserve: visibleReserve(),
      selectedAmount, canInsert: canInsert(), canHold: canHold(),
      keys: previewKeys ?? (table?.kind === 'keys' ? visibleMittCount : undefined),
    });
    const lines = previewGrid ? previewLines : session.winLines;
    const lineCount = winFrame ? 1 + Math.floor(winFrame.age / winFrame.lineBeatMs) : lines.length;
    const visibleLines = lines.slice(0, lineCount);
    reels.draw(previewGrid ?? turn?.result.grid ?? session.grid, reelAge, session.grid, visibleLines, winFrame);
    view.setWinLines(visibleLines);
    coinView.draw(batch ?? null);
  }

  function step(dt: number, activeFrameMs: number): void {
    if (destroyed || ending || document.hidden) return;
    audio.refreshMusic(coverOpen, !busted);
    if (showRules || cashOutOpen) {
      nudgeInput.reset();
      nudgeView.resetShake(true);
      resetNudgeClock = true;
      draw();
      return;
    }
    const startedFrameMs = strongStartedAt === undefined ? activeFrameMs : Math.min(activeFrameMs, Math.max(0, Date.now() - strongStartedAt));
    const nudgeDt = resetNudgeClock ? dt : Math.min(startedFrameMs, MAX_NUDGE_FRAME_MS);
    strongStartedAt = undefined;
    resetNudgeClock = false;
    nudgeView.update(busted || session.nudge ? nudgeDt : dt);
    if (busted) {
      advanceBustedPresentation(busted, nudgeDt);
      return;
    }
    if (!canNudge()) nudgeInput.reset();
    updateCabinetPresentation(dt);
    const previewRunning = previewUntil > 0 || previewResult || previewWallet?.pending();
    if (!previewRunning) {
      advanceGameplay(dt, nudgeDt);
      audio.mixCover(coverOpen);
    }
    effects.update(dt, view.layout.board.y + view.layout.board.height * pusher.pusherY);
    draw();
  }

  function advanceBustedPresentation(terminal: NonNullable<typeof busted>, dt: number): void {
    const next = Math.min(BUSTED_PRESENTATION_MS, terminal.elapsed + dt);
    if (terminal.elapsed < CABINET_STRONG_SHAKE_MS) {
      const shakeEnd = Math.min(CABINET_STRONG_SHAKE_MS, next);
      const exits = advanceCabinetNudge(pusher, terminal.elapsed, shakeEnd - terminal.elapsed,
        terminal.impulseSeed, terminal.x, CABINET_NUDGE_MOTION);
      playShakePulses(terminal.elapsed, shakeEnd, true);
      for (const exit of exits) coinView.queueExit(exit, () => {});
    }
    coinView.animateExits(dt);
    terminal.elapsed = next;
    draw();
    if (terminal.elapsed >= BUSTED_PRESENTATION_MS) {
      ending = true;
      round.finish('busted', session.balance);
    }
  }

  function updateCabinetPresentation(dt: number): void {
    motionClock += dt;
    updateEffectsPreview(dt);
    impact = Math.max(0, impact - dt / 680);
    trayPulse = Math.max(0, trayPulse - dt / 700);
    jackpotLight = Math.max(0, jackpotLight - dt / 1040);
    slotJackpotArrival = Math.max(0, slotJackpotArrival - dt / 760);
    walletPulse = Math.max(0, walletPulse - dt / 420);
    walletAwardHold = Math.max(0, walletAwardHold - dt);
    keyAward = Math.max(0, keyAward - dt / 620);
    traySoundDelay -= dt;
    reserveSoundDelay -= dt;
    walletSoundDelay -= dt;
    trailDelay -= dt;
    camera.update(dt);
    coinView.update(dt);
    view.updateReserveFx(dt);
    const reserveLandings = coinView.animateReserve(dt);
    for (const slot of reserveLandings) {
      view.landReserveSlot(slot);
      effects.reserveLand(view.layout.reserveSlots[slot]);
    }
    if (reserveLandings.length > 0) {
      if (reserveSoundDelay <= 0) {
        sound('coin', 1.12 + (visibleReserve() % 4) * 0.085, 0.44);
        reserveSoundDelay = 55;
      }
      if (reserveCelebrationCount > 0 && coinView.pendingReserve() === 0) {
        view.celebrateReserve(reserveCelebrationCount);
        effects.reserveFinish(reserveCelebrationCount, view.layout.reserveSlots[0], view.layout.reserveSlots[RESERVE_LIMIT - 1]);
        if (session.reserve === RESERVE_LIMIT) sound('reserve-full', 1, 0.55);
        reserveCelebrationCount = 0;
      }
    }
    showTrayContacts(coinView.animateExits(dt));
    const walletFlight = coinView.animateWallet(dt);
    const { trail } = walletFlight;
    payoutLead = walletFlight.payoutLead;
    if (trail && trailDelay <= 0) {
      const outstanding = wallet.outstanding() + (previewWallet?.outstanding() ?? 0);
      effects.trail(trail, outstanding > LARGE_WALLET_PAYOUT ? 1.6 : 0.45);
      trailDelay = 24;
    }
    for (const flow of previewWallet ? [wallet, previewWallet] : [wallet]) flow.update(dt, ({ index, origin, total, count, receipt, arrive }) => {
      const large = total > LARGE_WALLET_PAYOUT;
      const highlight = large && origin.kind === 'tray';
      if (origin.kind === 'tray' && index === 0) {
        trayPulse = 1;
        effects.finish(total, Math.ceil(total / STAKE_UNIT), view.layout.tray);
        if (large) {
          view.showLargeTrayAward(motionClock);
          jackpotLight = 1;
          sound('chase', 1, 0.47);
        }
      }
      const start = origin.kind === 'slot' ? origin.at : view.layout.collectionSlots[origin.index] ?? view.layout.tray;
      coinView.flyToWallet(start, index, () => {
        const finished = arrive();
        const progress = (index + 1) / count;
        walletPulse = Math.max(walletPulse, 0.53 + progress * 0.47);
        if (origin.kind === 'tray' && (index === 0 || finished)) effects.wallet(view.layout.walletIntake, finished);
        if (finished) {
          if (jackpotReceipts.delete(receipt)) {
            effects.jackpotArrival(view.layout.walletIntake);
            slotJackpotArrival = 1;
            view.showOuterJackpotArrival(motionClock);
          }
          if (highlight) walletAwardHold = 228;
          const cue = large ? 'wallet-major' : count === 1 ? 'wallet-small' : 'wallet-final';
          sound(cue, 1, 0.52);
          walletSoundDelay = 78;
        } else if (walletSoundDelay <= 0) {
          sound('collect', 0.9 + progress * 0.42, 0.52);
          walletSoundDelay = 78;
        }
      }, origin.kind, highlight);
    });
  }

  function advanceGameplay(dt: number, nudgeDt: number): void {
    const { table, turn } = session;
    if (closing) {
      coverOpen = Math.max(0, coverOpen - dt / CLOSE_MS);
      if (coverOpen === 0) {
        closing = false;
        if (session.balance < STAKE_MIN) {
          session.table = null;
          finishSession();
        }
      }
    } else if (table) {
      coverOpen = Math.min(1, coverOpen + dt / OPEN_MS);
      if (table.batch) updateBatch(table, table.batch, dt);
      if (session.nudge) updateNudge(table, session.nudge, nudgeDt);
      if (session.balance < STAKE_MIN && !hasUsableReserve() && !table.batch && !session.nudge) {
        noActionFor += dt;
        if (noActionFor >= NO_ACTION_DELAY_MS) hold();
      }
    } else if (turn) {
      const previous = turn.elapsed;
      turn.elapsed += dt;
      STOP_TIMES.forEach((stopTime, index) => {
        if (previous >= stopTime || turn.elapsed < stopTime) return;
        impact = Math.max(impact, 0.22 + index * 0.1);
        const finalReel = stopTime === LAST_STOP_MS;
        const stopVolume = finalReel ? (turn.result.win > 0 ? 0.34 : 0.64) : 0.7;
        sound(REEL_STOP_CUES[index], 1, stopVolume);
        effects.stop(view.layout.reelCenters[1][index], index, !finalReel || turn.result.win === 0);
      });
      if (turn.elapsed >= LAST_STOP_MS) {
        creditSlot(turn, previous < LAST_STOP_MS);
        const missAt = LAST_STOP_MS + REEL_MISS_DELAY_MS;
        if (!turn.result.win && previous < missAt && turn.elapsed >= missAt) {
          sound('reel-miss-drop', 1, 0.59);
          sound('reel-miss', 1, 0.58);
        }
      }
      if (turn.elapsed >= revealAt(turn.result.dropCount)) open(turn);
    } else if (session.balance < STAKE_MIN && !wallet.pending()) finishSession();
  }

  const updateLocale = subscribeToLocaleChanges(draw);
  const resetNudgeOnHide = () => {
    if (!document.hidden) return;
    nudgeInput.reset();
    nudgeView.resetShake(true);
    resetNudgeClock = true;
  };
  const onKeyboard = (event: KeyboardEvent) => {
    if (previewResult) {
      if (event.key === 'Escape') closePreviewResult();
      return;
    }
    if (previewUntil > 0) return;
    if (event.repeat || event.target instanceof HTMLButtonElement || !interactive()) return;
    if (cashOutOpen) {
      if (event.key === 'Escape') cancelCashOut();
      return;
    }
    if (view.isSettingsOpen()) {
      if (event.key === 'Escape') { view.closeSettings(); draw(); }
      return;
    }
    if (event.code === 'Space' && !showRules) {
      event.preventDefault();
      if (session.table) insert(); else spin();
    }
    if (event.key === 'h') hold();
    if (event.key === '+' || event.key === '=') selectAmount(selectedAmount + 1);
    if (event.key === '-') selectAmount(selectedAmount - 1);
    if (event.key === '1' || event.key === '2' || event.key === '3') selectStake(Number(event.key) as Stake);
    if (event.key === 'Escape') { if (showRules) closeRules(); else pauseRound(); }
  };
  document.addEventListener('visibilitychange', resetNudgeOnHide);
  window.addEventListener('keydown', onKeyboard);
  if (session.turn && session.turn.elapsed >= LAST_STOP_MS) creditSlot(session.turn, false);
  sound(startCue);
  if (session.turn) startReelSounds(session.turn.elapsed);
  app.ticker.add((ticker) => {
    if (ticker.deltaMS > 0) step(Math.min(ticker.deltaMS, 40), ticker.elapsedMS);
  });
  draw();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (!ending && !busted) rememberCheckpoint();
      unsubscribeSound();
      audio.stopMusic();
      audio.stopEffects();
      updateLocale();
      document.removeEventListener('visibilitychange', resetNudgeOnHide);
      window.removeEventListener('keydown', onKeyboard);
      effectsPreview?.destroy();
      previewResult?.destroy();
      effects.destroy();
      pusher.destroy();
      coinView.destroy();
      camera.destroy();
      nudgeView.destroy();
      destroy();
    },
  };
}

function slotWinGrade(turn: SpinTurn): SlotWinGrade {
  if (turn.result.dropCount === RESERVE_LIMIT && turn.result.win > 0) return 'jackpot';
  return turn.result.tier >= 9 ? 'big' : turn.result.tier >= 4 ? 'medium' : 'small';
}
