import { Assets } from 'pixi.js';
import sceneManifestSource from '../config/scenes.json';
import { applySceneLoaderSkin, type SceneLoaderSkinParts, type SceneLoaderSkinSettings } from '../ui/panels/sceneLoaderSkin';
import { resolveLocalizedAsset, subscribeToLocaleChanges, translate, type LocalizedAssetKind } from './localization';
import { registerSoundAsset, type SoundKind } from './sound';

export type SceneStage = 'music' | 'sfx' | 'images' | 'video' | 'contentVoice';

export type SceneAssets = {
  readonly sceneId: string;
  readonly aliases: readonly string[];
  has(alias: string): boolean;
  get<T = unknown>(alias: string): T;
};

export type SceneLoadSession = {
  readonly assets: SceneAssets;
  finish(): void;
};

type SceneAssetReference = {
  alias: string;
  src?: string | string[];
  localizedAssetId?: string;
  data?: Record<string, unknown>;
};

type SceneDefinition = {
  retention: 'session';
  music: SceneAssetReference[];
  sfx: SceneAssetReference[];
  images: SceneAssetReference[];
  video: SceneAssetReference[];
  contentVoice: {
    translationKeys: string[];
    voice: SceneAssetReference[];
  };
};

type SceneManifest = {
  schemaVersion: 1;
  entryScene: 'gameplay';
  scenes: Record<string, SceneDefinition>;
};

type ResolvedSceneAsset = {
  alias: string;
  cacheKey: string;
  src: string | string[];
  data?: Record<string, unknown>;
  soundKind?: SoundKind;
};

type LoaderAction = 'retry' | 'back';

type SceneLoaderSkinState = {
  readonly sceneId: string;
  readonly stage: SceneStage;
  readonly progress: number;
  readonly status: 'loading' | 'failed';
};

type NormalizedSceneLoaderSkinSettings = {
  readonly showPercentage: boolean;
  readonly showStageLabel: boolean;
  readonly onStateChange: (state: SceneLoaderSkinState) => void;
};

const STAGES: readonly SceneStage[] = ['music', 'sfx', 'images', 'video', 'contentVoice'];
const STAGE_WEIGHT = 20;
const STAGE_TRANSLATION_KEYS: Record<SceneStage, string> = {
  music: 'system:sceneLoader.music',
  sfx: 'system:sceneLoader.sfx',
  images: 'system:sceneLoader.images',
  video: 'system:sceneLoader.video',
  contentVoice: 'system:sceneLoader.contentVoice',
};
const manifest = normalizeManifest(sceneManifestSource as SceneManifest);
const registeredCacheKeys = new Set<string>();

export async function prepareEntryScene(): Promise<SceneLoadSession | null> {
  return prepareScene(manifest.entryScene);
}

export async function prepareScene(sceneId: string): Promise<SceneLoadSession | null> {
  const scene = manifest.scenes[sceneId];
  if (!scene) {
    throw new Error('Unknown Geminants scene: ' + sceneId);
  }

  const loader = createSceneLoaderController(sceneId);
  await waitForPaint();
  while (true) {
    try {
      const resources = await loadSceneStages(sceneId, scene, loader.update);
      const assets = createSceneAssets(sceneId, resources);
      loader.update('contentVoice', 100);
      return Object.freeze({
        assets,
        finish: loader.destroy,
      });
    } catch (error) {
      console.error('[GeminantsSceneLoader] Scene asset preparation failed.', error);
      const action = await loader.waitForFailureAction();
      if (action === 'back') {
        loader.destroy();
        return null;
      }
    }
  }
}

async function loadSceneStages(
  sceneId: string,
  scene: SceneDefinition,
  update: (stage: SceneStage, progress: number) => void,
): Promise<Map<string, unknown>> {
  const resources = new Map<string, unknown>();
  for (const [stageIndex, stage] of STAGES.entries()) {
    const baseProgress = stageIndex * STAGE_WEIGHT;
    update(stage, baseProgress);
    if (stage === 'contentVoice') {
      await loadContentVoiceStage(sceneId, scene.contentVoice, resources, (ratio) => update(stage, baseProgress + ratio * STAGE_WEIGHT));
    } else {
      await loadAssetStage(sceneId, stage, scene[stage], resources, (ratio) => update(stage, baseProgress + ratio * STAGE_WEIGHT));
    }
    update(stage, baseProgress + STAGE_WEIGHT);
  }
  return resources;
}

async function loadContentVoiceStage(
  sceneId: string,
  stage: SceneDefinition['contentVoice'],
  resources: Map<string, unknown>,
  update: (ratio: number) => void,
): Promise<void> {
  const total = stage.translationKeys.length + stage.voice.length;
  if (total === 0) {
    update(1);
    return;
  }
  let completed = 0;
  for (const key of stage.translationKeys) {
    const value = translate(key);
    if (!value.trim() || value === key) {
      throw new Error('Scene localization key is not ready: ' + key);
    }
    completed += 1;
    update(completed / total);
  }
  await loadResolvedAssets(sceneId, 'voice', stage.voice, resources, () => {
    completed += 1;
    update(completed / total);
  });
}

