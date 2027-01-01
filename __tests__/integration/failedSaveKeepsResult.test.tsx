/* eslint-disable import/first */
/**
 * Playtest findings F8 and F9 (2027-01-01). A failed write of the profile or
 * the Daily record must not lose the run's result: the saved run is cleared
 * only once the write reports success, and otherwise it is settled at the next
 * launch, counted once. One failed read of the Daily record must not keep the
 * Daily on "loading" until the app restarts.
 */
import { act, fireEvent, render } from "@testing-library/react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: () => {},
}));

import GameScreen from "../../app/game";
import ResultsScreen from "../../app/results";
import { AnalyticsServiceProvider } from "../../src/services/analytics";
import { STORAGE_KEYS, StorageServiceProvider } from "../../src/services/storage";
import { DailyProvider, useDaily, type DailyContextValue } from "../../src/state/DailyProvider";
import { endedRunWithFuses } from "../fixtures/continueBoards";
import { makeHarness, mountDaily, placeSome, savedDaily } from "../fixtures/daily/dailyHarness";
import { failWrites, mountApp } from "../fixtures/screenHarness";

beforeEach(() => mockReplace.mockClear());

describe("F8: a failed save must not lose the result", () => {
  it("see results keeps the run when the profile write fails, and it counts at the next launch", async () => {
    const app = await mountApp({ profile: { bestScore: 10, totalRuns: 3 } });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate({ ...endedRunWithFuses(), score: 8888 });
    });
    await app.show(<GameScreen />);
    const restore = failWrites(app.storage, STORAGE_KEYS.profile);
    await fireEvent.press(await app.view.findByTestId("run-end-results", {}, { timeout: 3000 }));
    await act(async () => {});
    expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(true);
    restore();
    await app.view.unmount();

    const again = await mountApp({ storage: app.storage });
    await act(async () => {});
    expect(again.savedProfile().bestScore).toBe(8888);
    expect(again.savedProfile().totalRuns).toBe(4);
    expect(again.storage.store.has(STORAGE_KEYS.activeRun)).toBe(false);
    await again.view.unmount();
  });

  it("the results screen keeps the run when the profile write fails", async () => {
    const app = await mountApp({ profile: { bestScore: 10 } });
    await act(async () => {
      app.p().session.startNewRun();
    });
    // Without a continue left, the run is counted as soon as it ends: the write
    // fails from that moment.
    const restore = failWrites(app.storage, STORAGE_KEYS.profile);
    await act(async () => {
      app.p().session.controller.hydrate({ ...endedRunWithFuses(), score: 7777, reviveUsed: true });
    });
    await app.show(<ResultsScreen />);
    await act(async () => {});
    expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(true);
    restore();
    await app.view.unmount();
  });

  it("see results still clears the run once the profile is saved", async () => {
    const app = await mountApp({ profile: { bestScore: 10 } });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate({ ...endedRunWithFuses(), score: 8888 });
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-results", {}, { timeout: 3000 }));
    await act(async () => {});
    expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(false);
    expect(app.savedProfile().bestScore).toBe(8888);
    await app.view.unmount();
  });

  it("a Daily try whose record write fails stays in its slot and is recorded once at the next launch", async () => {
    const h = makeHarness();
    const first = await mountDaily(h);
    await act(async () => {
      await first.result.current.session.openDaily();
    });
    const restore = failWrites(h.storage, STORAGE_KEYS.daily);
    for (
      let i = 0;
      i < 80 && first.result.current.session.controller.state.status === "playing";
      i++
    ) {
      await placeSome(first, 1);
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(h.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(true);
    restore();
    await first.unmount();

    const again = await mountDaily(h);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const record = savedDaily(h.storage);
    expect(Object.values(record.results)).toHaveLength(1);
    expect(Object.values(record.results)[0].finished).toBe(true);
    expect(record.streak.count).toBe(1);
    expect(h.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(false);
    await again.unmount();
  });
});

describe("F9: one failed read of the Daily record", () => {
  it("is read again at the next refresh", async () => {
    const h = makeHarness();
    const realGet = h.storage.getItem.bind(h.storage);
    let reads = 0;
    h.storage.getItem = async (key: string) => {
      if (key === STORAGE_KEYS.daily && reads++ === 0) throw new Error("read failed");
      return realGet(key);
    };
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    const daily: { current: DailyContextValue | null } = { current: null };
    function Probe() {
      daily.current = useDaily();
      return null;
    }
    try {
      const view = await render(
        <StorageServiceProvider service={h.storage}>
          <AnalyticsServiceProvider service={h.analytics}>
            <DailyProvider clock={h.clock} reminders={h.reminders}>
              <Probe />
            </DailyProvider>
          </AnalyticsServiceProvider>
        </StorageServiceProvider>,
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      await act(async () => {
        await daily.current?.refresh().catch(() => {});
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(reads).toBeGreaterThanOrEqual(2);
      expect(daily.current?.status).not.toBe("loading");
      expect(unhandled).toEqual([]);
      await view.unmount();
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("F8 review: a write still on its way is not taken as saved", () => {
  it("a refresh that finds the ended try while its record write is pending keeps the slot when that write fails", async () => {
    const h = makeHarness();
    const first = await mountDaily(h);
    await act(async () => {
      await first.result.current.session.openDaily();
    });
    const realSet = h.storage.setItem.bind(h.storage);
    const pendingWrites: (() => void)[] = [];
    h.storage.setItem = (key: string, value: string) =>
      key === STORAGE_KEYS.daily
        ? new Promise<void>((_resolve, reject) => {
            pendingWrites.push(() => reject(new Error("disk full")));
          })
        : realSet(key, value);
    for (
      let i = 0;
      i < 80 && first.result.current.session.controller.state.status === "playing";
      i++
    ) {
      await placeSome(first, 1);
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // A refresh runs while the record write is still on its way.
    let refreshed: Promise<void> = Promise.resolve();
    await act(async () => {
      refreshed = first.result.current.daily.refresh();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await act(async () => {
      pendingWrites.splice(0).forEach((fail) => fail());
      await new Promise((resolve) => setTimeout(resolve, 20));
      pendingWrites.splice(0).forEach((fail) => fail());
      await refreshed.catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(h.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(true);
    h.storage.setItem = realSet;
    await first.unmount();
  });
});
