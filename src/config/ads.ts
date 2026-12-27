/** The pace of advertisements between runs: the owner's "Standard" pick
 *  (2026-12-27, docs/superpowers/specs/2026-12-27-stage-4a-money-features-design.md).
 *  None after the first finished run, then one after every second finished
 *  run, and never within two minutes of the previous full-screen advertisement. */

/** The finished run after which the first advertisement between runs is due. */
export const FIRST_BETWEEN_RUNS_AD_AT_RUN = 2;

/** Finished runs from one advertisement between runs to the next. */
export const BETWEEN_RUNS_AD_EVERY_RUNS = 2;

/** No advertisement between runs this soon after any full-screen advertisement,
 *  reward advertisements included. */
export const FULL_SCREEN_AD_MIN_GAP_MS = 120_000;

/** How long leaving a finished run waits for Google's consent information
 *  before it carries on without an advertisement. The answer keeps arriving in
 *  the background, and the form (if one is needed) is asked the next time the
 *  player leaves a run; it never appears in the middle of a run. */
export const CONSENT_INFO_WAIT_MS = 2_000;

/** If Google's advertisement between runs never reports that it closed, it is
 *  taken as closed this long after the game is back in front, so the player is
 *  never left on a screen that does not answer. */
export const INTERSTITIAL_RETURN_GRACE_MS = 3_000;