async function loadAssetStage(
  sceneId: string,
  stage: Exclude<SceneStage, 'contentVoice'>,
  assets: SceneAssetReference[],
  resources: Map<string, unknown>,
  update: (ratio: number) => void,
): Promise<void> {
  if (assets.length === 0) {
    update(1);
    return;
  }
  let completed = 0;
  await loadResolvedAssets(sceneId, stage, assets, resources, () => {
    completed += 1;
    update(completed / assets.length);
  });
}

async function loadResolvedAssets(
  sceneId: string,
  stage: 'music' | 'sfx' | 'images' | 'video' | 'voice',
  assets: SceneAssetReference[],
  resources: Map<string, unknown>,
  onAssetReady: () => void,
): Promise<void> {
  const failures: unknown[] = [];
  await Promise.all(assets.map(async (asset) => {
    try {
      const resolved = resolveSceneAsset(sceneId, stage, asset);
      registerPixiAsset(resolved);
      const resource = await Assets.load(resolved.cacheKey);
      if (resource === undefined || resource === null) {
        throw new Error('Pixi Assets returned no resource for ' + asset.alias);
      }
      resources.set(asset.alias, resource);
      if (resolved.soundKind) {
        registerSoundAsset({
          id: asset.alias,
          kind: resolved.soundKind,
          playbackId: resolved.cacheKey,
        });
      }
      onAssetReady();
    } catch (error) {
      failures.push(error);
    }
  }));
  if (failures.length > 0) {
    throw failures[0];
  }
}

function resolveSceneAsset(
  sceneId: string,
  stage: 'music' | 'sfx' | 'images' | 'video' | 'voice',
  asset: SceneAssetReference,
): ResolvedSceneAsset {
  let src = asset.src;
  let localizedKind: LocalizedAssetKind | null = null;
  let localeKey = 'shared';
  if (asset.localizedAssetId) {
    const localized = resolveLocalizedAsset(asset.localizedAssetId);
    src = localized.url;
    localizedKind = localized.kind;
    localeKey = localized.locale;
  }
  if (!src) {
    throw new Error('Scene asset has no source: ' + asset.alias);
  }
  const expectedKind = stage === 'images' ? 'image' : stage;
  if (localizedKind && localizedKind !== expectedKind) {
    throw new Error('Localized scene asset kind mismatch for ' + asset.alias);
  }
  const data = stage === 'video'
    ? { ...(asset.data ?? {}), autoPlay: false, autoplay: false, muted: true, playsinline: true, preload: true }
    : stage === 'music' || stage === 'sfx' || stage === 'voice'
      ? { ...(asset.data ?? {}), autoPlay: false, autoplay: false }
      : asset.data;
  return {
    alias: asset.alias,
    cacheKey: ['geminants-scene', sceneId, stage, asset.alias, localeKey].join(':'),
    src,
    data,
    soundKind: stage === 'music' ? 'music' : stage === 'sfx' ? 'sfx' : stage === 'voice' ? 'voice' : undefined,
  };
}

function registerPixiAsset(asset: ResolvedSceneAsset): void {
  if (registeredCacheKeys.has(asset.cacheKey)) return;
  Assets.add({ alias: asset.cacheKey, src: asset.src, ...(asset.data ? { data: asset.data } : {}) });
  registeredCacheKeys.add(asset.cacheKey);
}

function createSceneAssets(sceneId: string, resources: Map<string, unknown>): SceneAssets {
  const aliases = Object.freeze([...resources.keys()]);
  return Object.freeze({
    sceneId,
    aliases,
    has(alias: string): boolean {
      return resources.has(alias);
    },
    get<T = unknown>(alias: string): T {
      if (!resources.has(alias)) {
        throw new Error('Scene asset is not declared or ready: ' + sceneId + '/' + alias);
      }
      return resources.get(alias) as T;
    },
  });
}

