/** The pace of advertisements between runs: the owner's "Standard" pick
 *  (2026-12-27, docs/superpowers/specs/2026-12-27-stage-4a-money-features-design.md).
 *  None after the first finished run, then one after every second finished
 *  run, and never within two minutes of the previous full-screen advertisement. */

/** The finished run after which the first advertisement between runs is due. */
export const FIRST_BETWEEN_RUNS_AD_AT_RUN = 2;

/** Finished runs from one advertisement between runs to the next. */
export const BETWEEN_RUNS_AD_EVERY_RUNS = 2;

/** A normal run the player gives up (Pause then Restart, or NEW GAME on Home
 *  over a saved run) counts as a finished run for the pace once it has been
 *  played this long, measured from its start to its last move (owner decision
 *  of 2027-01-01, "Count restarted runs"). Shorter, it counts for nothing. */
export const GIVEN_UP_RUN_MIN_PLAY_MS = 60_000;

/** No advertisement between runs this soon after the previous full-screen
 *  advertisement: one between runs, or a reward advertisement watched to the
 *  end. A reward advertisement closed early does not count (owner decision of
 *  2027-01-01, "Only watched ads count"). */
export const FULL_SCREEN_AD_MIN_GAP_MS = 120_000;

/** How long leaving a finished run waits for Google's consent information
 *  before it carries on without an advertisement. The answer keeps arriving in
 *  the background, and the form (if one is needed) is asked the next time the
 *  player leaves a run; it never appears in the middle of a run. */
export const CONSENT_INFO_WAIT_MS = 2_000;

/** Once a run has finished, each normal run loads the advertisement between
 *  runs at its start and once more when it has been played this long, measured
 *  from its start to its last move (retest leftover R3). An earlier attempt
 *  that loaded nothing (consent information or the start of the advertisement
 *  system failing or too slow) is then tried again well before the run is
 *  left, since leaving never waits for a load. A load on its way, or one
 *  already loaded, is kept; it never asks the consent form. */
export const BETWEEN_RUNS_AD_RETRY_AFTER_PLAY_MS = 60_000;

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

/** How long a full-screen advertisement (reward or between runs) may take to
 *  open once it is asked to show, while the game stays in front. If it has not
 *  opened by then, it is taken as failed. */
export const FULL_SCREEN_AD_OPEN_LIMIT_MS = 8_000;

/** How long a tap on a reward button (CONTINUE, Freeze, Defuse, Undo, the
 *  streak restore) waits for its advertisement to be ready to show, counted
 *  from the tap; the wait stops while Google's consent form is up. Past it the
 *  player is told no advertisement is ready and can try again (device
 *  playtest item D1). */
export const REWARDED_TAP_WAIT_MS = 6_000;

/** A loaded advertisement older than this is thrown away and loaded again
 *  (playtest finding F14): Google keeps one for about an hour. */
export const LOADED_AD_MAX_AGE_MS = 55 * 60_000;
