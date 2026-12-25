import { STATISTICS } from "../../config/statistics";
import type { DayStamp } from "./dayCount";
import type { SentEvent } from "./sentEvents";

export type QueuedEvent = SentEvent &
  DayStamp & {
    /** Random and for this one event only; forgotten once the event is sent. */
    id: string;
    /** When the event happened, epoch milliseconds. */
    at: number;
  };

/** Events waiting to be sent, oldest first. The newest `session_end` is held
 *  apart until it is known that the break after it was not a short one. */
export type StatisticsQueue = {
  events: readonly QueuedEvent[];
  heldSessionEnd: QueuedEvent | null;
};

export const EMPTY_QUEUE: StatisticsQueue = { events: [], heldSessionEnd: null };

function withinLimit(queue: StatisticsQueue): StatisticsQueue {
  const room = STATISTICS.maxQueued - (queue.heldSessionEnd ? 1 : 0);
  return queue.events.length > room ? { ...queue, events: queue.events.slice(-room) } : queue;
}

/** Drops what has waited too long. */
export function dropExpired(queue: StatisticsQueue, now: number): StatisticsQueue {
  const fresh = (event: QueuedEvent) => now - event.at <= STATISTICS.maxAgeMs;
  const held = queue.heldSessionEnd;
  return {
    events: queue.events.filter(fresh),
    heldSessionEnd: held && fresh(held) ? held : null,
  };
}

export function enqueue(queue: StatisticsQueue, event: QueuedEvent, now: number): StatisticsQueue {
  const kept = dropExpired(queue, now);
  return withinLimit({ ...kept, events: [...kept.events, event] });
}

function releaseHeld(queue: StatisticsQueue): StatisticsQueue {
  return queue.heldSessionEnd
    ? { events: [...queue.events, queue.heldSessionEnd], heldSessionEnd: null }
    : queue;
}

/** Holds a `session_end` back; one still held from before joins the list. */
export function holdSessionEnd(queue: StatisticsQueue, event: QueuedEvent): StatisticsQueue {
  return withinLimit({ ...releaseHeld(queue), heldSessionEnd: event });
}

/** On a session's start. After a short break the held end is dropped and its
 *  length handed back, to be added to the next one; otherwise it joins the
 *  list. A start before the held end (clock set back) is not a short break. */
export function resumeSession(
  queue: StatisticsQueue,
  startedAt: number,
): { queue: StatisticsQueue; carriedMs: number } {
  const held = queue.heldSessionEnd;
  if (!held) return { queue, carriedMs: 0 };
  const breakMs = startedAt - held.at;
  if (breakMs >= 0 && breakMs < STATISTICS.sessionBreakMs) {
    return {
      queue: { ...queue, heldSessionEnd: null },
      carriedMs: Number(held.properties.durationMs),
    };
  }
  return { queue: releaseHeld(queue), carriedMs: 0 };
}

/** What can be sent now. A held end is included once the break is long enough. */
export function takeBatch(queue: StatisticsQueue, now: number): QueuedEvent[] {
  const { events, heldSessionEnd: held } = dropExpired(queue, now);
  return held && now - held.at >= STATISTICS.sessionBreakMs ? [...events, held] : [...events];
}

export function removeSent(queue: StatisticsQueue, ids: readonly string[]): StatisticsQueue {
  const sent = new Set(ids);
  const held = queue.heldSessionEnd;
  return {
    events: queue.events.filter((event) => !sent.has(event.id)),
    heldSessionEnd: held && sent.has(held.id) ? null : held,
  };
}
