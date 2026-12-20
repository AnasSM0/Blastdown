/// <reference types="node" />

import fs from "node:fs";
import path from "node:path";

import { GAMEPLAY_MUSIC_MANIFEST, SFX_AUDIO_MANIFEST } from "../../src/config/audioManifest";
import { feedbackSpec, type SemanticFeedbackCue } from "../../src/services/feedback";

type WavInfo = {
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  durationSeconds: number;
  peakDb: number;
  rmsDb: number;
  leadingSilenceMs: number;
  trailingSilenceMs: number;
  firstSamples: number[];
  lastSamples: number[];
};

function inspectWav(filePath: string): WavInfo {
  const bytes = fs.readFileSync(filePath);
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");

  let offset = 12;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let pcm = Buffer.alloc(0);
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") {
      expect(bytes.readUInt16LE(start)).toBe(1);
      channels = bytes.readUInt16LE(start + 2);
      sampleRate = bytes.readUInt32LE(start + 4);
      bitsPerSample = bytes.readUInt16LE(start + 14);
    } else if (id === "data") {
      pcm = bytes.subarray(start, start + size);
    }
    offset = start + size + (size % 2);
  }

  expect(bitsPerSample).toBe(16);
  const samples = Array.from(
    { length: pcm.length / 2 },
    (_, index) => pcm.readInt16LE(index * 2) / 32768,
  );
  let peak = 0;
  let squared = 0;
  let firstAudible = -1;
  let lastAudible = -1;
  samples.forEach((sample, index) => {
    const magnitude = Math.abs(sample);
    peak = Math.max(peak, magnitude);
    squared += sample * sample;
    if (magnitude >= 0.001) {
      if (firstAudible < 0) firstAudible = index;
      lastAudible = index;
    }
  });
  const frames = samples.length / channels;
  return {
    channels,
    sampleRate,
    bitsPerSample,
    durationSeconds: frames / sampleRate,
    peakDb: 20 * Math.log10(peak || 1e-9),
    rmsDb: 10 * Math.log10(squared / samples.length || 1e-9),
    leadingSilenceMs: (Math.max(0, firstAudible) / channels / sampleRate) * 1000,
    trailingSilenceMs:
      (Math.max(0, samples.length - 1 - lastAudible) / channels / sampleRate) * 1000,
    firstSamples: samples.slice(0, channels),
    lastSamples: samples.slice(-channels),
  };
}

const AUDIO_DIR = path.resolve(__dirname, "../../assets/audio");
/** The longest sound the builders may make (`MAX_SECONDS` in art/audio/build_sounds.py). */
const LONGEST_EFFECT_SECONDS = 1.6;

function packagedFiles(): string[] {
  return fs.readdirSync(AUDIO_DIR).filter((name) => name !== ".gitkeep");
}

/** What a player hears: the clip's own level, turned down by its place in the mix. */
function playedLevelDb(asset: keyof typeof SFX_AUDIO_MANIFEST): number {
  const definition = SFX_AUDIO_MANIFEST[asset];
  const info = inspectWav(path.join(AUDIO_DIR, definition.fileName));
  return info.rmsDb + 20 * Math.log10(definition.defaultVolume);
}

