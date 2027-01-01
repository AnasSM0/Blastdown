import {
  BETWEEN_RUNS_AD_EVERY_RUNS,
  FIRST_BETWEEN_RUNS_AD_AT_RUN,
  FULL_SCREEN_AD_MIN_GAP_MS,
} from "../config/ads";

/** What the pace of advertisements between runs depends on, and nothing else:
 *  never the board, the score or how a run went. Kept in the profile. */
export type AdPace = {
  /** Normal runs that ended because no piece fitted. A continued run counts once. */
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
