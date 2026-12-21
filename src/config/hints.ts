/** First-use hints for the power-ups. */

/** A hint counts as seen, and is saved so, once it has been on screen this
 *  long. One that goes sooner will come back. */
export const HINT_SEEN_AFTER_MS = 2_000;

/** A hint stays at least this long, and until the player has made one more
 *  move, whichever is later. It goes at once if its reason goes. */
export const HINT_MIN_SHOW_MS = 2_500;
