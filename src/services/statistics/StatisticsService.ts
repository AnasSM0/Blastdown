import type { StatisticsConfig } from "../../config/statistics";
import { toDailyDate } from "../../domain/daily/dailyDate";
import {
  advanceDay,
  DAY_ACTIVE,
  dropExpired,
  EMPTY_QUEUE,
  enqueue,
  holdSessionEnd,
  removeSent,
  resumeSession,
  takeBatch,
  toSentEvent,
  type QueuedEvent,
  type SentEvent,
} from "../../domain/statistics";
import type { AnalyticsEvent, AnalyticsService } from "../analytics/types";
import type { StorageService } from "../storage/StorageService";
import { buildRequest, type BuildFacts } from "./postHogRequest";
import { loadStatistics, saveStatistics, type StatisticsRecord } from "./statisticsStorage";

export type StatisticsService = AnalyticsService & {
  /** Reads the saved choice, day count and waiting events. Events tracked
   *  before that are held in memory, then kept or dropped. Never rejects. */
  start(): Promise<void>;
  isEnabled(): boolean;
  /** Off: stops at once and empties the waiting list. Never rejects. */
  setEnabled(enabled: boolean): Promise<void>;
  /** Sends what is waiting, unless a request is already on its way. Never rejects. */
  flush(): Promise<void>;
};

export type StatisticsServiceDeps = BuildFacts & {
  storage: StorageService;
  config: StatisticsConfig;
  now?: () => number;
  utcOffsetMinutes?: () => number;
  fetch?: typeof fetch;
  randomId?: () => string;
};

/** A version 4 UUID. It only keeps one event from being counted twice, so it
 *  does not need a secure source. */
function randomUuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (place) => {
    const digit = Math.floor(Math.random() * 16);
    return (place === "x" ? digit : (digit & 3) | 8).toString(16);
  });
}

/** Answers after which PostHog says never to send the same events again: a
 *  request it cannot read (400, 413, 415), or the month's free events used up
 *  (402). Kept, they would go out in vain at every session's start and end. */
const FINAL_REFUSALS: readonly number[] = [400, 402, 413, 415];

/** The events of an answered request to send again; null for all of them. */
async function idsToRetry(response: Response): Promise<Set<string> | null> {
  if (FINAL_REFUSALS.includes(response.status)) return new Set();
  if (!response.ok) return null;
  try {
    const answer = (await response.json()) as { results?: Record<string, { result?: unknown }> };
    const results = Object.entries(answer.results ?? {});
    return new Set(results.filter(([, entry]) => entry.result === "retry").map(([id]) => id));
  } catch {
    // Accepted, though the details cannot be read.
    return new Set();
  }
}

/** Sends a small, closed part of the game's events to PostHog, without
 *  anything that tells one phone from another (docs/ANALYTICS.md). It never
 *  throws into the game and the game never waits for it. */
