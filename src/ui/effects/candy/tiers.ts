/** How strong each clear is. Approved on the private page on 2026-12-18. Times
 *  are milliseconds, places page units (the board is 320 wide). */
export type CandyTier = Readonly<{
  /** Held breath before the first block swells. */
  pre: number;
  /** How much later each next block goes, away from the placed piece. */
  gap: number;
  swell: number;
  /** Size of a block as it breaks. */
  big: number;
  shards: number;
  crumbs: number;
  life: number;
  speed: number;
  shardSize: number;
  push: number;
  zoom: number;
  stars: number;
  word: number;
  wordHold: number;
  /** From the first break until the word. */
  wordWait: number;
}>;

export const CANDY_TIERS: readonly CandyTier[] = [
  {
    pre: 0,
    gap: 20,
    swell: 100,
    big: 1.22,
    shards: 6,
    crumbs: 2,
    life: 400,
    speed: 215,
    shardSize: 1.2,
    push: 3,
    zoom: 0.016,
    stars: 5,
    word: 48,
    wordHold: 640,
    wordWait: 70,
  },
  {
    pre: 30,
    gap: 24,
    swell: 115,
    big: 1.28,
    shards: 5,
    crumbs: 2,
    life: 560,
    speed: 255,
    shardSize: 1.26,
    push: 6,
    zoom: 0.03,
    stars: 9,
    word: 62,
    wordHold: 860,
    wordWait: 130,
  },
  {
    pre: 90,
    gap: 27,
    swell: 130,
    big: 1.34,
    shards: 4,
    crumbs: 1,
    life: 800,
    speed: 310,
    shardSize: 1.36,
    push: 10,
    zoom: 0.05,
    stars: 14,
    word: 74,
    wordHold: 1060,
    wordWait: 210,
  },
  {
    pre: 110,
    gap: 27,
    swell: 130,
    big: 1.36,
    shards: 4,
    crumbs: 1,
    life: 840,
    speed: 330,
    shardSize: 1.4,
    push: 12,
    zoom: 0.06,
    stars: 16,
    word: 74,
    wordHold: 1100,
    wordWait: 220,
  },
];

/** A last-second save: the board holds its breath this long. */
export const SAVE_HOLD_MS = 250;
/** An early stop shows its ring this long after the piece lands. */
export const DEFUSE_AT_MS = 150;
/** The fuse runs out and the block trembles this long before it blows. */
export const BOOM_MS = 430;
/** The earned star's way out, show and way back into its slot. */
export const STAR_FLIGHT_MS = 1350;

/** Praise by combo: first clear, then each step. */
export const STREAK_WORDS = ["", "NICE", "GREAT", "SUPER", "AMAZING", "UNREAL"] as const;

/** Combo colours, calm to hot. Never red: red is a fuse at 1. */
export const HEAT_COLORS = [
  "#ffc24b",
  "#ffc24b",
  "#ffb02e",
  "#ff9142",
  "#ff79ae",
  "#d98bff",
] as const;

/** Light thrown by a breaking block. */
export const BLOCK_LIGHT: Readonly<Record<string, string>> = {
  cyan: "#7fd0ff",
  pink: "#ff9dcb",
  amber: "#ffd166",
  green: "#7deda3",
  purple: "#c79bff",
  rubble: "#b09aa4",
};
