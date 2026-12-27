import { SENT_EVENT_NAMES, toSentEvent } from "../../../src/domain/statistics/sentEvents";
import type { AnalyticsEvent, AnalyticsEventName } from "../../../src/services/analytics/types";

/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require("fs") as { readFileSync: (path: string, enc: string) => string };
const { join } = require("path") as { join: (...parts: string[]) => string };
/* eslint-enable @typescript-eslint/no-require-imports */

/** Events the game notes but never sends (design, "What is sent"). A new event
 *  belongs here or in SENT_EVENT_NAMES: that is a decision about privacy, and
 *  the owner's, not a default. */
const NOT_SENT = [
  "piece_selected",
  "piece_placed",
  "piece_rejected",
  "line_clear",
  "piece_defused",
  "explosion",
  "rubble_cleared",
  "app_open",
  "session_start",
  "results_view",
] as const satisfies readonly AnalyticsEventName[];

const SENT: AnalyticsEvent[] = [
  { name: "session_end", durationMs: 1200 },
  { name: "tutorial_start" },
  { name: "tutorial_step", step: 2 },
  { name: "tutorial_complete" },
  { name: "tutorial_skip", step: 3 },
  { name: "run_start" },
  {
    name: "run_end",
    score: 10,
    turn: 9,
    bestCombo: 8,
    linesCleared: 7,
    piecesPlaced: 6,
    piecesDefused: 5,
    explosions: 4,
    rubbleCleared: 3,
    durationMs: 2,
  },
  { name: "freeze_offer" },
  { name: "freeze_result", result: "earned" },
  { name: "defuse_offer" },
  { name: "defuse_result", result: "closed" },
  { name: "undo_offer" },
  { name: "undo_result", result: "failed" },
  { name: "continue_offer" },
  { name: "continue_result", result: "unavailable" },
  { name: "between_runs_ad" },
  { name: "daily_start", verified: true },
  {
    name: "daily_finish",
    score: 900,
    stars: 2,
    allPlaced: false,
    freezeUsed: true,
    defuseUsed: false,
    undoUsed: true,
  },
  { name: "daily_practice_start" },
  { name: "daily_try_expired" },
  { name: "daily_date_doubt" },
  { name: "streak_milestone", days: 7 },
  { name: "streak_broken", days: 5, missedDays: 2 },
  { name: "streak_restore_offer" },
  { name: "streak_restore_result", outcome: "unavailable" },
  { name: "reminder_answer", answer: "denied" },
  { name: "settings_changed", setting: "musicEnabled", value: 0 },
];

describe("the closed list of sent events", () => {
  it.each(SENT.map((event) => [event.name, event] as const))(
    "sends %s with its own fields",
    (name, event) => {
      const { name: _name, ...properties } = event;
      expect(toSentEvent(event)).toEqual({ name, properties });
    },
  );

  it("is exactly the design's table and day_active", () => {
    expect([...SENT_EVENT_NAMES].sort()).toEqual(
      ["day_active", ...SENT.map((event) => event.name)].sort(),
    );
  });

  it.each(NOT_SENT)("does not send %s", (name) => {
    expect(toSentEvent({ name } as AnalyticsEvent)).toBeNull();
  });

  it("has a decision for every event the game can note", () => {
    const source = readFileSync(join(process.cwd(), "src/services/analytics/types.ts"), "utf8");
    const noted = [...source.matchAll(/name: "([a-z_]+)"/g)].map((match) => match[1]);
    expect(noted.length).toBeGreaterThan(30);
    const decided = new Set<string>([...SENT_EVENT_NAMES, ...NOT_SENT]);
    expect(noted.filter((name) => !decided.has(name))).toEqual([]);
    expect(NOT_SENT.filter((name) => SENT_EVENT_NAMES.includes(name))).toEqual([]);
  });

  it("does not send an unknown event or a field the design does not list", () => {
    expect(toSentEvent({ name: "something_new" } as unknown as AnalyticsEvent)).toBeNull();
    expect(toSentEvent({ name: "toString" } as unknown as AnalyticsEvent)).toBeNull();
    const withMore = { name: "tutorial_step", step: 1, device: "x" } as unknown as AnalyticsEvent;
    expect(toSentEvent(withMore)).toEqual({ name: "tutorial_step", properties: { step: 1 } });
  });

  it("caps long streaks", () => {
    expect(toSentEvent({ name: "streak_broken", days: 250, missedDays: 2 })?.properties).toEqual({
      days: 101,
      missedDays: 2,
    });
    expect(toSentEvent({ name: "streak_milestone", days: 100 })?.properties.days).toBe(100);
    expect(toSentEvent({ name: "streak_milestone", days: 101 })?.properties.days).toBe(101);
  });

  it.each([
    [1, 1],
    [60, 60],
    [61, 61],
    [300, 61],
  ])("sends %i missed days as %i, so a long absence does not stand out", (missedDays, sent) => {
    expect(toSentEvent({ name: "streak_broken", days: 5, missedDays })?.properties).toEqual({
      days: 5,
      missedDays: sent,
    });
  });
});