function createSceneLoaderController(sceneId: string): {
  update(stage: SceneStage, progress: number): void;
  waitForFailureAction(): Promise<LoaderAction>;
  destroy(): void;
} {
  const overlay = document.createElement('div');
  overlay.dataset.geminantsSceneLoader = '1';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  const panel = document.createElement('section');
  const artwork = document.createElement('div');
  const track = document.createElement('div');
  const fill = document.createElement('div');
  const percentage = document.createElement('div');
  const stageLabel = document.createElement('div');
  const errorRegion = document.createElement('div');
  const errorMessage = document.createElement('div');
  const retryButton = document.createElement('button');
  const backButton = document.createElement('button');

  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  retryButton.type = 'button';
  backButton.type = 'button';
  errorRegion.hidden = true;
  track.append(fill, percentage);
  errorRegion.append(errorMessage, retryButton, backButton);
  panel.append(artwork, track, stageLabel, errorRegion);
  overlay.append(panel);
  document.body.append(overlay);

  const parts: SceneLoaderSkinParts = {
    overlay, panel, artwork, track, fill, percentage, stageLabel, errorRegion, errorMessage, retryButton, backButton,
  };
  const skin = resolveSceneLoaderSkin(parts);
  let activeStage: SceneStage = 'music';
  let activeProgress = 0;
  let failed = false;

  const refreshText = (): void => {
    percentage.textContent = Math.round(activeProgress) + '%';
    stageLabel.textContent = translate(STAGE_TRANSLATION_KEYS[activeStage]);
    track.setAttribute('aria-label', stageLabel.textContent);
    retryButton.textContent = translate('system:sceneLoader.retry');
    backButton.textContent = translate('system:sceneLoader.back');
    if (failed) errorMessage.textContent = translate('system:sceneLoader.failed');
  };
  const unsubscribeLocale = subscribeToLocaleChanges(refreshText);

  function update(stage: SceneStage, progress: number): void {
    failed = false;
    activeStage = stage;
    activeProgress = Math.max(0, Math.min(100, progress));
    fill.style.transform = 'scaleX(' + activeProgress / 100 + ')';
    track.setAttribute('aria-valuenow', String(Math.round(activeProgress)));
    errorRegion.hidden = true;
    track.hidden = false;
    percentage.hidden = !skin.showPercentage;
    stageLabel.hidden = !skin.showStageLabel;
    refreshText();
    notifySceneLoaderSkin(skin, { sceneId, stage: activeStage, progress: activeProgress, status: 'loading' });
  }

  function waitForFailureAction(): Promise<LoaderAction> {
    failed = true;
    track.hidden = false;
    errorRegion.hidden = false;
    refreshText();
    notifySceneLoaderSkin(skin, { sceneId, stage: activeStage, progress: activeProgress, status: 'failed' });
    retryButton.focus();
    return new Promise((resolve) => {
      const choose = (action: LoaderAction): void => {
        retryButton.removeEventListener('click', chooseRetry);
        backButton.removeEventListener('click', chooseBack);
        retryButton.disabled = true;
        backButton.disabled = true;
        resolve(action);
      };
      const chooseRetry = (): void => choose('retry');
      const chooseBack = (): void => choose('back');
      retryButton.disabled = false;
      backButton.disabled = false;
      retryButton.addEventListener('click', chooseRetry);
      backButton.addEventListener('click', chooseBack);
    });
  }

  function destroy(): void {
    unsubscribeLocale();
    overlay.remove();
  }

  update('music', 0);
  overlay.dataset.geminantsScene = sceneId;
  return { update, waitForFailureAction, destroy };
}

function resolveSceneLoaderSkin(parts: SceneLoaderSkinParts): NormalizedSceneLoaderSkinSettings {
  try {
    return normalizeSkinSettings(applySceneLoaderSkin(parts));
  } catch (error) {
    console.error('[GeminantsSceneLoader] Skin presentation setup failed.', error);
    return normalizeSkinSettings();
  }
}

function normalizeSkinSettings(value?: SceneLoaderSkinSettings | void): NormalizedSceneLoaderSkinSettings {
  const settings = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    showPercentage: settings.showPercentage !== false,
    showStageLabel: settings.showStageLabel !== false,
    onStateChange: typeof settings.onStateChange === 'function'
      ? settings.onStateChange as (state: SceneLoaderSkinState) => void
      : () => undefined,
  };
}

function notifySceneLoaderSkin(skin: NormalizedSceneLoaderSkinSettings, state: SceneLoaderSkinState): void {
  try {
    skin.onStateChange(state);
  } catch (error) {
    console.error('[GeminantsSceneLoader] Skin presentation callback failed.', error);
  }
}

function normalizeManifest(source: SceneManifest): SceneManifest {
  if (!source || source.schemaVersion !== 1 || source.entryScene !== 'gameplay' || !source.scenes || typeof source.scenes !== 'object') {
    throw new Error('Invalid scene configuration.');
  }
  for (const [sceneId, scene] of Object.entries(source.scenes)) {
    if (!scene || scene.retention !== 'session' || !Array.isArray(scene.music) || !Array.isArray(scene.sfx) || !Array.isArray(scene.images) || !Array.isArray(scene.video) || !scene.contentVoice || !Array.isArray(scene.contentVoice.translationKeys) || !Array.isArray(scene.contentVoice.voice)) {
      throw new Error('Invalid Geminants scene definition: ' + sceneId);
    }
  }
  return source;
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });
}
