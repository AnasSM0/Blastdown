import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import {
  createMemoryStorageService,
  loadActiveRun,
  STORAGE_KEYS,
  StorageServiceProvider,
  writeActiveRun,
  type StorageService,
} from "../../src/services/storage";
import { defaultProfile, parseProfile } from "../../src/services/storage/schemas";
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

/** A run whose next placement, at row 0 column 0, leaves no legal move. */
function oneMoveFromTheEnd(): GameState {
  const grid: GridCell[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "normal", colorId: "cyan" })),
  );
  for (let row = 0; row < 8; row++) {
    grid[row][row] = { kind: "empty" };
    grid[row][(row + 1) % 8] = { kind: "empty" };
  }
  return {
    ...createInitialGameState("near-end", NOW),
    turn: 30,
    piecesPlaced: 30,
    score: 5000,
    grid,
    hand: [
      { handId: "last", shapeId: "single", colorId: "amber", live: false },
      { handId: "stuck", shapeId: "square2x2", colorId: "purple", live: false },
    ],
  };
}

function storedProfile(storage: ReturnType<typeof createMemoryStorageService>) {
  return parseProfile(storage.store.get(STORAGE_KEYS.profile) ?? null, NOW);
}

describe("the best score is never lost", () => {
  it("is saved when the run ends, before Results opens", async () => {
    const storage = createMemoryStorageService();
    await writeActiveRun(storage, oneMoveFromTheEnd(), 1, NOW);
    const { result } = await launch(storage);
    await waitFor(() => expect(result.current.session.canContinue).toBe(true));
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));

    await act(async () => {
      result.current.session.controller.place("last", { row: 0, column: 0 });
    });

    expect(result.current.session.controller.state.status).toBe("gameOver");
    await waitFor(() => expect(storedProfile(storage)).toMatchObject({ totalRuns: 1 }));
    expect(storedProfile(storage).bestScore).toBe(5001);

    // Results asking again must not count the run twice.
    await act(async () => {
      result.current.session.clearActiveRun();
      result.current.session.settleCurrentRun();
    });
    expect(result.current.profile.profile.totalRuns).toBe(1);
  });

  it("counts a finished run found at launch once, then forgets the run", async () => {
    const storage = createMemoryStorageService();
    await writeActiveRun(storage, { ...oneMoveFromTheEnd(), status: "gameOver" }, 1, NOW);
    const first = await launch(storage);
    await waitFor(() => expect(storedProfile(storage).bestScore).toBe(5000));
    expect(first.result.current.session.canContinue).toBe(false);
    await waitFor(async () => expect(await loadActiveRun(storage)).toBeNull());
    await first.unmount();

    // The app was closed after the profile was saved but before the run was removed.
    await writeActiveRun(storage, { ...oneMoveFromTheEnd(), status: "gameOver" }, 1, NOW);
    const second = await launch(storage);
    await waitFor(() => expect(second.result.current.session.hydrated).toBe(true));
    await waitFor(async () => expect(await loadActiveRun(storage)).toBeNull());
    expect(second.result.current.profile.profile).toMatchObject({ bestScore: 5000, totalRuns: 1 });
  });

  it("keeps a run settled while the profile was still loading", async () => {
    const memory = createMemoryStorageService({
      [STORAGE_KEYS.profile]: JSON.stringify({ ...defaultProfile(NOW), bestScore: 100 }),
    });
    await writeActiveRun(memory, { ...oneMoveFromTheEnd(), status: "gameOver" }, 1, NOW);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const storage: StorageService = {
      ...memory,
      getItem: async (key) => {
        if (key === STORAGE_KEYS.profile) await gate;
        return memory.getItem(key);
      },
    };
    const { result } = await launch(storage);
    await waitFor(() => expect(result.current.session.hydrated).toBe(true));
    expect(result.current.profile.loaded).toBe(false);

    await act(async () => {
      release();
      await gate;
    });
    await waitFor(() => expect(storedProfile(memory).bestScore).toBe(5000));
    expect(result.current.profile.profile).toMatchObject({ bestScore: 5000, totalRuns: 1 });
  });

  it("settles the run that a restart or new game replaces", async () => {
    const storage = createMemoryStorageService();
    await writeActiveRun(storage, oneMoveFromTheEnd(), 1, NOW);
    const { result } = await launch(storage);
    await waitFor(() => expect(result.current.session.canContinue).toBe(true));
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));

    await act(async () => result.current.session.startNewRun());
    expect(result.current.profile.profile).toMatchObject({ bestScore: 5000, totalRuns: 1 });

    // A run with nothing placed is not worth counting.
    await act(async () => result.current.session.startNewRun());
    expect(result.current.profile.profile.totalRuns).toBe(1);
  });
});
