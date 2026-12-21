/** A calendar date where the player is, as "YYYY-MM-DD". */
export type DailyDate = string;

const DAY_MS = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

function fromUtcMs(ms: number): DailyDate {
  const date = new Date(ms);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(
    date.getUTCDate(),
    2,
  )}`;
}

function toUtcMs(date: DailyDate): number {
  const match = DATE_PATTERN.exec(date);
  if (!match) {
    throw new Error(`Not a daily date: ${date}`);
  }
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function isDailyDate(value: unknown): value is DailyDate {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    return false;
  }
  return fromUtcMs(toUtcMs(value)) === value;
}

/** The date at `epochMs` for a clock `utcOffsetMinutes` ahead of UTC. */
export function toDailyDate(epochMs: number, utcOffsetMinutes: number): DailyDate {
  return fromUtcMs(epochMs + utcOffsetMinutes * 60_000);
}

export function addDays(date: DailyDate, days: number): DailyDate {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS);
}

/** `to` minus `from`, in whole days. */
export function daysBetween(from: DailyDate, to: DailyDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}