export function createStatisticsService({
  storage,
  config,
  kind,
  build,
  now = Date.now,
  utcOffsetMinutes = () => -new Date().getTimezoneOffset(),
  fetch: send = (...args) => fetch(...args),
  randomId = randomUuid,
}: StatisticsServiceDeps): StatisticsService {
  const { host, projectKey } = config;

  /** Null until the saved record is read. */
  let record: StatisticsRecord | null = null;
  /** The player's choice, when made before that. */
  let earlyChoice: boolean | null = null;
  let early: { event: AnalyticsEvent; at: number; offset: number }[] = [];
  let starting: Promise<void> | null = null;
  /** Length of sessions that a short break did not end. */
  let carriedMs = 0;
  let sending: Promise<void> | null = null;
  let saving: Promise<void> | null = null;
  let unsaved = false;

  /** One write at a time, always of the newest record. After a failed write
   *  the record stays unsaved until the next chance. */
  function save(): Promise<void> {
    unsaved = true;
    saving ??= (async () => {
      try {
        while (unsaved && record) {
          unsaved = false;
          await saveStatistics(storage, record);
        }
      } catch {
        unsaved = true;
      } finally {
        saving = null;
      }
    })();
    return saving;
  }

  function change(next: StatisticsRecord): void {
    record = next;
    void save();
  }

  function note(event: AnalyticsEvent, at: number, offset: number): void {
    if (!record?.enabled || projectKey === null) return;
    const today = toDailyDate(at, offset);
    const { state: day, stamp, record: isNewDay } = advanceDay(record.day, today);
    const waitingBefore = record.queue.events.length;
    let queue = record.queue;
    const stamped = (sent: SentEvent): QueuedEvent => ({ ...sent, ...stamp, id: randomId(), at });

    if (isNewDay) queue = enqueue(queue, stamped({ name: DAY_ACTIVE, properties: {} }), at);
    const sent = toSentEvent(event);
    if (event.name === "session_start") {
      const resumed = resumeSession(queue, at);
      queue = resumed.queue;
      carriedMs += resumed.carriedMs;
    } else if (event.name === "session_end") {
      const durationMs = event.durationMs + carriedMs;
      carriedMs = 0;
      queue = holdSessionEnd(queue, stamped({ name: event.name, properties: { durationMs } }));
    } else if (sent) {
      queue = enqueue(queue, stamped(sent), at);
    }

    if (queue !== record.queue || day !== record.day) change({ ...record, day, queue });
    const reachedCount =
      waitingBefore < config.sendAtCount && queue.events.length >= config.sendAtCount;
    if (event.name === "session_start" || event.name === "session_end" || reachedCount) {
      void flush();
    }
  }

  async function post(batch: readonly QueuedEvent[], key: string): Promise<void> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(null);
      }, config.requestTimeoutMs);
    });
    const request = (async (): Promise<Set<string> | null> => {
      const { url, init } = buildRequest(
        batch,
        { build, kind },
        { host, projectKey: key },
        { id: randomId(), at: now() },
      );
      const response = await send(url, { ...init, signal: controller.signal });
      return idsToRetry(response);
    })();
    try {
      const retry = await Promise.race([request, timeout]);
      if (!retry || !record) return;
      const done = batch.map((event) => event.id).filter((id) => !retry.has(id));
      change({ ...record, queue: removeSent(record.queue, done) });
    } catch {
      // Offline or refused: the events stay for the next moment.
    } finally {
      clearTimeout(timer);
    }
  }

  function flush(): Promise<void> {
    if (sending) return sending;
    if (!record?.enabled || projectKey === null) return Promise.resolve();
    const batch = takeBatch(record.queue, now());
    if (batch.length === 0) return Promise.resolve();
    sending = post(batch, projectKey).finally(() => {
      sending = null;
    });
    return sending;
  }

  async function load(): Promise<void> {
    let loaded: StatisticsRecord;
    try {
      loaded = await loadStatistics(storage);
    } catch {
      // The choice is unknown: stay off, and write nothing over it.
      loaded = { enabled: false, day: null, queue: EMPTY_QUEUE };
    }
    const enabled = earlyChoice ?? loaded.enabled;
    record = {
      enabled,
      day: loaded.day,
      queue: enabled ? dropExpired(loaded.queue, now()) : EMPTY_QUEUE,
    };
    const held = early;
    early = [];
    for (const { event, at, offset } of held) note(event, at, offset);
  }

  function start(): Promise<void> {
    starting ??= load();
    return starting;
  }

  return {
    start,
    flush,
    track(event) {
      try {
        if (!record) {
          early.push({ event, at: now(), offset: utcOffsetMinutes() });
          if (early.length > config.maxQueued) early.shift();
          return;
        }
        note(event, now(), utcOffsetMinutes());
        if (unsaved) void save();
      } catch {
        // Statistics never reach into the game.
      }
    },
    isEnabled: () => record?.enabled ?? earlyChoice ?? true,
    async setEnabled(enabled) {
      if (!record) {
        earlyChoice = enabled;
        await start();
      }
      if (!record) return;
      carriedMs = 0;
      record = { ...record, enabled, queue: enabled ? record.queue : EMPTY_QUEUE };
      await save();
    },
  };
}
