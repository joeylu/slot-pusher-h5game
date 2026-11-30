import { sound, type IMediaInstance, type PlayOptions } from '@pixi/sound';

export type SoundKind = 'music' | 'sfx' | 'voice';

export type SoundAssetRegistration = {
  id: string;
  kind: SoundKind;
  playbackId?: string;
};

export type SoundSettingsSnapshot = {
  musicEnabled: boolean;
  sfxEnabled: boolean;
};

export type SoundPlayOptions = PlayOptions;
export type SoundPlaybackResult = IMediaInstance | Promise<IMediaInstance | null>;

export type SoundSettingsListener = (snapshot: SoundSettingsSnapshot) => void;

type StoppableSoundInstance = {
  stop(): void;
  once?(event: 'end' | 'stop', listener: () => void): unknown;
};

type GeminantsRegisteredSoundAsset = {
  kind: SoundKind;
  playbackId: string;
};

const registeredSoundAssets = new Map<string, GeminantsRegisteredSoundAsset>();
const activeMusicInstances = new Set<StoppableSoundInstance>();
const activeSfxInstances = new Set<StoppableSoundInstance>();
const soundSettingsListeners = new Set<SoundSettingsListener>();

let musicEnabled = true;
let sfxEnabled = true;
let soundsPaused = false;
let playbackEpoch = 0;


export function registerSoundAsset(asset: SoundAssetRegistration): void {
  if (!asset || typeof asset.id !== 'string' || asset.id.trim().length === 0) {
    throw new Error('Geminants sound asset id must be a non-empty string.');
  }

  if (asset.kind !== 'music' && asset.kind !== 'sfx' && asset.kind !== 'voice') {
    throw new Error('Geminants sound asset kind must be music, sfx, or voice.');
  }

  const playbackId = asset.playbackId?.trim() || asset.id;
  registeredSoundAssets.set(asset.id, { kind: asset.kind, playbackId });
}

export function registerSoundAssets(assets: SoundAssetRegistration[]): void {
  for (const asset of assets) {
    registerSoundAsset(asset);
  }
}

export function getSoundSettings(): SoundSettingsSnapshot {
  return {
    musicEnabled,
    sfxEnabled,
  };
}

export function subscribeToSoundSettings(listener: SoundSettingsListener): () => void {
  soundSettingsListeners.add(listener);
  listener(getSoundSettings());

  return () => {
    soundSettingsListeners.delete(listener);
  };
}

export function unlockAudioFromGesture(): void {
  try {
    const context = sound.context as {
      playEmptySound?: () => void;
      audioContext?: { state?: string; resume?: () => Promise<void> };
    };
    context.playEmptySound?.();
    if (context.audioContext?.state === 'suspended' && typeof context.audioContext.resume === 'function') {
      void context.audioContext.resume().catch((error) => {
        console.warn('[GeminantsSound] Audio context unlock was deferred.', error);
      });
    }
  } catch (error) {
    console.warn('[GeminantsSound] Audio unlock attempt failed.', error);
  }
}

export function pauseAllSounds(): void {
  if (soundsPaused) {
    return;
  }

  soundsPaused = true;
  sound.pauseAll();
}

export function resumePausedSounds(): void {
  if (!soundsPaused) {
    return;
  }

  if (!musicEnabled) {
    stopInstances(activeMusicInstances);
  }
  if (!sfxEnabled) {
    stopInstances(activeSfxInstances);
  }

  soundsPaused = false;
  sound.resumeAll();
}

export function stopAllSounds(): void {
  const shouldResumeGlobalSound = soundsPaused;
  playbackEpoch += 1;
  sound.stopAll();
  activeMusicInstances.clear();
  activeSfxInstances.clear();
  soundsPaused = false;
  if (shouldResumeGlobalSound) {
    sound.resumeAll();
  }
}

export function setMusicEnabled(enabled: boolean): SoundSettingsSnapshot {
  musicEnabled = enabled;

  if (!musicEnabled) {
    stopInstances(activeMusicInstances);
  }

  emitSoundSettings();
  return getSoundSettings();
}

export function setSfxEnabled(enabled: boolean): SoundSettingsSnapshot {
  sfxEnabled = enabled;

  if (!sfxEnabled) {
    stopInstances(activeSfxInstances);
  }

  emitSoundSettings();
  return getSoundSettings();
}

export function isSoundEnabled(id: string): boolean {
  const kind = registeredSoundAssets.get(id)?.kind;

  if (kind === 'music') {
    return musicEnabled;
  }

  if (kind === 'sfx' || kind === 'voice') {
    return sfxEnabled;
  }

  return false;
}

export function playSoundByAlias(id: string, options?: SoundPlayOptions): SoundPlaybackResult | null {
  const asset = registeredSoundAssets.get(id);
  if (!asset) {
    throw new Error(`Geminants sound asset is not registered: ${id}`);
  }

  if (soundsPaused || !isSoundEnabled(id)) {
    return null;
  }

  const epoch = playbackEpoch;
  let result: IMediaInstance | Promise<IMediaInstance>;
  try {
    result = options === undefined ? sound.play(asset.playbackId) : sound.play(asset.playbackId, options);
  } catch (error) {
    reportGeminantsSoundPlaybackFailure(id, error);
    return null;
  }

  if (isPromiseLike(result)) {
    return Promise.resolve(result).then(
      (instance) => {
        trackPlayback(instance, asset.kind, epoch);
        return instance;
      },
      (error) => {
        reportGeminantsSoundPlaybackFailure(id, error);
        return null;
      },
    );
  }

  trackPlayback(result, asset.kind, epoch);

  return result;
}

function trackPlayback(result: unknown, kind: SoundKind, epoch: number): void {
  if (!result) {
    return;
  }

  if (!isStoppableSoundInstance(result)) {
    return;
  }

  if (epoch !== playbackEpoch || !isKindEnabled(kind)) {
    result.stop();
    return;
  }

  const instances = kind === 'music' ? activeMusicInstances : activeSfxInstances;
  instances.add(result);
  if (typeof result.once === 'function') {
    const remove = () => instances.delete(result);
    result.once('end', remove);
    result.once('stop', remove);
  }
}

function stopInstances(instances: Set<StoppableSoundInstance>): void {
  for (const instance of instances) {
    instance.stop();
  }

  instances.clear();
}

function isKindEnabled(kind: SoundKind): boolean {
  return kind === 'music' ? musicEnabled : sfxEnabled;
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return value !== null && typeof value === 'object' && 'then' in value && typeof value.then === 'function';
}

function reportGeminantsSoundPlaybackFailure(id: string, error: unknown): void {
  console.error(`[GeminantsSound] Playback failed for ${id}.`, error);
}

function isStoppableSoundInstance(value: unknown): value is StoppableSoundInstance {
  return value !== null && typeof value === 'object' && 'stop' in value && typeof value.stop === 'function';
}

function emitSoundSettings(): void {
  const snapshot = getSoundSettings();
  for (const listener of soundSettingsListeners) {
    listener(snapshot);
  }
}
