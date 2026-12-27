import { STATISTICS } from "../../config/statistics";
import type { AnalyticsEvent } from "../../services/analytics/types";

/** Recorded by the statistics themselves, once for each day the game is opened. */
export const DAY_ACTIVE = "day_active";

type SentName =
  | "session_end"
  | "tutorial_start"
  | "tutorial_step"
  | "tutorial_complete"
  | "tutorial_skip"
  | "run_start"
  | "run_end"
  | "freeze_offer"
  | "freeze_result"
  | "defuse_offer"
  | "defuse_result"
  | "undo_offer"
  | "undo_result"
  | "continue_offer"
  | "continue_result"
  | "between_runs_ad"
  | "daily_start"
  | "daily_finish"
  | "daily_practice_start"
  | "daily_try_expired"
  | "daily_date_doubt"
  | "streak_milestone"
  | "streak_broken"
  | "streak_restore_offer"
  | "streak_restore_result"
  | "reminder_answer"
  | "settings_changed";

type FieldsOf<N extends SentName> = Exclude<keyof Extract<AnalyticsEvent, { name: N }>, "name">;

/** The closed list: which events leave the phone, and with which of their own
 *  fields. An event or a field that is not here cannot be sent. Adding either
 *  changes what the privacy policy promises, so it is the owner's decision. */
const SENT_FIELDS: { readonly [N in SentName]: { readonly [F in FieldsOf<N>]: true } } = {
  session_end: { durationMs: true },
  tutorial_start: {},
  tutorial_step: { step: true },
  tutorial_complete: {},
  tutorial_skip: { step: true },
  run_start: {},
  run_end: {
    score: true,
    turn: true,
    bestCombo: true,
    linesCleared: true,
    piecesPlaced: true,
    piecesDefused: true,
    explosions: true,
    rubbleCleared: true,
    durationMs: true,
  },
  freeze_offer: {},
  freeze_result: { result: true },
  defuse_offer: {},
  defuse_result: { result: true },
  undo_offer: {},
  undo_result: { result: true },
  continue_offer: {},
  continue_result: { result: true },
  between_runs_ad: {},
  daily_start: { verified: true },
  daily_finish: {
    score: true,
    stars: true,
    allPlaced: true,
    freezeUsed: true,
    defuseUsed: true,
    undoUsed: true,
  },
  daily_practice_start: {},
  daily_try_expired: {},
  daily_date_doubt: {},
  streak_milestone: { days: true },
  streak_broken: { days: true, missedDays: true },
  streak_restore_offer: {},
  streak_restore_result: { outcome: true },
  reminder_answer: { answer: true },
  settings_changed: { setting: true, value: true },
};

export type SentValue = number | boolean | string;
export type SentEvent = { name: string; properties: Record<string, SentValue> };

export const SENT_EVENT_NAMES: readonly string[] = [DAY_ACTIVE, ...Object.keys(SENT_FIELDS)];

/** The fields an event of this name may carry, or null when it is not sent. */
export function sentFieldsOf(name: string): readonly string[] | null {
  if (name === DAY_ACTIVE) return [];
  return Object.hasOwn(SENT_FIELDS, name) ? Object.keys(SENT_FIELDS[name as SentName]) : null;
}

/** The part of an event that may leave the phone; null when none of it may. */
export function toSentEvent(event: AnalyticsEvent): SentEvent | null {
  const fields = sentFieldsOf(event.name);
  if (!fields) return null;
  const values = event as unknown as Record<string, SentValue>;
  const properties: Record<string, SentValue> = {};
  for (const field of fields) properties[field] = values[field];
  if (event.name === "streak_milestone" || event.name === "streak_broken") {
    properties.days = Math.min(event.days, STATISTICS.streakCap + 1);
  }
  if (event.name === "streak_broken") {
    properties.missedDays = Math.min(event.missedDays, STATISTICS.dayCap + 1);
  }
  return { name: event.name, properties };
}
