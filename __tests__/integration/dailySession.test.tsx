import { act, waitFor } from "@testing-library/react-native";

import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState } from "../../src/domain/game";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import {
  DEC_22_10H,
  envelope,
  makeHarness,
  mountDaily,
  placeSome,
  playMoves,
  savedDaily,
  savedRun,
} from "../fixtures/daily/dailyHarness";
import { playOut } from "../fixtures/daily/dailyTestPlayer";

function finishingMoves(date: string, practice = false) {
  const start = createDailyGameState(dailyPuzzleFor(date), practice, DEC_22_10H);
  return playOut(start, { prefer: "last", powerUps: false }).moves;
}

describe("a Daily try beside a normal run", () => {
  it("keeps each run in its own slot through switches and a restart", async () => {
    const harness = makeHarness();
    const first = await mountDaily(harness);
    await act(async () => {
      first.result.current.session.startNewRun();
    });
    await placeSome(first, 2);
    await act(async () => {
      await first.result.current.session.openDaily();
    });
    expect(first.result.current.session.loaded).toBe("daily");
    expect(first.result.current.session.controller.state.daily?.date).toBe("2026-12-22");
    await placeSome(first, 3);

    await act(async () => {
      await first.result.current.session.openNormal();
    });
    expect(first.result.current.session.loaded).toBe("normal");
    expect(first.result.current.session.controller.state.daily).toBeUndefined();
    expect(first.result.current.session.controller.state.piecesPlaced).toBe(2);
    expect(first.result.current.session.canContinue).toBe(true);

    await act(async () => {
      await first.result.current.session.openDaily();
    });
    expect(first.result.current.session.controller.state.piecesPlaced).toBe(3);
    expect(first.result.current.session.canContinue).toBe(true);

    await act(async () => {
      await first.result.current.session.openNormal();
    });
    await act(async () => {
      await first.result.current.session.openDaily();
    });
    await act(async () => {
      await first.result.current.session.flushActiveRun();
    });

    const normal = savedRun(harness.storage, "activeRun");
    const daily = savedRun(harness.storage, "dailyRun");
    expect(normal?.daily).toBeUndefined();
    expect(normal?.piecesPlaced).toBe(2);
    expect(daily?.daily).toEqual(expect.objectContaining({ date: "2026-12-22", practice: false }));
    expect(daily?.piecesPlaced).toBe(3);
    await first.unmount();

    const second = await mountDaily(harness);
    expect(second.result.current.session.loaded).toBe("normal");
    expect(second.result.current.session.controller.state.piecesPlaced).toBe(2);
    expect(second.result.current.daily.status).toBe("inProgress");
    await act(async () => {
      await second.result.current.session.openDaily();
    });
    expect(second.result.current.session.controller.state.piecesPlaced).toBe(3);
  });

  it("records a finished try left in the slot once, however often the app opens", async () => {
    const harness = makeHarness();
    let state = createDailyGameState(dailyPuzzleFor("2026-12-22"), false, DEC_22_10H);
    state = playOut(state, { prefer: "last", powerUps: false }).state;
    expect(state.status).toBe("gameOver");
    harness.storage.seed(STORAGE_KEYS.dailyRun, envelope(state));

    const first = await mountDaily(harness);
    await waitFor(() => expect(first.result.current.daily.status).toBe("done"));
    await first.unmount();
    const second = await mountDaily(harness);
    await waitFor(() => expect(second.result.current.daily.status).toBe("done"));

    const record = savedDaily(harness.storage);
    expect(Object.keys(record.results)).toEqual(["2026-12-22"]);
    expect(record.streak.count).toBe(1);
    expect(harness.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(false);
    expect(harness.analytics.count("daily_finish")).toBe(1);
  });

  it("finishing a scored try records it and leaves the profile alone", async () => {
    const harness = makeHarness();
    const mounted = await mountDaily(harness);
    const profileBefore = mounted.result.current.profile.profile;
    expect(mounted.result.current.daily.status).toBe("ready");

    await act(async () => {
      await mounted.result.current.session.openDaily();
    });
    expect(harness.analytics.byName("daily_start")).toEqual([
      { name: "daily_start", verified: true },
    ]);
    await playMoves(mounted, finishingMoves("2026-12-22"));
    expect(mounted.result.current.session.controller.state.status).toBe("gameOver");

    await waitFor(() => expect(mounted.result.current.daily.status).toBe("done"));
    const result = mounted.result.current.daily.todayResult;
    expect(result).toEqual(
      expect.objectContaining({
        score: mounted.result.current.session.controller.state.score,
        finished: true,
        allPlaced: true,
      }),
    );
    expect(mounted.result.current.daily.streak.current).toBe(1);
    expect(mounted.result.current.profile.profile).toEqual(profileBefore);
    expect(harness.analytics.count("run_end")).toBe(0);
    expect(harness.analytics.count("run_start")).toBe(0);
    expect(harness.analytics.count("daily_finish")).toBe(1);
    await waitFor(() => expect(harness.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(false));

    // The scored try cannot be started twice.
    await act(async () => {
      await mounted.result.current.session.openDaily();
    });
    expect(mounted.result.current.session.controller.state.status).toBe("gameOver");
    expect(harness.analytics.count("daily_start")).toBe(1);

    // Practice: the same puzzle, recorded nowhere.
    const recordBefore = harness.storage.store.get(STORAGE_KEYS.daily);
    await act(async () => {
      await mounted.result.current.session.openPractice();
    });
    expect(mounted.result.current.session.loaded).toBe("practice");
    expect(mounted.result.current.session.controller.state.daily?.practice).toBe(true);
    expect(harness.analytics.count("daily_practice_start")).toBe(1);
    await playMoves(mounted, finishingMoves("2026-12-22", true));
    expect(mounted.result.current.session.controller.state.status).toBe("gameOver");
    await act(async () => {
      await mounted.result.current.session.flushActiveRun();
    });
    expect(harness.storage.store.get(STORAGE_KEYS.daily)).toBe(recordBefore);
    expect(harness.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(false);
    expect(harness.analytics.count("daily_finish")).toBe(1);
    expect(mounted.result.current.profile.profile).toEqual(profileBefore);
  });

  it("a try still open after midnight keeps its date until 03:00", async () => {
    const harness = makeHarness();
    let open = createDailyGameState(dailyPuzzleFor("2026-12-22"), false, DEC_22_10H);
    const moves = playOut(open, { prefer: "last", powerUps: false }).moves;
    const firstMoves = moves.slice(0, 4);
    const mountedFirst = await mountDaily(harness);
    await act(async () => {
      await mountedFirst.result.current.session.openDaily();
    });
    await playMoves(mountedFirst, firstMoves);
    await act(async () => {
      await mountedFirst.result.current.session.flushActiveRun();
    });
    await mountedFirst.unmount();

    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: Date.UTC(2026, 11, 23, 1, 0),
      uptimeMs: harness.clock.reading.uptimeMs! + 15 * 3_600_000,
    };
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.today).toBe("2026-12-23");
    expect(mounted.result.current.daily.tryDate).toBe("2026-12-22");
    expect(mounted.result.current.daily.status).toBe("inProgress");
    await act(async () => {
      await mounted.result.current.session.openDaily();
    });
    open = mounted.result.current.session.controller.state;
    expect(open.daily?.date).toBe("2026-12-22");
    await playMoves(mounted, moves.slice(4));
    await waitFor(() => expect(mounted.result.current.daily.status).toBe("ready"));
    expect(Object.keys(savedDaily(harness.storage).results)).toEqual(["2026-12-22"]);
    expect(mounted.result.current.daily.tryDate).toBeNull();
  });

  it("a try still open at 03:30 is closed unfinished and the streak does not move", async () => {
    const harness = makeHarness();
    const mountedFirst = await mountDaily(harness);
    await act(async () => {
      await mountedFirst.result.current.session.openDaily();
    });
    await placeSome(mountedFirst, 3);
    await act(async () => {
      await mountedFirst.result.current.session.flushActiveRun();
    });
    const score = mountedFirst.result.current.session.controller.state.score;
    await mountedFirst.unmount();

    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: Date.UTC(2026, 11, 23, 3, 30),
      uptimeMs: harness.clock.reading.uptimeMs! + 17.5 * 3_600_000,
    };
    const mounted = await mountDaily(harness);
    await waitFor(() => expect(mounted.result.current.daily.status).toBe("ready"));
    const record = savedDaily(harness.storage);
    expect(record.results["2026-12-22"]).toEqual(
      expect.objectContaining({ score, finished: false, allPlaced: false }),
    );
    expect(record.streak.count).toBe(0);
    expect(harness.analytics.count("daily_try_expired")).toBe(1);
    expect(harness.storage.store.has(STORAGE_KEYS.dailyRun)).toBe(false);
    expect(mounted.result.current.daily.tryDate).toBeNull();
  });
});
