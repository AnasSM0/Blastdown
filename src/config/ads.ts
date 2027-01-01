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

/** Safety limits for Google's side of an advertisement (playtest finding F5,
 *  2027-01-01), so a call that never answers cannot lock the game. How long
 *  the consent information may take before a reward tap gives up. */
export const CONSENT_INFO_LIMIT_MS = 15_000;

/** How long the advertisement system may take to start. */
export const ADS_START_LIMIT_MS = 15_000;

/** How long the consent form may stay unanswered before the game stops
 *  waiting for it. Generous: the player may be reading it. An answer that
 *  comes later is still kept for the next advertisement. */
export const CONSENT_FORM_LIMIT_MS = 120_000;

/** How long a reward advertisement may take to open while the game stays in
 *  front. If it has not opened by then, it is taken as failed. */
export const REWARDED_OPEN_LIMIT_MS = 15_000;

/** A loaded advertisement older than this is thrown away and loaded again
 *  (playtest finding F14): Google keeps one for about an hour. */
export const LOADED_AD_MAX_AGE_MS = 55 * 60_000;
