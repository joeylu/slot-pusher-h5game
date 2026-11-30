import { Ticker, type Container } from 'pixi.js';
import { subscribeToLocaleChanges } from '../../services/localization';
import { createResultPanelSkin, type ResultPanelMotion, type ResultPanelSkin, type ResultPanelSkinOptions, type ResultPanelSkinSoundEvent, type ResultPanelSkinSoundHandler } from './resultPanelSkin';

export type ResultState = 'game_over' | 'game_complete';
export type ResultMetricKind = 'score' | 'time' | 'completion';

export type ResultMetric = {
  kind: ResultMetricKind;
  label: string;
  unit: string | null;
  primary: boolean;
  value: number | null;
};

export type ResultPanelModel = {
  resultState: ResultState;
  variant?: 'normal' | 'busted';
  metrics: ResultMetric[];
};

export type ResultPanelHost = {
  parent: Container;
  width: number;
  height: number;
  zIndex?: number;
  playSound?: ResultPanelSkinSoundHandler;
};

export type ResultPanelController = {
  setHost(host: ResultPanelHost): void;
  setSize(width: number, height: number): void;
  show(model: ResultPanelModel): Promise<void>;
  setRestartReady(ready: boolean): void;
  destroy(): void;
};

export function createResultPanelController(onRestart: () => Promise<boolean>): ResultPanelController {
  let host: ResultPanelHost | null = null;
  let model: ResultPanelModel | null = null;
  let skin: ResultPanelSkin | null = null;
  let motion: ManagedResultPanelMotion | null = null;
  let restartReady = false;
  let restartPending = false;
  let commandGeneration = 0;
  const unsubscribeLocale = subscribeToLocaleChanges(() => { if (model) renderPanel(); });

  function playResultPanelSound(playSound: ResultPanelSkinSoundHandler | undefined, event: ResultPanelSkinSoundEvent): void {
    try {
      playSound?.(event);
    } catch (error) {
      console.error(`[GeminantsResultPanel] Sound callback failed for ${event}.`, error);
    }
  }

  function removePanel(): void {
    motion?.dispose();
    motion = null;

    if (!skin) {
      return;
    }

    skin.view.parent?.removeChild(skin.view);
    skin.view.destroy({ children: true });
    skin = null;
  }

  function assertSkinContract(nextSkin: ResultPanelSkin, expectedMetrics: number): void {
    if (!nextSkin.view || !nextSkin.restartButton || typeof nextSkin.setRestartState !== 'function') {
      throw new Error('Geminants result skin must expose view, restartButton, and setRestartState().');
    }

    if (!Array.isArray(nextSkin.metricViews) || nextSkin.metricViews.length !== expectedMetrics) {
      throw new Error('Geminants result skin must visibly render every declared result metric.');
    }

    const requiredViews: Container[] = [nextSkin.restartButton, ...nextSkin.metricViews];
    if (new Set(requiredViews).size !== requiredViews.length || requiredViews.some((view) => !isResultViewDescendant(nextSkin.view, view))) {
      throw new Error('Geminants result skin must attach one unique visible view for restart and every declared metric.');
    }
  }

  function isResultViewDescendant(root: Container, view: Container): boolean {
    let current: Container | null = view;
    while (current && current !== root) {
      current = current.parent;
    }
    return current === root && view.visible && view.renderable;
  }

  function scheduleRestart(): void {
    if (!restartReady || restartPending || !skin) {
      return;
    }

    restartPending = true;
    skin.setRestartState(false);
    const playSound = host?.playSound;
    const generation = commandGeneration;
    queueMicrotask(() => {
      void onRestart()
        .then((accepted) => {
          if (generation !== commandGeneration || accepted) {
            return;
          }

          restartPending = false;
          skin?.setRestartState(restartReady);
        })
        .catch((error) => {
          if (generation === commandGeneration) {
            restartPending = false;
            skin?.setRestartState(restartReady);
          }
          console.error('Geminants result restart failed.', error);
        });
    });
    playResultPanelSound(playSound, 'restart');
  }

  function renderPanel(): void {
    removePanel();

    if (!model) {
      return;
    }
    if (!host) {
      throw new Error('Set the Geminants overlay host before showing the result panel.');
    }

    const nextMotion = createResultPanelMotionController();
    const skinOptions: ResultPanelSkinOptions = {
      width: host.width,
      height: host.height,
      model,
      playSound: host.playSound ? (event) => playResultPanelSound(host?.playSound, event) : undefined,
      motion: nextMotion,
    };

    try {
      const nextSkin = createResultPanelSkin(skinOptions);
      assertSkinContract(nextSkin, model.metrics.length);
      nextSkin.restartButton.onPress.connect(scheduleRestart);
      nextSkin.setRestartState(restartReady && !restartPending);
      skin = nextSkin;
      motion = nextMotion;
    } catch (error) {
      nextMotion.dispose();
      throw error;
    }

    skin.view.zIndex = host.zIndex ?? 10000;
    host.parent.sortableChildren = true;
    host.parent.addChild(skin.view);
  }

  return {
    setHost(nextHost) {
      host = { ...nextHost };
      if (model) {
        renderPanel();
      }
    },
    setSize(width, height) {
      if (!host) {
        return;
      }

      host = { ...host, width, height };
      if (model) {
        renderPanel();
      }
    },
    async show(nextModel) {
      commandGeneration += 1;
      model = {
        resultState: nextModel.resultState,
        metrics: nextModel.metrics.map((metric) => ({ ...metric })),
      };
      restartReady = false;
      restartPending = false;
      renderPanel();
    },
    setRestartReady(ready) {
      restartReady = ready;
      if (ready) {
        restartPending = false;
      }
      if (!restartPending) {
        skin?.setRestartState(ready);
      }
    },
    destroy() {
      commandGeneration += 1;
      unsubscribeLocale();
      model = null;
      host = null;
      restartReady = false;
      restartPending = false;
      removePanel();
    },
  };
}

type ManagedResultPanelMotion = ResultPanelMotion & {
  dispose(): void;
};

type ResultMotionState = {
  target: Container;
  elapsedMs: number;
  durationMs: number;
  fromAlpha: number;
  toAlpha: number | null;
  fromScaleX: number;
  fromScaleY: number;
  toScale: number | null;
};

function createResultPanelMotionController(): ManagedResultPanelMotion {
  const activeMotions = new Map<Container, ResultMotionState>();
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
        target.scale.set(
          state.fromScaleX + ((state.toScale - state.fromScaleX) * eased),
          state.fromScaleY + ((state.toScale - state.fromScaleY) * eased),
        );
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
    if (!tickerAttached) {
      tickerAttached = true;
      Ticker.shared.add(update);
    }
  }

  function detachTicker(): void {
    if (tickerAttached) {
      Ticker.shared.remove(update);
      tickerAttached = false;
    }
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
