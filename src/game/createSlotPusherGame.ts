import type { BrowserGame, MenuControls } from '../app/gameRuntime';
import { subscribeToLocaleChanges } from '../services/localization';
import { renderGameError } from '../app/renderGameError';
import { toggleCabinetLocale } from '../presentation/cabinetCopy';
import { createReels } from '../presentation/reels';
import { START_GRID, canResumeSession, type SessionSave } from './session/session';
import { STARTING_BALANCE } from './rules/slotMath';
import { createTable } from '../presentation/tableView';

interface RoundStart {
  checkpoint: SessionSave | null;
  cue: 'start' | 'continue';
}

export function createSlotPusherGame(): BrowserGame {
  let disposeActiveView: (() => void) | undefined;
  let pendingStart: RoundStart | undefined;
  let resumeCheckpoint: SessionSave | null = null;

  function disposeView(): void {
    const dispose = disposeActiveView;
    disposeActiveView = undefined;
    dispose?.();
  }

  async function showMenu(root: HTMLElement, controls: MenuControls): Promise<() => void> {
    const checkpoint = resumeCheckpoint;
    let showRules = false;
    let starting = false;
    const table = await createTable(root, {
      newGame: () => start(null),
      continueGame: () => { if (checkpoint) start(checkpoint); },
      selectStake() {}, spin() {}, toggleSound() {}, pause() {},
      showRules: () => { showRules = true; draw(); },
      closeRules: () => { showRules = false; draw(); },
      toggleLocale: toggleCabinetLocale,
    });
    const reels = createReels(table.view);
    reels.draw(checkpoint?.session.grid ?? START_GRID);

    function draw(): void {
      table.view.setHud({
        screen: showRules ? 'rules' : 'ready',
        canContinue: checkpoint !== null,
        canSpin: false,
        balance: checkpoint?.session.balance ?? STARTING_BALANCE,
        stake: checkpoint?.session.stake ?? 1,
        soundOn: checkpoint?.session.soundOn ?? true,
        coverOpen: 0,
      });
    }

    function start(checkpoint: SessionSave | null): void {
      if (starting) return;
      starting = true;
      pendingStart = { checkpoint, cue: checkpoint ? 'continue' : 'start' };
      void controls.start().catch((error: unknown) => {
        disposeView();
        renderGameError(root, error);
      }).finally(() => {
        starting = false;
      });
    }

    const unsubscribe = subscribeToLocaleChanges(draw);
    draw();
    return () => {
      unsubscribe();
      table.destroy();
    };
  }

  return {
    async ready(root, controls) {
      disposeView();
      disposeActiveView = await showMenu(root, controls);
    },

    async mount(root, round) {
      disposeView();
      const start = pendingStart;
      pendingStart = undefined;
      const { playSession } = await import('./session/playSession');
      const session = await playSession(root, round, start?.checkpoint ?? null, start?.cue ?? 'restart', (checkpoint) => {
        resumeCheckpoint = canResumeSession(checkpoint) ? checkpoint : null;
      });
      disposeActiveView = () => session.destroy();
    },
  };
}
