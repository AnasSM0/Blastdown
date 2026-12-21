import { dailyVersionById, type DailyVersion } from "../../config/daily";
import type { DailyRun, GridCell, HandPiece } from "../gameTypes";
import { createInitialRngState } from "../seededRandom";
import type { DailyDate } from "./dailyDate";
import { buildDailyDeal } from "./dailyDeal";
import { buildStartingBoard } from "./dailyPattern";

/** Everything a date's Daily is made of. */
export type DailyPuzzle = {
  date: DailyDate;
  versionId: number;
  candidate: number;
  board: GridCell[][];
  hands: HandPiece[][];
  /** Starts the random source that picks explosion rubble; the deal never uses it. */
  rubbleSeed: number;
  /** False only when no candidate passed the test player and the last one was used. */
  verified: boolean;
};

export type DailyStream = "board" | "deal" | "rubble";

/** The name of a date's run, without the stream. Also the run's `seed`. */
export function dailyRunSeed(date: DailyDate, versionId: number, candidate: number): string {
  return `daily:v${versionId}:${date}:c${candidate}`;
}

/** Three separate random sources per candidate, so the board, the deal and
 *  the rubble never move each other. */
export function dailyStreamSeed(
  date: DailyDate,
  versionId: number,
  candidate: number,
  stream: DailyStream,
): number {
  // Signed, like every saved random state; the generator treats both alike.
  return createInitialRngState(`${dailyRunSeed(date, versionId, candidate)}:${stream}`) | 0;
}

export function buildDailyCandidate(
  date: DailyDate,
  version: DailyVersion,
  candidate: number,
): Omit<DailyPuzzle, "verified"> {
  return {
    date,
    versionId: version.id,
    candidate,
    board: buildStartingBoard(dailyStreamSeed(date, version.id, candidate, "board"), version),
    hands: buildDailyDeal(dailyStreamSeed(date, version.id, candidate, "deal"), version),
    rubbleSeed: dailyStreamSeed(date, version.id, candidate, "rubble"),
  };
}

const dealCache = new Map<string, readonly HandPiece[][]>();

/**
 * Keep a built candidate's deal for the engine's refills. The engine would
 * build the same hands from the saved version anyway; this saves the work, and
 * lets a test version that is not in `DAILY_VERSIONS` be played.
 */
export function rememberDailyDeal(puzzle: Omit<DailyPuzzle, "verified">): void {
  dealCache.set(dailyRunSeed(puzzle.date, puzzle.versionId, puzzle.candidate), puzzle.hands);
}

/** Every hand of a Daily try's deal, from the date, version and candidate it
 *  was started with. Empty for an unknown version. */
export function dailyDealFor(run: DailyRun): readonly HandPiece[][] {
  const key = dailyRunSeed(run.date, run.versionId, run.candidate);
  const cached = dealCache.get(key);
  if (cached) {
    return cached;
  }
  const version = dailyVersionById(run.versionId);
  const hands = version
    ? buildDailyDeal(dailyStreamSeed(run.date, run.versionId, run.candidate, "deal"), version)
    : [];
  dealCache.set(key, hands);
  return hands;
}
