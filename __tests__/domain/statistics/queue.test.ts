import { STATISTICS } from "../../../src/config/statistics";
import {
  dropExpired,
  EMPTY_QUEUE,
  enqueue,
  holdSessionEnd,
  removeSent,
  resumeSession,
  takeBatch,
  type QueuedEvent,
} from "../../../src/domain/statistics/queue";

const NOW = Date.UTC(2026, 11, 25, 12);
const { maxAgeMs, maxQueued, sessionBreakMs } = STATISTICS;

const event = (id: string, at = NOW): QueuedEvent => ({
  id,
  at,
  name: "run_start",
  properties: {},
  dayN: 0,
  cohortWeek: "2026-W52",
});
const sessionEnd = (id: string, at: number, durationMs: number): QueuedEvent => ({
  ...event(id, at),
  name: "session_end",
  properties: { durationMs },
});
const ids = (events: readonly QueuedEvent[]) => events.map((entry) => entry.id);
const filled = (count: number) =>
  Array.from({ length: count }, (_, i) => event(`e${i}`)).reduce(
    (queue, entry) => enqueue(queue, entry, NOW),
    EMPTY_QUEUE,
  );

describe("the waiting list", () => {
  it("drops the oldest event past 200", () => {
    const queue = enqueue(filled(maxQueued), event("last"), NOW);
    expect(queue.events).toHaveLength(200);
    expect(queue.events[0].id).toBe("e1");
    expect(queue.events[199].id).toBe("last");
  });

  it("counts a held session end in the 200", () => {
    const queue = holdSessionEnd(filled(maxQueued), sessionEnd("end", NOW, 5));
    expect(queue.events).toHaveLength(199);
    expect(resumeSession(queue, NOW + sessionBreakMs).queue.events).toHaveLength(200);
  });

  it("drops events older than 7 days", () => {
    const old = event("old", NOW - maxAgeMs - 1);
    const week = event("week", NOW - maxAgeMs);
    const queue = { events: [old, week], heldSessionEnd: null };
    expect(ids(enqueue(queue, event("new"), NOW).events)).toEqual(["week", "new"]);
    expect(ids(takeBatch(queue, NOW))).toEqual(["week"]);
    expect(ids(dropExpired(queue, NOW).events)).toEqual(["week"]);
  });

  it("drops a held session end older than 7 days", () => {
    const queue = holdSessionEnd(EMPTY_QUEUE, sessionEnd("end", NOW - maxAgeMs - 1, 5));
    expect(dropExpired(queue, NOW)).toEqual(EMPTY_QUEUE);
    expect(takeBatch(queue, NOW)).toEqual([]);
  });

  it("removes exactly the sent events, a held session end included", () => {
    const queue = holdSessionEnd(filled(3), sessionEnd("end", NOW, 5));
    expect(removeSent(queue, ["e1", "gone"])).toEqual({
      events: [event("e0"), event("e2")],
      heldSessionEnd: sessionEnd("end", NOW, 5),
    });
    expect(removeSent(queue, ["end"]).heldSessionEnd).toBeNull();
  });
});

describe("a session's end", () => {
  const held = holdSessionEnd(filled(1), sessionEnd("end", NOW, 90_000));

  it("is held, not queued", () => {
    expect(ids(held.events)).toEqual(["e0"]);
    expect(held.heldSessionEnd?.id).toBe("end");
  });

  it("is dropped by a start within the break, and its length carried on", () => {
    expect(resumeSession(held, NOW + 20_000)).toEqual({ queue: filled(1), carriedMs: 90_000 });
    expect(resumeSession(held, NOW + sessionBreakMs - 1).carriedMs).toBe(90_000);
  });

  it.each([sessionBreakMs, sessionBreakMs + 1, 5 * 60 * 60 * 1000])(
    "joins the list when the start comes %i ms later",
    (gap) => {
      const { queue, carriedMs } = resumeSession(held, NOW + gap);
      expect(ids(queue.events)).toEqual(["e0", "end"]);
      expect(queue.heldSessionEnd).toBeNull();
      expect(carriedMs).toBe(0);
    },
  );

  it("joins the list when the clock was set back in between", () => {
    const { queue, carriedMs } = resumeSession(held, NOW - 60_000);
    expect(ids(queue.events)).toEqual(["e0", "end"]);
    expect(carriedMs).toBe(0);
  });

  it("leaves a list with nothing held as it is", () => {
    expect(resumeSession(filled(1), NOW)).toEqual({ queue: filled(1), carriedMs: 0 });
  });

  it("is sendable only once the break has passed", () => {
    expect(ids(takeBatch(held, NOW + sessionBreakMs - 1))).toEqual(["e0"]);
    expect(ids(takeBatch(held, NOW + sessionBreakMs))).toEqual(["e0", "end"]);
  });

  it("does not lose an earlier held end", () => {
    const queue = holdSessionEnd(held, sessionEnd("end2", NOW + 1, 3));
    expect(ids(queue.events)).toEqual(["e0", "end"]);
    expect(queue.heldSessionEnd?.id).toBe("end2");
  });
});
