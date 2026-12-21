import {
  clearPreloadedSource,
  createAudioPlayer,
  preload as preloadAudio,
  setAudioModeAsync,
  setIsAudioActiveAsync,
  type AudioPlayer,
} from "expo-audio";

import { GAMEPLAY_MUSIC_MANIFEST, SFX_AUDIO_MANIFEST } from "../../config/audioManifest";
import { feedbackSpec, playbackRateForSemitones } from "../feedback";
import { MUSIC_SOURCE, SFX_SOURCES } from "./sfxAssets";
import type { AudioChannelSettings, AudioService, SfxAssetName } from "./types";

const MUSIC_VOLUME = GAMEPLAY_MUSIC_MANIFEST.defaultVolume;
/** The music drops to under a third while an explosion or the end of a run sounds. */
const EXPLOSION_DUCK_VOLUME = MUSIC_VOLUME * 0.3;
export const EXPLOSION_DUCK_MS = 520;
export const MAX_SFX_VOICES = 4;
const MAX_DEDUPE_IDENTITIES = 256;

type Voice = {
  player: AudioPlayer;
  priority: number;
  startedAt: number;
  /** When the recording will be over. Asking the player (`player.playing`) makes
   *  the game wait for the main thread, once per player, and that thread is busy
   *  drawing the very effects the sound belongs to. */
  endsAt: number;
};

function safe(action: () => void): void {
  try {
    action();
  } catch {
    // Audio is non-essential; a player error must never break gameplay.
  }
}

function safeAsync(action: () => Promise<unknown>): void {
  try {
    void action().catch(() => {});
  } catch {
    // Some native adapters can throw before returning their promise.
  }
}

function isPlaying(voice: Voice): boolean {
  return Date.now() < voice.endsAt;
}

function silence(voice: Voice): void {
  voice.endsAt = 0;
  safe(() => voice.player.pause());
}

/** Expo Audio implementation with one bounded reusable player per asset that
 * is actually requested. The preload cache removes first-hit latency without
 * allocating an unbounded player set; at most four SFX can remain active. */
