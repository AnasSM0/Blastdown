import { STREAK_MILESTONES, STREAK_RESTORE_MAX_MISSED_DAYS } from "../../config/daily";
import { addDays, daysBetween, type DailyDate } from "./dailyDate";

/**
 * The Daily streak: finished scored tries on days in a row. A missed day
 * breaks it; a streak broken by 1 or 2 missed days can be restored by one
 * rewarded advertisement until the end of the third day after its last
 * finished Daily. The gap always counts from the last finished Daily.
 */
export type StreakState = {
  count: number;
  lastFinishedDate: DailyDate | null;
  longest: number;
  /** Missed days up to this date were bridged by a restore made before playing. */
  bridgedThrough: DailyDate | null;
  /** A broken streak set aside when the player finished a Daily without restoring. */
  held: { count: number; lastFinishedDate: DailyDate } | null;
};

export const EMPTY_STREAK: StreakState = {
  count: 0,
  lastFinishedDate: null,
  longest: 0,
  bridgedThrough: null,
  held: null,
};

export type StreakOffer = { count: number; lastDay: DailyDate };

export type StreakView = {
  current: number;
  longest: number;
  /** Open restore offer: the streak it would bring back, and its last day. */
  restore: StreakOffer | null;
};

/** The last day a streak last finished on `date` can be restored. */
function lastRestoreDay(date: DailyDate): DailyDate {
  return addDays(date, STREAK_RESTORE_MAX_MISSED_DAYS + 1);
}

/** Days missed between the last finished Daily and `today`. */
function missedDays(streak: StreakState, today: DailyDate): number {
  return streak.lastFinishedDate === null
    ? 0
    : Math.max(0, daysBetween(streak.lastFinishedDate, today) - 1);
}

function gapIsBridged(streak: StreakState, today: DailyDate): boolean {
  return (
    streak.bridgedThrough !== null &&
    missedDays(streak, today) > 0 &&
    daysBetween(addDays(today, -1), streak.bridgedThrough) >= 0
  );
}

type PendingOffer = StreakOffer & { kind: "held" | "gap" };

/** The offer the streak has on `today`, ignoring whether its last day has passed. */
function pendingOffer(streak: StreakState, today: DailyDate): PendingOffer | null {
  if (streak.lastFinishedDate === null) {
    return null;
  }
  const missed = missedDays(streak, today);
  if (missed === 0 || gapIsBridged(streak, today)) {
    return streak.held
      ? {
          kind: "held",
          count: streak.held.count,
          lastDay: lastRestoreDay(streak.held.lastFinishedDate),
        }
      : null;
  }
  // A record saved before the removal fix could hold a 0-day streak: nothing
  // to bring back.
  if (streak.count === 0) {
    return null;
  }
  return {
    kind: "gap",
    count: streak.count,
    lastDay: lastRestoreDay(streak.lastFinishedDate),
  };
}

function isOpen(offer: StreakOffer, today: DailyDate): boolean {
  return daysBetween(today, offer.lastDay) >= 0;
}

export function streakView(streak: StreakState, today: DailyDate): StreakView {
  const missed = missedDays(streak, today);
  const current = missed === 0 || gapIsBridged(streak, today) ? streak.count : 0;
  const offer = pendingOffer(streak, today);
  return {
    current,
    longest: streak.longest,
    restore: offer && isOpen(offer, today) ? { count: offer.count, lastDay: offer.lastDay } : null,
  };
}

export function streakAfterFinish(
  streak: StreakState,
  date: DailyDate,
): {
  streak: StreakState;
  milestone: number | null;
  broke: { count: number; missedDays: number } | null;
} {
  const last = streak.lastFinishedDate;
  if (last !== null && daysBetween(last, date) <= 0) {
    return { streak, milestone: null, broke: null };
  }
  const missed = missedDays(streak, date);
  let next: StreakState;
  let broke: { count: number; missedDays: number } | null = null;
  if (last === null) {
    next = { ...streak, count: 1, lastFinishedDate: date, bridgedThrough: null };
  } else if (missed === 0 || gapIsBridged(streak, date)) {
    next = { ...streak, count: streak.count + 1, lastFinishedDate: date, bridgedThrough: null };
  } else {
    broke = { count: streak.count, missedDays: missed };
    next = {
      ...streak,
      count: 1,
      lastFinishedDate: date,
      bridgedThrough: null,
      held:
        missed <= STREAK_RESTORE_MAX_MISSED_DAYS
          ? { count: streak.count, lastFinishedDate: last }
          : null,
    };
  }
  next = { ...next, longest: Math.max(next.longest, next.count) };
  const milestone = (STREAK_MILESTONES as readonly number[]).includes(next.count)
    ? next.count
    : null;
  return { streak: next, milestone, broke };
}

/**
 * Restore the streak after an earned reward. Unchanged when no offer is open.
 * `honour` is the offer the player saw when the advertisement started: it is
 * kept even if its last day ended while the advertisement was showing, as
 * long as it is still the streak's offer.
 */
export function streakAfterRestore(
  streak: StreakState,
  today: DailyDate,
  honour?: StreakOffer,
): StreakState {
  const offer = pendingOffer(streak, today);
  if (!offer) {
    return streak;
  }
  const honoured =
    honour !== undefined && honour.count === offer.count && honour.lastDay === offer.lastDay;
  if (!isOpen(offer, today) && !honoured) {
    return streak;
  }
  if (offer.kind === "held") {
    const count = offer.count + streak.count;
    return { ...streak, count, held: null, longest: Math.max(streak.longest, count) };
  }
  return { ...streak, bridgedThrough: addDays(today, -1) };
}

/**
 * Take back finished Dailies that internet time showed had not yet come.
 * `latestRemaining` is the latest finished date left after the removal.
 */
export function streakAfterRemoval(
  streak: StreakState,
  removedFinished: readonly DailyDate[],
  latestRemaining: DailyDate | null,
): StreakState {
  if (removedFinished.length === 0) {
    return streak;
  }
  // A streak set aside on the day that is now the latest finished one is the
  // streak again: the days after it that broke it are gone.
  const heldIsBack =
    streak.held !== null &&
    latestRemaining !== null &&
    streak.held.lastFinishedDate === latestRemaining;
  // While a finished day remains, the streak ending on it is at least 1 day.
  const count =
    latestRemaining === null
      ? 0
      : heldIsBack && streak.held
        ? streak.held.count
        : Math.max(1, streak.count - removedFinished.length);
  const longest =
    streak.longest === streak.count
      ? Math.max(count, streak.longest - removedFinished.length)
      : Math.max(count, streak.longest);
  const held =
    streak.held &&
    !heldIsBack &&
    latestRemaining !== null &&
    daysBetween(streak.held.lastFinishedDate, latestRemaining) > 0
      ? streak.held
      : null;
  return {
    count,
    lastFinishedDate: latestRemaining,
    longest,
    bridgedThrough: null,
    held,
  };
}
