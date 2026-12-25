import { advanceDay, firstOpenWeek, stampFor } from "../../../src/domain/statistics/dayCount";
import { addDays } from "../../../src/domain/daily/dailyDate";

const FIRST = "2026-12-25"; // Friday of 2026-W52

describe("day counting", () => {
  it("records day 0 on the first open", () => {
    expect(advanceDay(null, FIRST)).toEqual({
      state: { firstOpenDate: FIRST, lastRecordedDay: 0 },
      stamp: { dayN: 0, cohortWeek: "2026-W52" },
      record: true,
    });
  });

  it("records a calendar date once, and the next date again", () => {
    const first = advanceDay(null, FIRST);
    const again = advanceDay(first.state, FIRST);
    expect(again).toEqual({ ...first, record: false });

    const next = advanceDay(again.state, addDays(FIRST, 1));
    expect(next.record).toBe(true);
    expect(next.stamp).toEqual({ dayN: 1, cohortWeek: "2026-W52" });
    expect(next.state.lastRecordedDay).toBe(1);
  });

  it("counts days away, not opens", () => {
    const { state } = advanceDay(null, FIRST);
    const later = advanceDay(state, addDays(FIRST, 7));
    expect(later.record).toBe(true);
    expect(later.stamp.dayN).toBe(7);
  });

  it("never gives a negative day when the clock is before the first open", () => {
    const { state } = advanceDay(null, FIRST);
    expect(advanceDay(state, addDays(FIRST, -400))).toEqual({
      state,
      stamp: { dayN: 0, cohortWeek: "2026-W52" },
      record: false,
    });
  });

  it("records nothing for a date before the last one recorded", () => {
    const day5 = advanceDay(advanceDay(null, FIRST).state, addDays(FIRST, 5));
    const back = advanceDay(day5.state, addDays(FIRST, 3));
    expect(back.record).toBe(false);
    expect(back.state).toEqual(day5.state);
    expect(back.stamp.dayN).toBe(3);
  });

  it("stops telling long-time players apart after day 60", () => {
    const state = { firstOpenDate: FIRST, lastRecordedDay: 0 };
    expect(stampFor(state, addDays(FIRST, 60))).toEqual({ dayN: 60, cohortWeek: "2026-W52" });
    expect(stampFor(state, addDays(FIRST, 61))).toEqual({ dayN: 61, cohortWeek: "older" });
    expect(stampFor(state, addDays(FIRST, 900))).toEqual({ dayN: 61, cohortWeek: "older" });
  });

  it("still records once a day past the cap", () => {
    const day61 = advanceDay(advanceDay(null, FIRST).state, addDays(FIRST, 61));
    const day62 = advanceDay(day61.state, addDays(FIRST, 62));
    expect([day61.record, day62.record]).toEqual([true, true]);
    expect(advanceDay(day62.state, addDays(FIRST, 62)).record).toBe(false);
  });

  it.each([
    ["2026-12-25", "2026-W52"],
    ["2026-12-28", "2026-W53"],
    ["2027-01-03", "2026-W53"],
    ["2027-01-04", "2027-W01"],
    ["2024-12-30", "2025-W01"],
    ["2026-01-01", "2026-W01"],
  ])("puts %s in week %s", (date, week) => {
    expect(firstOpenWeek(date)).toBe(week);
  });
});
