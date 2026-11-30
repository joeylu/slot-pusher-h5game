import { createPausePanelController, type PausePanelHost } from '../ui/panels/pausePanel';
import { createResultPanelController, type ResultPanelHost } from '../ui/panels/resultPanel';
import { renderGameError } from './renderGameError';
import type { SceneAssets } from '../services/sceneLoader';
import { pauseAllSounds, resumePausedSounds, stopAllSounds, unlockAudioFromGesture } from '../services/sound';
import { RoundController } from './roundController';

export type PausableTicker = {
  speed: number;
};

export type OverlaySoundEvent = Parameters<NonNullable<PausePanelHost['playSound']>>[0]
  | Parameters<NonNullable<ResultPanelHost['playSound']>>[0];

export type PauseOverlayHost = Omit<PausePanelHost, 'playSound'> & {
  ticker: PausableTicker;
  playSound?: (event: OverlaySoundEvent) => void;
};

export type MenuControls = {
  start(): Promise<void>;
};

type RoundOutcome = 'cash-out' | 'insufficient-balance' | 'busted';

export type RoundControls = {
  finish(outcome: RoundOutcome, balance: number): void;
  pause(): void;
  setPauseOverlayHost(host: PauseOverlayHost): void;
  updatePauseOverlaySize(width: number, height: number): void;
};

export type BrowserGame = {
  ready(root: HTMLElement, controls: MenuControls): void | Promise<void>;
  mount(root: HTMLElement, round: RoundControls, sceneAssets: SceneAssets): void | Promise<void>;
};

export async function showGameMenu(root: HTMLElement, game: BrowserGame): Promise<void> {
  let starting = false;
  const showReadyScreen = () => showGameMenu(root, game);

  root.replaceChildren();
  await game.ready(root, {
    async start() {
      if (starting) return;
      starting = true;
      unlockAudioFromGesture();

      try {
        await startRound(root, game, showReadyScreen);
      } finally {
        starting = false;
      }
    },
  });
}

async function startRound(
  root: HTMLElement,
  game: BrowserGame,
  showReadyScreen: () => Promise<void>,
  beforeMount?: () => void,
): Promise<boolean> {
  const { prepareEntryScene } = await import('../services/sceneLoader');
  const scene = await prepareEntryScene();
  if (!scene) return false;

  try {
    beforeMount?.();
    root.replaceChildren();
    const { api, dispose } = createRound(root, game, showReadyScreen);
    try {
      await game.mount(root, api, scene.assets);
    } catch (error) {
      dispose();
      throw error;
    }
    return true;
  } finally {
    scene.finish();
  }
}

function createRound(
  root: HTMLElement,
  game: BrowserGame,
  showReadyScreen: () => Promise<void>,
): { api: RoundControls; dispose: () => void } {
  const round = new RoundController();
  const pausePanel = createPausePanelController(resume, () => {
    void abortToMenu().catch((error: unknown) => renderGameError(root, error));
  });
  const resultPanel = createResultPanelController(restart);
  let ticker: PausableTicker | undefined;
  let originalTickerSpeed: number | undefined;

  function freezeTicker(): void {
    if (!ticker || originalTickerSpeed !== undefined) return;
    originalTickerSpeed = ticker.speed;
    ticker.speed = 0;
  }

  function releaseTicker(): void {
    if (ticker && originalTickerSpeed !== undefined) ticker.speed = originalTickerSpeed;
    originalTickerSpeed = undefined;
  }

  function pause(): void {
    if (!round.pause()) return;
    freezeTicker();
    pauseAllSounds();
    pausePanel.show();
  }

  function resume(): void {
    if (!round.resume()) return;
    pausePanel.hide();
    releaseTicker();
    resumePausedSounds();
  }

  function dispose(): void {
    round.dispose();
    stopAllSounds();
    pausePanel.destroy();
    resultPanel.destroy();
    releaseTicker();
    ticker = undefined;
  }

  async function abortToMenu(): Promise<void> {
    if (!round.isActive()) return;
    dispose();
    await showReadyScreen();
  }

  async function restart(): Promise<boolean> {
    if (!round.isSettled()) return false;
    unlockAudioFromGesture();
    return startRound(root, game, showReadyScreen, dispose).catch((error: unknown) => {
      if (round.isDisposed()) renderGameError(root, error);
      throw error;
    });
  }

  async function settle(outcome: RoundOutcome, balance: number): Promise<void> {
    if (!round.beginSettlement()) return;

    stopAllSounds();
    pausePanel.hide();
    freezeTicker();

    await resultPanel.show({
      resultState: outcome === 'cash-out' ? 'game_complete' : 'game_over',
      variant: outcome === 'busted' ? 'busted' : 'normal',
      metrics: [{ kind: 'score', label: 'game:slot.balance', unit: null, primary: true, value: balance }],
    });
    round.confirmSettlement();
    resultPanel.setRestartReady(true);
  }

  const api: RoundControls = {
    finish(outcome, balance) {
      void settle(outcome, balance).catch((error: unknown) => renderGameError(root, error));
    },
    pause,
    setPauseOverlayHost(host) {
      ticker = host.ticker;
      pausePanel.setHost(host);
      resultPanel.setHost(host);
    },
    updatePauseOverlaySize(width, height) {
      pausePanel.setSize(width, height);
      resultPanel.setSize(width, height);
    },
  };

  return { api, dispose };
}

