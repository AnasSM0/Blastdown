import type { DailyDate } from "../domain/daily/dailyDate";

/**
 * Everything that makes a date's Daily Puzzle. A puzzle never changes once its
 * date has come: to tune any of this, add a new entry with a future `fromDate`
 * and keep the old one, so phones on two game versions show the same puzzle.
 */
export type DailyVersion = {
  id: number;
  fromDate: DailyDate;
  /** Hands dealt in a Daily. */
  handCount: number;
  handSize: number;
  /** Fuse pieces in every hand. */
  fuses: number;
  /** Chance of one more fuse piece in a hand. */
  extraFuseChance: number;
  /** Scores for one, two and three stars. Provisional until the owner has played several days. */
  starScores: readonly [number, number, number];
  /** The starting board: block count range, and the most blocks in any row or column. */
  pattern: { minBlocks: number; maxBlocks: number; maxLineFill: number };
  /** Candidates the test player tries for a date before the last one is used anyway. */
  candidateLimit: number;
};

/** Ascending by `fromDate`. Never edit an entry whose date has come. */
export const DAILY_VERSIONS: readonly DailyVersion[] = [
  {
    id: 1,
    fromDate: "2026-12-01",
    handCount: 11,
    handSize: 3,
    fuses: 1,
    extraFuseChance: 0.35,
    starScores: [1_000, 2_000, 3_000],
    pattern: { minBlocks: 10, maxBlocks: 16, maxLineFill: 5 },
    candidateLimit: 12,
  },
];

/** The latest version whose `fromDate` is on or before `date`; the first one for earlier dates. */
export function dailyVersionFor(
  date: DailyDate,
  versions: readonly DailyVersion[] = DAILY_VERSIONS,
): DailyVersion {
  let chosen = versions[0];
  for (const version of versions) {
    if (version.fromDate <= date) {
      chosen = version;
    }
  }
  return chosen;
}

export function dailyVersionById(
  id: number,
  versions: readonly DailyVersion[] = DAILY_VERSIONS,
): DailyVersion | undefined {
  return versions.find((version) => version.id === id);
}

/** Power-ups a Daily try gives, free. No rewarded uses inside a Daily. */
export const DAILY_FREE_KIT = { freeze: 1, defuse: 1, undo: 1 } as const;
