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
  /** Placing every piece earns the first star, whatever the score. */
  allPlacedStar: boolean;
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
    starScores: [2_600, 2_900, 3_300],
    pattern: { minBlocks: 10, maxBlocks: 16, maxLineFill: 5 },
    candidateLimit: 12,
    allPlacedStar: false,
  },
  // Version 1 with one change: placing all pieces earns the first star (owner,
  // 2026-12-26). Its puzzles differ from version 1's from its date, because the
  // version is part of what each puzzle is drawn from.
  {
    id: 2,
    fromDate: "2026-12-29",
    handCount: 11,
    handSize: 3,
    fuses: 1,
    extraFuseChance: 0.35,
    starScores: [2_600, 2_900, 3_300],
    pattern: { minBlocks: 10, maxBlocks: 16, maxLineFill: 5 },
    candidateLimit: 12,
    allPlacedStar: true,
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

/** A broken streak can be restored after this many missed days at most. */
export const STREAK_RESTORE_MAX_MISSED_DAYS = 2;

/** Streak lengths that get a small celebration. */
export const STREAK_MILESTONES = [7, 30, 100] as const;

/** Daily results older than this many days before the newest are dropped. About
 *  a year, so My Progress can show a year of Daily days. */
export const DAILY_RESULT_KEEP_DAYS = 400;

/** How far the phone's clock may run ahead of the time since it was switched
 *  on, between two readings, before the date is in doubt. */
export const DAILY_CLOCK_TOLERANCE_MS = 10 * 60_000;

/** How long the time check may take before it is given up, silently. */
export const DAILY_TIME_CHECK_TIMEOUT_MS = 4_000;

/** The public time source: a HEAD request whose answer's Date header is read.
 *  Google's connectivity check page, which Android phones already ask; it
 *  answers with no body. Nothing about the player is sent. */
export const DAILY_TIME_SOURCE_URL = "https://www.google.com/generate_204";

/** After a successful time check, no other is made for this long while the
 *  phone stays switched on: the time since then is counted on the phone. */
export const DAILY_TIME_CHECK_INTERVAL_MS = 30 * 60_000;

/** A Daily try still open after midnight can be finished until this hour of
 *  the next day and counts for its own date. */
export const DAILY_TRY_GRACE_HOUR = 3;

/** The reminder, if the player turns it on: 19:00 local on each of the next
 *  three days that still need one. */
export const REMINDER_HOUR = 19;
export const REMINDER_DAYS_AHEAD = 3;
export const REMINDER_TITLE = "Today's puzzle is ready";
export const REMINDER_BODY = "A new BlastDown Daily is waiting.";
/** Android notification channel. The name is what the player sees in settings. */
export const REMINDER_CHANNEL_ID = "daily-reminder";
export const REMINDER_CHANNEL_NAME = "Daily reminder";