function licenceRows(): string[][] {
  return fs
    .readFileSync(path.resolve(__dirname, "../../assets/licenses/AUDIO_LICENSES.md"), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
}

const expectedCueAssets: Record<SemanticFeedbackCue, keyof typeof SFX_AUDIO_MANIFEST> = {
  uiTap: "button",
  piecePickup: "selection",
  undoApplied: "selection",
  validPlacement: "placement",
  invalidPlacement: "invalid",
  clearSingle: "lineClear",
  clearDouble: "clearDouble",
  clearTriple: "clearTriple",
  clearOverload: "clearOverload",
  timerWarning2: "timer2",
  timerWarning1: "timer1",
  naturalDefuse: "defuse",
  clutchDefuse: "clutch",
  freezeApplied: "freeze",
  defusePowerUpApplied: "defusePowerUp",
  explosion: "explosion",
  rubbleCleared: "rubbleClear",
  gameOver: "gameOver",
  newBest: "newBest",
  bestPassed: "newBest",
  starReached: "star",
  rewardFailure: "invalid",
};

describe("production audio manifest", () => {
  it("maps every semantic cue to its deliberate production asset", () => {
    for (const [cue, asset] of Object.entries(expectedCueAssets) as [
      SemanticFeedbackCue,
      keyof typeof SFX_AUDIO_MANIFEST,
    ][]) {
      expect(feedbackSpec(cue).asset).toBe(asset);
    }
  });

  it("references present, trimmed, phone-appropriate PCM SFX", () => {
    for (const definition of Object.values(SFX_AUDIO_MANIFEST)) {
      const filePath = path.join(AUDIO_DIR, definition.fileName);
      expect(fs.existsSync(filePath)).toBe(true);
      const info = inspectWav(filePath);
      expect(definition.status).toBe("production-candidate");
      expect(info.channels).toBe(1);
      expect(info.sampleRate).toBe(44_100);
      expect(info.durationSeconds).toBeGreaterThanOrEqual(0.045);
      expect(info.durationSeconds).toBeLessThanOrEqual(LONGEST_EFFECT_SECONDS);
      expect(Math.abs(info.durationSeconds * 1000 - definition.lengthMs)).toBeLessThan(1);
      expect(info.leadingSilenceMs).toBeLessThan(8);
      // A soft ending fades below hearing a little before the file stops.
      expect(info.trailingSilenceMs).toBeLessThan(70);
      expect(info.peakDb).toBeGreaterThanOrEqual(-8);
      expect(info.peakDb).toBeLessThanOrEqual(-1);
    }
  });

  it("makes a bigger clear louder, from one line to four", () => {
    const levels = (["lineClear", "clearDouble", "clearTriple", "clearOverload"] as const).map(
      playedLevelDb,
    );
    for (let lines = 1; lines < levels.length; lines += 1) {
      expect(levels[lines]).toBeGreaterThan(levels[lines - 1]);
    }
  });

  it("makes the fuse at 1 more urgent than the fuse at 2", () => {
    expect(playedLevelDb("timer1")).toBeGreaterThan(playedLevelDb("timer2"));
  });

  it("ships the owner's music as one small compressed file", () => {
    const filePath = path.join(AUDIO_DIR, GAMEPLAY_MUSIC_MANIFEST.fileName);
    const bytes = fs.readFileSync(filePath);

    expect(GAMEPLAY_MUSIC_MANIFEST.fileName).toBe("music-loop.m4a");
    expect(GAMEPLAY_MUSIC_MANIFEST.status).toBe("production-candidate");
    expect(bytes.toString("ascii", 4, 8)).toBe("ftyp");
    expect(bytes.length).toBeLessThan(1_700_000);
  });

  it("keeps the complete audio package below four MiB", () => {
    const totalBytes = packagedFiles().reduce(
      (total, name) => total + fs.statSync(path.join(AUDIO_DIR, name)).size,
      0,
    );
    expect(totalBytes).toBeLessThan(4 * 1024 * 1024);
  });

  it("packages exactly the files the app plays", () => {
    const played = [
      ...Object.values(SFX_AUDIO_MANIFEST).map(({ fileName }) => fileName),
      GAMEPLAY_MUSIC_MANIFEST.fileName,
    ];
    expect(packagedFiles().sort()).toEqual([...played].sort());
  });

  it("records one licence row, with source, creator and licence, for every packaged file", () => {
    const rows = licenceRows();
    for (const fileName of packagedFiles()) {
      const matching = rows.filter(([file]) => file === `\`${fileName}\``);
      expect(matching).toHaveLength(1);
      const [, source, creator, licence] = matching[0];
      expect(source).not.toBe("");
      expect(creator).not.toBe("");
      expect(licence).toMatch(/CC0/);
    }
    expect(rows).toHaveLength(packagedFiles().length);
  });

  it("keeps legacy Revive out of the production manifest", () => {
    expect(Object.keys(SFX_AUDIO_MANIFEST)).not.toContain("revive");
    expect(fs.existsSync(path.join(AUDIO_DIR, "revive.wav"))).toBe(false);
    expect(Object.values(expectedCueAssets)).not.toContain("revive");
    expect(Object.keys(SFX_AUDIO_MANIFEST).some((name) => /bolt/i.test(name))).toBe(false);
  });
});
