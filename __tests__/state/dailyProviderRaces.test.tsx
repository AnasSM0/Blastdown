import { act, waitFor } from "@testing-library/react-native";

import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily } from "../../src/services/storage/schemas";
import {
  DEC_22_10H,
  HOUR,
  fakeClock,
  makeHarness,
  mountDaily,
  savedDaily,
} from "../fixtures/daily/dailyHarness";

const MINUTE = 60_000;
const finished = { score: 2700, stars: 1 as const, finished: true, allPlaced: true };

/** A 2-day streak that ended on the 20th: on the 22nd a restore offer is open. */
function seedBrokenStreak(harness: ReturnType<typeof makeHarness>) {
  harness.storage.seed(
    STORAGE_KEYS.daily,
    JSON.stringify({
      ...defaultDaily(),
      results: { "2026-12-19": finished, "2026-12-20": finished },
      streak: {
        count: 2,
        lastFinishedDate: "2026-12-20",
        longest: 2,
        bridgedThrough: null,
        held: null,
      },
      // Last used on 22 Dec, in an earlier switch-on.
      guard: { latestDate: "2026-12-22", anchor: null },
    }),
  );
}

describe("DailyProvider, final review fixes", () => {
  // Review finding 1: the refresh copied the record, waited on the clock (up to
  // 4 s for internet time) and then saved that old copy over anything saved
  // meanwhile: a restore after an advertisement, the reminder choice, a result.
  it("a refresh waiting on the clock does not write over a change saved meanwhile", async () => {
    const harness = makeHarness();
    const mounted = await mountDaily(harness);
    let release: (() => void) | null = null;
    harness.clock.read = () =>
      new Promise((resolve) => {
        release = () => resolve(harness.clock.reading);
      });
    let pending: Promise<void> = Promise.resolve();
    await act(async () => {
      pending = mounted.result.current.daily.refresh();
    });
    await waitFor(() => expect(release).not.toBeNull());
    await act(async () => {
      await mounted.result.current.daily.setReminder("on");
    });
    expect(savedDaily(harness.storage).reminder).toBe("on");
    // A minute later internet time arrives: the guard moves, so the refresh saves.
    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: DEC_22_10H + MINUTE,
      uptimeMs: HOUR + MINUTE,
      netMs: DEC_22_10H + MINUTE,
    };
    await act(async () => {
      release?.();
      await pending;
    });
    expect(savedDaily(harness.storage).guard.anchor?.timeMs).toBe(DEC_22_10H + MINUTE);
    expect(savedDaily(harness.storage).reminder).toBe("on");
    expect(mounted.result.current.daily.reminder).toBe("on");
  });

  // Review finding 3: while the date is in doubt the offer was shown, but a
  // restore then did nothing after the advertisement.
  it("shows no restore offer while the date is in doubt", async () => {
    const harness = makeHarness({
      clock: fakeClock({ wallMs: DEC_22_10H + 120 * HOUR, uptimeMs: 2 * HOUR }),
    });
    seedBrokenStreak(harness);
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.status).toBe("locked");
    expect(mounted.result.current.daily.streak.restore).toBeNull();
  });

  it("shows the same offer once the date is sure", async () => {
    const harness = makeHarness({
      clock: fakeClock({ wallMs: DEC_22_10H + MINUTE, uptimeMs: HOUR + MINUTE }),
    });
    seedBrokenStreak(harness);
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.today).toBe("2026-12-22");
    expect(mounted.result.current.daily.streak.restore).not.toBeNull();
  });

  // Review finding 4: the card waited on the notification library, and a call
  // into it that never settles left Home on "loading".
  it("the card does not wait on reminders that never finish booking", async () => {
    const harness = makeHarness();
    harness.reminders.replaceAll = () => new Promise(() => {});
    harness.storage.seed(STORAGE_KEYS.daily, JSON.stringify({ ...defaultDaily(), reminder: "on" }));
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.status).toBe("ready");
  });
});
