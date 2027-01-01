import {
  BETWEEN_RUNS_AD_EVERY_RUNS,
  FIRST_BETWEEN_RUNS_AD_AT_RUN,
  FULL_SCREEN_AD_MIN_GAP_MS,
  GIVEN_UP_RUN_MIN_PLAY_MS,
} from "../config/ads";
import type { GameState } from "./gameTypes";

/** What the pace of advertisements between runs depends on, and nothing else:
 *  never the board, the score or how a run went. Kept in the profile. */
export type AdPace = {
  /** Normal runs that ended because no piece fitted, plus normal runs given up
   *  after at least a minute of play (owner, 2027-01-01). A continued run
   *  counts once. Only the pace reads it; the player's "Runs played" is
   *  `totalRuns`. */
  finishedRuns: number;
  /** The finished-run count at which the next advertisement between runs is due. */
  nextAdAtRun: number;
  /** When the last full-screen advertisement that counts for the gap was shown:
   *  one between runs, or a reward advertisement watched to the end. 0 for never. */
  lastFullScreenAdAt: number;
};

export const INITIAL_AD_PACE: AdPace = {
  finishedRuns: 0,
  nextAdAtRun: FIRST_BETWEEN_RUNS_AD_AT_RUN,
  lastFullScreenAdAt: 0,
};

/** Whether a normal run the player gives up counts as a finished run for the
 *  pace: still in progress, something placed, and played at least
 *  `GIVEN_UP_RUN_MIN_PLAY_MS` from its start to its last move. Both times are
 *  the run's own saved ones, and its last move is never stamped before its
 *  start, so a clock set back leaves no time played. It cannot tell play from
 *  time the game sat closed: a run resumed the next day counts its whole span,
 *  as does a clock moved forward during a run. Time after the last move (the
 *  pause menu, the question) never counts. Never a Daily or practice try. */
export function givenUpRunCounts(state: GameState): boolean {
  return (
    state.daily === undefined &&
    state.status === "playing" &&
    state.piecesPlaced > 0 &&
    state.lastUpdatedAt - state.startedAt >= GIVEN_UP_RUN_MIN_PLAY_MS
  );
}

export function afterFinishedRun(pace: AdPace): AdPace {
  return { ...pace, finishedRuns: pace.finishedRuns + 1 };
}

/** The gap since the last full-screen advertisement has passed. A clock that
 *  went backwards counts as passed. */
function gapHasPassed(pace: AdPace, now: number): boolean {
  return (
    now < pace.lastFullScreenAdAt || now - pace.lastFullScreenAdAt >= FULL_SCREEN_AD_MIN_GAP_MS
  );
}

export function isBetweenRunsAdDue(pace: AdPace, now: number): boolean {
  return pace.finishedRuns >= pace.nextAdAtRun && gapHasPassed(pace, now);
}

export function afterBetweenRunsAd(pace: AdPace, now: number): AdPace {
  return {
    ...pace,
    nextAdAtRun: pace.finishedRuns + BETWEEN_RUNS_AD_EVERY_RUNS,
    lastFullScreenAdAt: now,
  };
}

/** A full-screen advertisement that counts for the gap has just closed: a
 *  reward advertisement watched to the end, or one between runs. */
export function afterRewardedAd(pace: AdPace, now: number): AdPace {
  return { ...pace, lastFullScreenAdAt: now };
}
