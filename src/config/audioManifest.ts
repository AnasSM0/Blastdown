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
  button: sfx("button.wav", 55, 0.32, 45),
  selection: sfx("selection.wav", 75, 0.36, 35),
  placement: sfx("placement.wav", 130, 0.55, 30),
  invalid: sfx("invalid.wav", 180, 0.52, 80),
  lineClear: sfx("lineClear.wav", 348, 0.62, 70, true),
  clearDouble: sfx("clearDouble.wav", 393, 0.68, 80, true),
  clearTriple: sfx("clearTriple.wav", 438, 0.74, 90, true),
  clearOverload: sfx("clearOverload.wav", 483, 0.8, 110, true),
  timer2: sfx("timer2.wav", 155, 0.48, 120),
  timer1: sfx("timer1.wav", 230, 0.58, 120),
  defuse: sfx("defuse.wav", 392, 0.7, 100),
  clutch: sfx("clutch.wav", 476, 0.82, 120),
  freeze: sfx("freeze.wav", 395, 0.7, 100),
  defusePowerUp: sfx("defusePowerUp.wav", 411, 0.72, 100),
  explosion: sfx("explosion.wav", 546, 0.9, 160),
  rubbleClear: sfx("rubbleClear.wav", 209, 0.6, 70),
  gameOver: sfx("gameOver.wav", 758, 0.72, 180),
  newBest: sfx("newBest.wav", 716, 0.78, 180),
  star: sfx("star.wav", 716, 0.76, 180),
};

export const GAMEPLAY_MUSIC_MANIFEST = {
  fileName: "music-loop.wav",
  channel: "music",
  defaultVolume: 0.22,
  bpm: 100,
  bars: 8,
  status: "production-candidate",
  licenseRecord: "AUDIO_LICENSES.md",
} as const;
