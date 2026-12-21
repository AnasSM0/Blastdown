import { REMINDER_DAYS_AHEAD, REMINDER_HOUR } from "../../../src/config/daily";
import { planReminders } from "../../../src/services/reminder/planReminders";

const HOUR = 3_600_000;
const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 0);

describe("planReminders", () => {
  it("asks for 19:00 on three days", () => {
    expect(REMINDER_HOUR).toBe(19);
    expect(REMINDER_DAYS_AHEAD).toBe(3);
  });

  it("at 10:00 with today not done: today, tomorrow and the day after", () => {
    expect(planReminders(at(22, 10), 0, false)).toEqual([at(22, 19), at(23, 19), at(24, 19)]);
  });

  it("at 20:00 with today not done: from tomorrow", () => {
    expect(planReminders(at(22, 20), 0, false)).toEqual([at(23, 19), at(24, 19), at(25, 19)]);
  });

  it("at 10:00 with today done: from tomorrow", () => {
    expect(planReminders(at(22, 10), 0, true)).toEqual([at(23, 19), at(24, 19), at(25, 19)]);
  });

  it("at exactly 19:00 today is already past", () => {
    expect(planReminders(at(22, 19), 0, false)[0]).toBe(at(23, 19));
  });

  it("an offset of -300 minutes moves each reminder five hours later in UTC", () => {
    const local10 = at(22, 10) + 5 * HOUR;
    expect(planReminders(local10, -300, false)).toEqual(
      [at(22, 19), at(23, 19), at(24, 19)].map((time) => time + 5 * HOUR),
    );
  });

  it("an offset that moves the local date keeps reminders on local days", () => {
    // 23:30 UTC on the 22nd is 04:30 on the 23rd at +300.
    expect(planReminders(Date.UTC(2026, 11, 22, 23, 30), 300, false)).toEqual(
      [at(23, 19), at(24, 19), at(25, 19)].map((time) => time - 5 * HOUR),
    );
  });
});
