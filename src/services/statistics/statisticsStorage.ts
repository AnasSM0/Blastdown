import { isDailyDate } from "../../domain/daily/dailyDate";
import {
  EMPTY_QUEUE,
  sentFieldsOf,
  type DayCountState,
  type QueuedEvent,
  type SentValue,
  type StatisticsQueue,
} from "../../domain/statistics";
import { STORAGE_KEYS } from "../storage/keys";
import type { StorageService } from "../storage/StorageService";

export type StatisticsRecord = {
  /** The player's choice. On until they turn it off. */
  enabled: boolean;
  day: DayCountState | null;
  queue: StatisticsQueue;
};

const SCHEMA_VERSION = 1;

/** PostHog refuses a whole request for one id that is not a UUID. */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSentValue(value: unknown): value is SentValue {
  return typeof value === "boolean" || typeof value === "string" || Number.isFinite(value);
}

/** Only what the closed list allows today can come back out of the saved list. */
function isQueuedEvent(value: unknown): value is QueuedEvent {
  if (!isRecord(value) || typeof value.name !== "string" || !isRecord(value.properties)) {
    return false;
  }
  const fields = sentFieldsOf(value.name);
  return (
    fields !== null &&
    Object.entries(value.properties).every(
      ([field, entry]) => fields.includes(field) && isSentValue(entry),
    ) &&
    typeof value.id === "string" &&
    UUID.test(value.id) &&
    Number.isFinite(value.at) &&
    Number.isInteger(value.dayN) &&
    typeof value.cohortWeek === "string"
  );
}

function parseDay(value: unknown): DayCountState | null {
  if (!isRecord(value) || !isDailyDate(value.firstOpenDate)) return null;
  const last = value.lastRecordedDay;
  if (last !== null && !(Number.isInteger(last) && (last as number) >= 0)) return null;
  return { firstOpenDate: value.firstOpenDate, lastRecordedDay: last as number | null };
}

function parseQueue(value: unknown): StatisticsQueue {
  if (!isRecord(value) || !Array.isArray(value.events)) return EMPTY_QUEUE;
  const held = value.heldSessionEnd;
  if (!value.events.every(isQueuedEvent)) return EMPTY_QUEUE;
  if (held !== null && !(isQueuedEvent(held) && held.name === "session_end")) return EMPTY_QUEUE;
  return { events: value.events, heldSessionEnd: held };
}

function parse(raw: string | null): StatisticsRecord {
  let value: unknown = null;
  try {
    value = raw === null ? null : JSON.parse(raw);
  } catch {
    // Unreadable: a first open.
  }
  const saved = isRecord(value) ? value : {};
  const current = saved.schemaVersion === SCHEMA_VERSION;
  return {
    // Read apart from the rest: "off" holds whatever else is wrong.
    enabled: saved.enabled !== false,
    day: current ? parseDay(saved.day) : null,
    queue: current ? parseQueue(saved.queue) : EMPTY_QUEUE,
  };
}

/** Always a valid record; each unreadable part is treated as never saved.
 *  Rejects only when the storage itself does. */
export async function loadStatistics(storage: StorageService): Promise<StatisticsRecord> {
  return parse(await storage.getItem(STORAGE_KEYS.statistics));
}

export async function saveStatistics(
  storage: StorageService,
  record: StatisticsRecord,
): Promise<void> {
  await storage.setItem(
    STORAGE_KEYS.statistics,
    JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...record }),
  );
}
