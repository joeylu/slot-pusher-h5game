import { playSoundByAlias, subscribeToSoundSettings, type SoundPlaybackResult } from '../services/sound';

const MUSIC_ALIASES = ['music-cabinet', 'music-table'] as const;
const MUSIC_VOLUME = 0.36;

type SoundInstance = NonNullable<Awaited<SoundPlaybackResult>>;
type MusicAlias = (typeof MUSIC_ALIASES)[number];

export function createCabinetAudio(soundAllowed: () => boolean) {
  const musicInstances = new Map<MusicAlias, SoundInstance>();
  const activeEffects = new Set<SoundInstance>();
  let musicEnabled = false;
  let refreshMusicOnStep = true;
  let musicRequest = 0;
  let effectsEpoch = 0;
  let mixedCover = -1;

  function sound(id: string, speed = 1, volume = 0.68, start = 0): void {
    if (!soundAllowed()) return;
    const epoch = effectsEpoch;
    const playback = playSoundByAlias(`arcade.${id}`, { speed, volume, start });
    const remember = (instance: SoundInstance | null) => {
      if (!instance) return;
      if (epoch !== effectsEpoch) {
        instance.stop();
        return;
      }
      activeEffects.add(instance);
      const release = () => { activeEffects.delete(instance); };
      instance.once('end', release);
      instance.once('stop', release);
    };
    if (playback instanceof Promise) void playback.then(remember);
    else remember(playback);
  }

  function stopEffects(): void {
    effectsEpoch++;
    for (const instance of activeEffects) instance.stop();
    activeEffects.clear();
  }

  function stopMusic(): void {
    musicRequest++;
    for (const instance of musicInstances.values()) instance.stop();
    musicInstances.clear();
  }

  function musicVolume(alias: MusicAlias): number {
    return MUSIC_VOLUME * (alias === 'music-table' ? mixedCover : 1 - mixedCover);
  }

  function refreshMusic(coverOpen: number, musicAllowed: boolean): void {
    if (!refreshMusicOnStep) return;
    refreshMusicOnStep = false;
    stopMusic();
    if (!musicEnabled || !soundAllowed() || !musicAllowed) return;
    const request = musicRequest;
    mixedCover = coverOpen;
    // Both arrangements share a loop length and downbeat. The cover blends them in place.
    for (const alias of MUSIC_ALIASES) {
      const playback = playSoundByAlias(`arcade.${alias}`, { loop: true, volume: musicVolume(alias) });
      const remember = (instance: Awaited<SoundPlaybackResult>) => {
        if (!instance) return;
        if (request !== musicRequest) {
          instance.stop();
          return;
        }
        musicInstances.set(alias, instance);
        instance.volume = musicVolume(alias);
        instance.once('stop', () => { if (musicInstances.get(alias) === instance) musicInstances.delete(alias); });
      };
      if (playback instanceof Promise) void playback.then(remember);
      else remember(playback);
    }
  }

  function mixCover(coverOpen: number): void {
    if (mixedCover === coverOpen) return;
    mixedCover = coverOpen;
    for (const [alias, instance] of musicInstances) instance.volume = musicVolume(alias);
  }

  function setCabinetSoundEnabled(enabled: boolean): void {
    if (enabled) refreshMusicOnStep = true;
    else {
      stopMusic();
      stopEffects();
    }
  }

  function observeSettings(): () => void {
    return subscribeToSoundSettings((settings) => {
      if (musicEnabled === settings.musicEnabled) return;
      musicEnabled = settings.musicEnabled;
      if (musicEnabled) refreshMusicOnStep = true;
      else stopMusic();
    });
  }

  return { sound, stopMusic, stopEffects, refreshMusic, mixCover, setCabinetSoundEnabled, observeSettings };
}
