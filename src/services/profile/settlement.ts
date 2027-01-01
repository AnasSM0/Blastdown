import { BOLTS_SCORE_DIVISOR } from "../../config/balance";
import { afterFinishedRun, givenUpRunCounts } from "../../domain/adPace";
import type { GameState } from "../../domain/gameTypes";
import type { PersistedProfile } from "../storage/schemas";

/** @deprecated Dormant post-V1 economy helper; production settlement ignores it.
 * Bolts earned by a finished run (historical BUILD_SPEC.md §8.1):
 *  floor(score / 250) + successfully defused pieces. Pure — safe to call for
 *  display without settling. */
export function computeBoltsEarned(state: GameState): number {
  return Math.floor(state.score / BOLTS_SCORE_DIVISOR) + state.piecesDefused;
}

export type SettlementResult = {
  profile: PersistedProfile;
};

/** The best score a run competes with. A run that began under the rules before
 *  V2 is compared with the classic best, because the scores are not comparable. */
export function bestScoreFor(profile: PersistedProfile, state: GameState): number {
  return state.startedOnClassicRules ? profile.classicBestScore : profile.bestScore;
}

/** The best a run was measured against, kept aside as its settlement read it. */
export type BestAtSettlement = { runId: string; best: number };

/** The best a run was played against. Settling a run saves its score as the
 *  new best at once, so a run already settled reads the best kept aside then;
 *  any other run reads the saved best. */
export function bestBeforeRun(
  captured: BestAtSettlement | null | undefined,
  profile: PersistedProfile,
  state: GameState,
): number {
  return captured && captured.runId === runId(state) ? captured.best : bestScoreFor(profile, state);
}

/** Fold an ended run into the profile statistics. Settling the run that was
 *  settled last never counts twice; only its records (best score and combo) can
 *  still rise, for a run that went on after it was counted. Deprecated progression
 *  fields are preserved byte-for-byte for backward compatibility but are not
 *  earned, consumed, or required by current product behavior. */
export function settleRun(
  profile: PersistedProfile,
  state: GameState,
  now: number,
  options: { givenUp?: boolean } = {},
): SettlementResult {
  const id = runId(state);
  const best = Math.max(bestScoreFor(profile, state), state.score);
  const bestCombo = Math.max(profile.bestCombo, state.bestCombo);
  const records = {
    ...(state.startedOnClassicRules ? { classicBestScore: best } : { bestScore: best }),
    bestCombo,
  };
  if (profile.lastSettledRunId === id) {
    const unchanged = best === bestScoreFor(profile, state) && bestCombo === profile.bestCombo;
    return { profile: unchanged ? profile : { ...profile, ...records, updatedAt: now } };
  }
  const nextProfile: PersistedProfile = {
    ...profile,
    ...records,
    lastSettledRunId: id,
    totalRuns: profile.totalRuns + 1,
    piecesPlaced: profile.piecesPlaced + state.piecesPlaced,
    linesCleared: profile.linesCleared + state.linesCleared,
    piecesDefused: profile.piecesDefused + state.piecesDefused,
    explosions: profile.explosions + state.explosions,
    rubbleCleared: profile.rubbleCleared + state.rubbleCleared,
    // A run that ended because no piece fitted moves the pace of
    // advertisements between runs, and so does one the player gave up after
    // a minute's play (owner decision of 2027-01-01). Any other replaced run
    // does not.
    finishedRuns:
      state.status === "gameOver" || (options.givenUp === true && givenUpRunCounts(state))
        ? afterFinishedRun(profile).finishedRuns
        : profile.finishedRuns,
    updatedAt: now,
  };
  return { profile: nextProfile };
}

/** @deprecated Dormant post-V1 economy helper; no V1 session calls it.
 * Apply a mock "double Bolts" reward to a profile: bank the run's Bolts a
 *  second time (the base amount was already banked by `settleRun`). Pure and
 *  total; `boltsEarned` is clamped at 0 so it can never reduce a balance. The
 *  once-per-run guarantee (no repeated doubling) lives in the session, not
 *  here. */
export function applyDoubleBolts(profile: PersistedProfile, boltsEarned: number): PersistedProfile {
  return { ...profile, bolts: profile.bolts + Math.max(0, boltsEarned) };
}

/** Stable identity for a run, so settlement can run exactly once even across
 *  remounts and repeated callbacks. Seed + start time uniquely name a run. */
export function runId(state: GameState): string {
  return `${state.seed}:${state.startedAt}`;
}
