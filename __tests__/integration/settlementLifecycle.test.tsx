import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { canRevive } from "../../src/domain/selectors";
import { AnalyticsServiceProvider } from "../../src/services/analytics/AnalyticsServiceProvider";
import { createMemoryAnalyticsService } from "../../src/services/analytics/MemoryAnalyticsService";
import { bestBeforeRun } from "../../src/services/profile/settlement";
import { STORAGE_KEYS, writeActiveRun } from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { createMemoryStorageService } from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import type { MemoryStorageService } from "../../src/services/storage/StorageService";
import { GameSessionProvider, useGameSession } from "../../src/state/GameSessionProvider";
import { ProfileProvider, useProfile } from "../../src/state/ProfileProvider";
import { oneMoveFromTheEnd } from "../fixtures/continueBoards";

const NOW = 1_752_800_000_000;

function wrapper(storage: MemoryStorageService) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <ProfileProvider now={() => NOW}>
          <GameSessionProvider>{children}</GameSessionProvider>
        </ProfileProvider>
      </StorageServiceProvider>
    );
  };
}

function useHarness() {
  return { session: useGameSession(), profile: useProfile() };
}

describe("run settlement idempotency", () => {
  it("settles a run exactly once even when settleCurrentRun is called repeatedly", async () => {
    const storage = createMemoryStorageService();
    const { result } = await renderHook(() => useHarness(), { wrapper: wrapper(storage) });
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    await waitFor(() => expect(result.current.session.hydrated).toBe(true));

    // Simulate Results mounting, then remount / Back re-triggering settlement.
    await act(async () => {
      result.current.session.settleCurrentRun();
      result.current.session.settleCurrentRun();
      result.current.session.settleCurrentRun();
    });

    await waitFor(() => expect(result.current.profile.profile.totalRuns).toBe(1));
    expect(result.current.profile.profile.totalRuns).toBe(1);
  });

  it("settles a new run separately after Play Again", async () => {
    const storage = createMemoryStorageService();
    const { result } = await renderHook(() => useHarness(), { wrapper: wrapper(storage) });
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));

    await act(async () => {
      result.current.session.settleCurrentRun();
    });
    await waitFor(() => expect(result.current.profile.profile.totalRuns).toBe(1));

    // A fresh run has a new id (seed + startedAt) and settles on its own.
    await act(async () => {
      result.current.session.startNewRun();
    });
    await act(async () => {
      result.current.session.settleCurrentRun();
    });
    await waitFor(() => expect(result.current.profile.profile.totalRuns).toBe(2));
  });
});

describe("a run that may still continue (stage 4a)", () => {
  function launchWith(storage: MemoryStorageService, analytics = createMemoryAnalyticsService()) {
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <AnalyticsServiceProvider service={analytics}>
          <StorageServiceProvider service={storage}>
            <ProfileProvider now={() => NOW}>
              <GameSessionProvider>{children}</GameSessionProvider>
            </ProfileProvider>
          </StorageServiceProvider>
        </AnalyticsServiceProvider>
      );
    }
    return renderHook(() => useHarness(), { wrapper: Wrapper });
  }

  async function endedWithContinueOffered(best = 1000) {
    const storage = createMemoryStorageService({
      [STORAGE_KEYS.profile]: JSON.stringify({ ...defaultProfile(NOW), bestScore: best }),
    });
    await writeActiveRun(storage, oneMoveFromTheEnd(NOW), 1, NOW);
    const analytics = createMemoryAnalyticsService();
    const view = await launchWith(storage, analytics);
    await waitFor(() => expect(view.result.current.session.canContinue).toBe(true));
    await waitFor(() => expect(view.result.current.profile.loaded).toBe(true));
    await act(async () => {
      view.result.current.session.controller.place("last", { row: 0, column: 0 });
    });
    expect(view.result.current.session.controller.state.status).toBe("gameOver");
    expect(canRevive(view.result.current.session.controller.state)).toBe(true);
    return { ...view, storage, analytics };
  }

  it("a run that could still continue is not counted while its panel is open", async () => {
    const { result, analytics } = await endedWithContinueOffered();
    await act(async () => undefined);

    expect(result.current.profile.profile.totalRuns).toBe(0);
    expect(result.current.profile.profile.bestScore).toBe(1000);
    expect(analytics.count("run_end")).toBe(0);
  });

  it("PLAY AGAIN counts it once", async () => {
    const { result, analytics } = await endedWithContinueOffered();

    await act(async () => result.current.session.startNewRun());

    await waitFor(() => expect(result.current.profile.profile.totalRuns).toBe(1));
    expect(result.current.profile.profile).toMatchObject({ bestScore: 5001, finishedRuns: 1 });
    expect(analytics.count("run_end")).toBe(1);
  });

  it("see results counts it once", async () => {
    const { result, analytics } = await endedWithContinueOffered();

    // What the results screen does when it opens, then a remount asking again.
    await act(async () => {
      result.current.session.settleCurrentRun();
      result.current.session.settleCurrentRun();
    });

    await waitFor(() => expect(result.current.profile.profile.totalRuns).toBe(1));
    expect(result.current.profile.profile.bestScore).toBe(5001);
    expect(analytics.count("run_end")).toBe(1);
  });

  it("a continued run sends one run_end with its final score", async () => {
    const { result, analytics } = await endedWithContinueOffered();

    await act(async () => {
      expect(result.current.session.controller.revive()).toBe(true);
    });
    expect(result.current.session.controller.state.status).toBe("playing");
    await act(async () => undefined);
    expect(analytics.count("run_end")).toBe(0);

    // The same run ends again, with its continue used: counted at once.
    const continued = result.current.session.controller.state;
    await act(async () => {
      result.current.session.controller.hydrate({ ...continued, status: "gameOver", score: 6200 });
    });

    await waitFor(() => expect(analytics.count("run_end")).toBe(1));
    expect(analytics.byName("run_end")[0].score).toBe(6200);
    expect(result.current.profile.profile).toMatchObject({ totalRuns: 1, finishedRuns: 1 });
    await act(async () => result.current.session.startNewRun());
    expect(analytics.count("run_end")).toBe(1);
    expect(result.current.profile.profile.totalRuns).toBe(1);
  });

  it("a continued run that beats the best shows new best against the best from before the run", async () => {
    const { result } = await endedWithContinueOffered(5500);

    await act(async () => {
      result.current.session.controller.revive();
    });
    const continued = result.current.session.controller.state;
    await act(async () => {
      result.current.session.controller.hydrate({ ...continued, status: "gameOver", score: 6200 });
    });

    await waitFor(() => expect(result.current.profile.profile.bestScore).toBe(6200));
    const state = result.current.session.controller.state;
    expect(
      bestBeforeRun(result.current.session.bestAtSettlement, result.current.profile.profile, state),
    ).toBe(5500);
  });
});
