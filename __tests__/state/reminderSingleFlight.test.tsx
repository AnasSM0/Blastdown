/**
 * Device playtest finding 15 (planner item D10, 2027-01-01): a double tap on
 * "YES" to the Daily reminder seemed to ask Android's permission question
 * twice. The answer is single-flight: while one is being made, another tap
 * asks nothing.
 */
import { act } from "@testing-library/react-native";

import { fakeReminders, makeHarness, mountDaily } from "../fixtures/daily/dailyHarness";

describe("D10: the reminder answer is single-flight", () => {
  it("two quick YES taps ask Android's permission question once", async () => {
    const reminders = fakeReminders(true);
    const answers: ((granted: boolean) => void)[] = [];
    reminders.requestPermission = () => {
      reminders.asked += 1;
      return new Promise<boolean>((resolve) => {
        answers.push(resolve);
      });
    };
    const h = makeHarness({ reminders });
    const mounted = await mountDaily(h);

    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    await act(async () => {
      first = mounted.result.current.daily.setReminder("on");
      second = mounted.result.current.daily.setReminder("on");
    });
    await act(async () => {
      answers.forEach((answer) => answer(true));
      await Promise.all([first, second]);
    });

    expect(reminders.asked).toBe(1);
    expect(mounted.result.current.daily.reminder).toBe("on");
    expect(h.analytics.count("reminder_answer")).toBe(1);
    await mounted.unmount();
  });

  it("a later answer after the first has finished is still made", async () => {
    const h = makeHarness();
    const mounted = await mountDaily(h);
    await act(async () => {
      await mounted.result.current.daily.setReminder("on");
    });
    await act(async () => {
      await mounted.result.current.daily.setReminder("off");
    });
    expect(mounted.result.current.daily.reminder).toBe("off");
  });
});
