import { buildRequest } from "../../../src/services/statistics/postHogRequest";
import type { QueuedEvent } from "../../../src/domain/statistics";

const AT = Date.UTC(2026, 11, 25, 9, 30, 0, 125);
const EVENTS: QueuedEvent[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    at: AT,
    name: "day_active",
    properties: {},
    dayN: 0,
    cohortWeek: "2026-W52",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    at: AT + 5_000,
    name: "tutorial_step",
    properties: { step: 2 },
    dayN: 0,
    cohortWeek: "2026-W52",
  },
];

const build = (host = "https://stats.example") =>
  buildRequest(
    EVENTS,
    { build: "34", kind: "test" },
    { host, projectKey: "phc_dummy" },
    { id: "33333333-3333-4333-8333-333333333333", at: AT + 60_000 },
  );

describe("the request to PostHog", () => {
  it("goes to the configured host's events address", () => {
    expect(build().url).toBe("https://stats.example/i/v1/analytics/events");
    expect(build("http://127.0.0.1:9").url).toBe("http://127.0.0.1:9/i/v1/analytics/events");
  });

  it("carries exactly the design's facts for each event", () => {
    expect(JSON.parse(build().init.body as string)).toStrictEqual({
      created_at: "2026-12-25T09:31:00.125Z",
      batch: [
        {
          event: "day_active",
          uuid: "11111111-1111-4111-8111-111111111111",
          distinct_id: "11111111-1111-4111-8111-111111111111",
          timestamp: "2026-12-25T09:30:00.125Z",
          options: { process_person_profile: false },
          properties: {
            dayN: 0,
            cohortWeek: "2026-W52",
            build: "34",
            kind: "test",
            $geoip_disable: true,
          },
        },
        {
          event: "tutorial_step",
          uuid: "22222222-2222-4222-8222-222222222222",
          distinct_id: "22222222-2222-4222-8222-222222222222",
          timestamp: "2026-12-25T09:30:05.125Z",
          options: { process_person_profile: false },
          properties: {
            step: 2,
            dayN: 0,
            cohortWeek: "2026-W52",
            build: "34",
            kind: "test",
            $geoip_disable: true,
          },
        },
      ],
    });
  });

  it("sends only the headers PostHog requires, and no cookies", () => {
    const { init } = build();
    expect(init).toEqual({
      method: "POST",
      credentials: "omit",
      headers: {
        Authorization: "Bearer phc_dummy",
        "Content-Type": "application/json",
        "User-Agent": "blastdown/34",
        "PostHog-Sdk-Info": "blastdown/34",
        "PostHog-Request-Id": "33333333-3333-4333-8333-333333333333",
        "PostHog-Attempt": "1",
        "PostHog-Request-Timestamp": "2026-12-25T09:31:00.125Z",
      },
      body: expect.any(String),
    });
  });
});
