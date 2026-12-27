import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { bestBeforeRun } from "../../src/services/profile/settlement";
import {
  createMemoryStorageService,
  STORAGE_KEYS,
  StorageServiceProvider,
  type StorageService,
} from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { GameSessionProvider, useGameSession } from "../../src/state/GameSessionProvider";
import { ProfileProvider, useProfile } from "../../src/state/ProfileProvider";

const NOW = 1_797_500_000_000;

function launch(storage: StorageService) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <ProfileProvider now={() => NOW}>
          <GameSessionProvider>{children}</GameSessionProvider>
        </ProfileProvider>
      </StorageServiceProvider>
    );
  }
  return renderHook(() => ({ session: useGameSession(), profile: useProfile() }), {
    wrapper: Wrapper,
  });
}

function withBest(bestScore: number) {
  const storage = createMemoryStorageService();
  storage.store.set(
    STORAGE_KEYS.profile,
    JSON.stringify({ ...defaultProfile(NOW), totalRuns: 4, bestScore, tutorialCompleted: true }),
  );
  return storage;
}

type Launched = Awaited<ReturnType<typeof launch>>["result"];

/** Starts a run and ends it with this score, as the board filling up would,
 *  with its continue already used, so it is counted at once. */
async function endRunWith(result: Launched, score: number) {
  await waitFor(() => expect(result.current.session.hydrated).toBe(true));
  await waitFor(() => expect(result.current.profile.loaded).toBe(true));
  await act(async () => result.current.session.startNewRun());
  const { controller } = result.current.session;
  await act(async () =>
    controller.hydrate({
      ...controller.state,
      score,
      piecesPlaced: 12,
      status: "gameOver",
      reviveUsed: true,
    }),
  );
  // The run settles the moment it ends: the saved best already counts it.
  await waitFor(() => expect(result.current.profile.profile.totalRuns).toBe(5));
}

function oldBest(result: Launched): number {
  const { session, profile } = result.current;
  return bestBeforeRun(session.bestAtSettlement, profile.profile, session.controller.state);
}

describe("the best a finished run was played against", () => {
  it("is kept aside when the run settles, though the saved best has moved on", async () => {
    const { result } = await launch(withBest(3_000));
    await endRunWith(result, 3_500);
    expect(result.current.profile.profile.bestScore).toBe(3_500);
    expect(oldBest(result)).toBe(3_000);
  });

  it("is the saved best itself for a run that only equals it", async () => {
    const { result } = await launch(withBest(3_000));
    await endRunWith(result, 3_000);
    expect(oldBest(result)).toBe(3_000);
  });

  it("is the saved best while the run has not settled", async () => {
    const { result } = await launch(withBest(3_000));
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    await waitFor(() => expect(result.current.session.hydrated).toBe(true));
    await act(async () => result.current.session.startNewRun());
    expect(oldBest(result)).toBe(3_000);
  });
});
