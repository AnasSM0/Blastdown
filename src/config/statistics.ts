/** Anonymous statistics (docs/ANALYTICS.md). Limits and timings of the saved
 *  list and of sending. */
export type StatisticsConfig = {
  /** PostHog's address for events, without a trailing slash. */
  host: string;
  /** PostHog's public project key. Null: nothing is recorded or sent.
   *  Set it together with `host`: PostHog answers "ok" to a key of its other
   *  region too, and stores nothing. */
  projectKey: string | null;
  /** Events waiting at most; the oldest is dropped first. */
  maxQueued: number;
  /** An event that waited longer than this is dropped. */
  maxAgeMs: number;
  /** This many waiting events are sent without waiting for a session's end. */
  sendAtCount: number;
  /** A shorter break, such as a rewarded advertisement, does not end a session. */
  sessionBreakMs: number;
  /** The last day number, and the most missed days, sent as they are; anything
   *  above goes out as one more. */
  dayCap: number;
  /** The longest streak sent as it is; longer ones go out as one more. */
  streakCap: number;
  requestTimeoutMs: number;
};

export const STATISTICS: StatisticsConfig = {
  host: "https://eu.i.posthog.com",
  projectKey: "phc_kEVDWpgB3GdpzZMLgXVXpTqwDEoRBdHNP3o9KVtQoBzP",
  maxQueued: 200,
  maxAgeMs: 7 * 24 * 60 * 60 * 1000,
  sendAtCount: 20,
  sessionBreakMs: 30_000,
  dayCap: 60,
  streakCap: 100,
  requestTimeoutMs: 8_000,
};