export function createExpoAudioService(): AudioService {
  const voices = new Map<SfxAssetName, Voice>();
  const playedIdentities = new Set<string>();
  const identityOrder: string[] = [];
  const lastPlayedAt = new Map<SfxAssetName, number>();
  const preloadedSources = [...Object.values(SFX_SOURCES), MUSIC_SOURCE];
  let settings: AudioChannelSettings = { soundEnabled: true, musicEnabled: true };
  let music: AudioPlayer | null = null;
  let musicPlaying = false;
  let musicWanted = false;
  let suspended = false;
  let preloaded = false;
  let released = false;
  let startedAt = 0;
  let duckTimer: ReturnType<typeof setTimeout> | null = null;
  let activation: Promise<boolean> | null = null;
  // A preceding service/activity may have left the shared native module off.
  let nativeActive = false;
  let modeConfigured = false;
  let lifecycleGeneration = 0;
  let sfxGeneration = 0;

  function activate(enabled: boolean): void {
    // Expo's synchronous play() can run before its asynchronous activation.
    // Serialize native transitions as well as waiting before requesting play.
    const previous = activation ?? Promise.resolve(true);
    const pending = previous
      .then(async () => {
        if (released) return;
        if (enabled && !modeConfigured) {
          await setAudioModeAsync({ playsInSilentMode: true });
          modeConfigured = true;
        }
        if (!released) await setIsAudioActiveAsync(enabled);
      })
      .then(
        () => {
          nativeActive = enabled && !released;
          return !released;
        },
        () => {
          nativeActive = false;
          return false;
        },
      );
    activation = pending;
    void pending.then(() => {
      if (activation === pending) activation = null;
    });
  }

  function whenActive(action: () => void): void {
    if (released || suspended) return;
    if (!nativeActive && !activation) activate(true);
    if (!activation) {
      safe(action);
      return;
    }
    const generation = lifecycleGeneration;
    void activation.then((ready) => {
      if (ready && generation === lifecycleGeneration && !released && !suspended) safe(action);
    });
  }

  function remember(identity: string): boolean {
    if (playedIdentities.has(identity)) return false;
    playedIdentities.add(identity);
    identityOrder.push(identity);
    if (identityOrder.length > MAX_DEDUPE_IDENTITIES) {
      const oldest = identityOrder.shift();
      if (oldest) playedIdentities.delete(oldest);
    }
    return true;
  }

  function playerFor(asset: SfxAssetName): Voice | null {
    const existing = voices.get(asset);
    if (existing) return existing;
    let player: AudioPlayer | null = null;
    safe(() => {
      player = createAudioPlayer(SFX_SOURCES[asset]);
    });
    if (!player) return null;
    const voice = { player, priority: 0, startedAt: 0, endsAt: 0 };
    voices.set(asset, voice);
    return voice;
  }

  function ensureMusic(): AudioPlayer | null {
    if (!music) {
      safe(() => {
        music = createAudioPlayer(MUSIC_SOURCE);
        music.loop = true;
        music.volume = MUSIC_VOLUME;
      });
    }
    return music;
  }

  function clearDuck(): void {
    if (duckTimer) {
      clearTimeout(duckTimer);
      duckTimer = null;
    }
    if (music) {
      safe(() => {
        if (music) music.volume = MUSIC_VOLUME;
      });
    }
  }

  function stopSfx(): void {
    sfxGeneration += 1;
    for (const voice of voices.values()) {
      if (isPlaying(voice)) silence(voice);
    }
  }

  const service: AudioService = {
    preload() {
      if (preloaded || released) return;
      preloaded = true;
      // Audio is noncritical startup work. This method is first called after
      // persisted settings hydrate, so native audio-mode setup and asset cache
      // warming cannot compete with Home's initial render.
      if (!suspended) activate(true);
      for (const source of preloadedSources) safeAsync(() => preloadAudio(source));
    },
    configure(next) {
      settings = next;
      if (!next.soundEnabled) stopSfx();
      if (!next.musicEnabled) service.stopMusic();
    },
    play(request) {
      if (released || suspended || !settings.soundEnabled) return;
      if (activation || !nativeActive) {
        const generation = sfxGeneration;
        whenActive(() => {
          if (generation === sfxGeneration) service.play(request);
        });
        return;
      }
      if (!remember(request.identity) || released || suspended || !settings.soundEnabled) return;
      const spec = feedbackSpec(request.cue);
      const definition = SFX_AUDIO_MANIFEST[spec.asset];
      const now = Date.now();
      const previousPlay = lastPlayedAt.get(spec.asset);
      if (previousPlay !== undefined && now - previousPlay < definition.minimumRetriggerMs) return;

      if (spec.ducks) {
        for (const voice of voices.values()) {
          if (isPlaying(voice) && voice.priority < spec.priority) silence(voice);
        }
      }

      const existing = voices.get(spec.asset);
      const active = [...voices.values()].filter(isPlaying);
      if ((!existing || !isPlaying(existing)) && active.length >= MAX_SFX_VOICES) {
        const victim = [...active].sort(
          (a, b) => a.priority - b.priority || a.startedAt - b.startedAt,
        )[0];
        if (victim.priority > spec.priority) return;
        silence(victim);
      }

      const voice = playerFor(spec.asset);
      if (!voice) return;
      lastPlayedAt.set(spec.asset, now);
      voice.priority = spec.priority;
      voice.startedAt = ++startedAt;
      voice.endsAt = now + definition.lengthMs;
      safe(() => {
        voice.player.shouldCorrectPitch = false;
        voice.player.setPlaybackRate(
          playbackRateForSemitones(definition.pitchVariationAllowed ? (request.semitones ?? 0) : 0),
        );
        voice.player.volume = spec.volume;
        void voice.player.seekTo(0).catch(() => {});
        voice.player.play();
      });

      if (spec.ducks && music) {
        clearDuck();
        safe(() => {
          if (music) music.volume = EXPLOSION_DUCK_VOLUME;
        });
        duckTimer = setTimeout(() => {
          duckTimer = null;
          if (!suspended && music) {
            safe(() => {
              if (music) music.volume = MUSIC_VOLUME;
            });
          }
        }, EXPLOSION_DUCK_MS);
      }
    },
    startMusic() {
      if (released || suspended || musicPlaying || !settings.musicEnabled) return;
      musicWanted = true;
      const player = ensureMusic();
      if (!player) return;
      whenActive(() => {
        if (!musicWanted || musicPlaying || !settings.musicEnabled) return;
        player.play();
        musicPlaying = true;
      });
    },
    pauseMusic() {
      musicWanted = false;
      if (!music || !musicPlaying) return;
      musicPlaying = false;
      safe(() => music?.pause());
    },
    resumeMusic() {
      if (music) service.startMusic();
    },
    stopMusic() {
      musicWanted = false;
      clearDuck();
      if (!music) return;
      musicPlaying = false;
      safe(() => {
        music?.pause();
        void music?.seekTo(0).catch(() => {});
      });
    },
    suspend() {
      if (released || suspended) return;
      suspended = true;
      lifecycleGeneration += 1;
      clearDuck();
      stopSfx();
      service.pauseMusic();
      activate(false);
    },
    resume() {
      if (released || !suspended) return;
      suspended = false;
      lifecycleGeneration += 1;
      activate(true);
    },
    stopAll() {
      stopSfx();
      service.stopMusic();
    },
    release() {
      if (released) return;
      released = true;
      lifecycleGeneration += 1;
      service.stopAll();
      for (const voice of voices.values()) safe(() => voice.player.remove());
      voices.clear();
      if (music) safe(() => music?.remove());
      music = null;
      for (const source of preloaded ? preloadedSources : []) {
        safeAsync(() => clearPreloadedSource(source));
      }
      playedIdentities.clear();
      identityOrder.length = 0;
      lastPlayedAt.clear();
    },
  };

  return service;
}
