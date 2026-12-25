import type { QueuedEvent } from "../../domain/statistics";

/** What every event says about the game that sent it. */
export type BuildFacts = { build: string | null; kind: "test" | "release" };

const EVENTS_PATH = "/i/v1/analytics/events";

/** One request in the form of PostHog's Capture v1
 *  (https://posthog.com/docs/api/capture-v1). `docs/ANALYTICS.md` lists all it
 *  may say; nothing may be added here without the owner's decision.
 *
 *  PostHog demands an identifier on every event: each event brings its own
 *  random one, never used for another event. `request.id` is as random and is
 *  made anew for each request. User-Agent is set because the phone's own would
 *  name its model or software. */
export function buildRequest(
  events: readonly QueuedEvent[],
  facts: BuildFacts,
  config: { host: string; projectKey: string },
  request: { id: string; at: number },
): { url: string; init: RequestInit } {
  const client = `blastdown/${facts.build ?? "unknown"}`;
  const sentAt = new Date(request.at).toISOString();
  return {
    url: `${config.host}${EVENTS_PATH}`,
    init: {
      method: "POST",
      credentials: "omit",
      headers: {
        Authorization: `Bearer ${config.projectKey}`,
        "Content-Type": "application/json",
        "User-Agent": client,
        "PostHog-Sdk-Info": client,
        "PostHog-Request-Id": request.id,
        "PostHog-Attempt": "1",
        "PostHog-Request-Timestamp": sentAt,
      },
      body: JSON.stringify({
        created_at: sentAt,
        batch: events.map((event) => ({
          event: event.name,
          uuid: event.id,
          distinct_id: event.id,
          timestamp: new Date(event.at).toISOString(),
          options: { process_person_profile: false },
          properties: {
            ...event.properties,
            dayN: event.dayN,
            cohortWeek: event.cohortWeek,
            build: facts.build,
            kind: facts.kind,
            // Read by PostHog's location step, which then leaves the event alone.
            $geoip_disable: true,
          },
        })),
      }),
    },
  };
}
