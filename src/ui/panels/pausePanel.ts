import { Ticker, type Container } from 'pixi.js';
import { subscribeToLocaleChanges } from '../../services/localization';
import { createPausePanelSkin, type PausePanelMotion, type PausePanelSkinOptions, type PausePanelSkinSoundEvent, type PausePanelSkinSoundHandler } from './pausePanelSkin';

export type PausePanelHost = {
  parent: Container;
  width: number;
  height: number;
  zIndex?: number;
  playSound?: PausePanelSkinSoundHandler;
};

export type PausePanelController = {
  setHost(host: PausePanelHost): void;
  setSize(width: number, height: number): void;
  show(): void;
  hide(): void;
  destroy(): void;
};

export function createPausePanelController(onResume: () => void, onMenu: () => void, menuVisible = true): PausePanelController {
  let host: PausePanelHost | null = null;
  let panel: Container | null = null;
  let motion: ManagedPausePanelMotion | null = null;
  let visible = false;
  let commandPending = false;
  let commandGeneration = 0;
  const unsubscribeLocale = subscribeToLocaleChanges(() => renderPanel());

  function playPausePanelSound(playSound: PausePanelSkinSoundHandler | undefined, event: PausePanelSkinSoundEvent): void {
    try {
      playSound?.(event);
    } catch (error) {
      console.error(`[GeminantsPausePanel] Sound callback failed for ${event}.`, error);
    }
  }

  function removePanel(): void {
    commandGeneration += 1;
    commandPending = false;
    motion?.dispose();
    motion = null;

    if (!panel) {
      return;
    }

    panel.parent?.removeChild(panel);
    panel.destroy({ children: true });
    panel = null;
  }

  function schedulePauseCommand(command: () => void, soundEvent: PausePanelSkinSoundEvent): void {
    if (commandPending) {
      return;
    }

    commandPending = true;
    const generation = commandGeneration;
    queueMicrotask(() => {
      if (generation !== commandGeneration || !visible || !host) {
        return;
      }

      commandPending = false;
      const playSound = host.playSound;
      command();
      playPausePanelSound(playSound, soundEvent);
    });
  }

  function renderPanel(): void {
    removePanel();

    if (!visible || !host) {
      return;
    }

    const nextMotion = createPausePanelMotionController();
    const skinOptions: PausePanelSkinOptions = {
      width: host.width,
      height: host.height,
      menuVisible,
      onResume: () => schedulePauseCommand(onResume, 'resume'),
      onMenu: () => schedulePauseCommand(onMenu, 'menu'),
      playSound: host.playSound ? (event) => playPausePanelSound(host?.playSound, event) : undefined,
      motion: nextMotion,
    };

    try {
      panel = createPausePanelSkin(skinOptions);
      motion = nextMotion;
    } catch (error) {
      nextMotion.dispose();
      throw error;
    }
    panel.zIndex = host.zIndex ?? 10000;
    host.parent.sortableChildren = true;
    host.parent.addChild(panel);
  }

  return {
    setHost(nextHost) {
      host = { ...nextHost };
      renderPanel();
    },
    setSize(width, height) {
      if (!host) {
        return;
      }

      host = { ...host, width, height };
      renderPanel();
    },
    show() {
      visible = true;
      renderPanel();
    },
    hide() {
      visible = false;
      removePanel();
    },
    destroy() {
      visible = false;
      host = null;
      unsubscribeLocale();
      removePanel();
    },
  };
}

type ManagedPausePanelMotion = PausePanelMotion & {
  dispose(): void;
};

type GeminantsPauseMotionState = {
  target: Container;
  elapsedMs: number;
  durationMs: number;
  fromAlpha: number;
  toAlpha: number | null;
  fromScaleX: number;
  fromScaleY: number;
  toScale: number | null;
};

function createPausePanelMotionController(): ManagedPausePanelMotion {
  const activeMotions = new Map<Container, GeminantsPauseMotionState>();
  let tickerAttached = false;
  let disposed = false;

  const update = (ticker: Ticker): void => {
    const deltaMs = Math.max(0, Math.min(50, ticker.deltaMS));

    for (const [target, state] of activeMotions) {
      if (target.destroyed) {
        activeMotions.delete(target);
        continue;
      }

      state.elapsedMs += deltaMs;
      const progress = Math.min(1, state.elapsedMs / state.durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);

      if (state.toAlpha !== null) {
        target.alpha = state.fromAlpha + ((state.toAlpha - state.fromAlpha) * eased);
      }

      if (state.toScale !== null) {
        const scaleX = state.fromScaleX + ((state.toScale - state.fromScaleX) * eased);
        const scaleY = state.fromScaleY + ((state.toScale - state.fromScaleY) * eased);
        target.scale.set(scaleX, scaleY);
      }

      if (progress >= 1) {
        activeMotions.delete(target);
      }
    }

    if (activeMotions.size === 0) {
      detachTicker();
    }
  };

  function attachTicker(): void {
    if (tickerAttached) {
      return;
    }

    tickerAttached = true;
    Ticker.shared.add(update);
  }

  function detachTicker(): void {
    if (!tickerAttached) {
      return;
    }

    Ticker.shared.remove(update);
    tickerAttached = false;
  }

  return {
    to(target, props, durationMs = 100) {
      if (disposed || target.destroyed) {
        return;
      }

      activeMotions.set(target, {
        target,
        elapsedMs: 0,
        durationMs: Math.max(1, durationMs),
        fromAlpha: target.alpha,
        toAlpha: props.alpha ?? null,
        fromScaleX: target.scale.x,
        fromScaleY: target.scale.y,
        toScale: props.scale ?? null,
      });
      attachTicker();
    },
    dispose() {
      disposed = true;
      activeMotions.clear();
      detachTicker();
    },
  };
}
