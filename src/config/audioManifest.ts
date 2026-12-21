import type { SfxAssetName } from "../services/audio/types";

export type AudioAssetStatus = "production-candidate";

export type SfxAssetDefinition = Readonly<{
  fileName: string;
  channel: "sfx";
  /** The length of the recording, so the mixer knows what is still playing. */
  lengthMs: number;
  defaultVolume: number;
  minimumRetriggerMs: number;
  pitchVariationAllowed: boolean;
  status: AudioAssetStatus;
  licenseRecord: "AUDIO_LICENSES.md";
}>;

const sfx = (
  fileName: string,
  lengthMs: number,
  defaultVolume: number,
  minimumRetriggerMs: number,
  pitchVariationAllowed = false,
  status: AudioAssetStatus = "production-candidate",
): SfxAssetDefinition => ({
  fileName,
  channel: "sfx",
  lengthMs,
  defaultVolume,
  minimumRetriggerMs,
  pitchVariationAllowed,
  status,
  licenseRecord: "AUDIO_LICENSES.md",
});

/** Production mix metadata. Binary `require` calls stay in sfxAssets.ts so
 * Metro can statically discover them; this manifest owns semantic tuning and
 * auditable file identity. */
export const SFX_AUDIO_MANIFEST: Readonly<Record<SfxAssetName, SfxAssetDefinition>> = {
  button: sfx("button.wav", 60, 0.32, 45),
  selection: sfx("selection.wav", 100, 0.36, 35),
  placement: sfx("placement.wav", 348, 0.55, 30),
  invalid: sfx("invalid.wav", 225, 0.7, 80),
  lineClear: sfx("lineClear.wav", 581, 0.62, 70, true),
  clearDouble: sfx("clearDouble.wav", 956, 0.68, 80, true),
  clearTriple: sfx("clearTriple.wav", 1025, 0.74, 90, true),
  clearOverload: sfx("clearOverload.wav", 1259, 0.8, 110, true),
  timer2: sfx("timer2.wav", 1147, 0.8, 120),
  timer1: sfx("timer1.wav", 1376, 0.95, 120),
  defuse: sfx("defuse.wav", 678, 0.9, 100),
  clutch: sfx("clutch.wav", 1580, 0.95, 120),
  freeze: sfx("freeze.wav", 1557, 0.85, 100),
  defusePowerUp: sfx("defusePowerUp.wav", 1580, 0.85, 100),
  explosion: sfx("explosion.wav", 1445, 1, 160),
  rubbleClear: sfx("rubbleClear.wav", 656, 0.8, 70),
  gameOver: sfx("gameOver.wav", 1110, 0.72, 180),
  newBest: sfx("newBest.wav", 1414, 0.78, 180),
  star: sfx("star.wav", 949, 0.76, 180),
};

/** "Cozy Puzzle In-Game 1" by MintoDog, the whole track: 64 bars that run back
 * into the start. The file is quiet and steady, so this volume sits under every
 * effect. */
export const GAMEPLAY_MUSIC_MANIFEST = {
  fileName: "music-loop.m4a",
  channel: "music",
  defaultVolume: 0.39,
  bpm: 118,
  bars: 64,
  status: "production-candidate",
  licenseRecord: "AUDIO_LICENSES.md",
} as const;
