import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { createInitialGameState } from "../../src/domain/game";
import {
  createMemoryStorageService,
  STORAGE_KEYS,
  StorageServiceProvider,
  writeActiveRun,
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

function withProfile(totalRuns: number) {
  const storage = createMemoryStorageService();
  storage.store.set(
    STORAGE_KEYS.profile,
    JSON.stringify({ ...defaultProfile(NOW), totalRuns, tutorialCompleted: true }),
  );
  return storage;
}

/** Storage whose profile read waits until `release` is called. */
function slowProfile(totalRuns: number) {
  const inner = withProfile(totalRuns);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const storage: StorageService = {
    ...inner,
    async getItem(key) {
      if (key === STORAGE_KEYS.profile) {
        await gate;
      }
      return inner.getItem(key);
    },
  };
  return { storage, release };
}

async function ready(result: Awaited<ReturnType<typeof launch>>["result"]) {
  await waitFor(() => expect(result.current.session.hydrated).toBe(true));
  await waitFor(() => expect(result.current.profile.loaded).toBe(true));
}

/** Place the hand's first piece at the first cell where it fits. */
function placeOne(result: Awaited<ReturnType<typeof launch>>["result"]) {
  const { controller } = result.current.session;
  const piece = controller.state.hand[0];
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      if (controller.place(piece.handId, { row, column })) {
        return;
      }
    }
  }
  throw new Error("the piece fits nowhere");
}

describe("a player's very first run", () => {
  it("is marked, and its first hand carries no fuse", async () => {
    const { result } = await launch(withProfile(0));
    await ready(result);
    await act(async () => result.current.session.startNewRun());
    const { state } = result.current.session.controller;
    expect(state.firstRun).toBe(true);
    expect(state.hand.some((piece) => piece.live)).toBe(false);
  });

  it("is not marked once a run has been played", async () => {
    const { result } = await launch(withProfile(3));
    await ready(result);
    await act(async () => result.current.session.startNewRun());
    expect(result.current.session.controller.state.firstRun).toBeUndefined();
  });

  it("is marked even when PLAY comes before the profile has loaded", async () => {
    const { storage, release } = slowProfile(0);
    const { result } = await launch(storage);
    await waitFor(() => expect(result.current.session.hydrated).toBe(true));
    expect(result.current.profile.loaded).toBe(false);
    await act(async () => result.current.session.startNewRun());
    await act(async () => release());
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    await waitFor(() => expect(result.current.session.controller.state.firstRun).toBe(true));
    const { state } = result.current.session.controller;
    expect(state.piecesPlaced).toBe(0);
    expect(state.hand.some((piece) => piece.live)).toBe(false);
  });

  it("is not made again once a piece is placed in it", async () => {
    const { storage, release } = slowProfile(0);
    const { result } = await launch(storage);
    await waitFor(() => expect(result.current.session.hydrated).toBe(true));
    await act(async () => result.current.session.startNewRun());
    await act(async () => placeOne(result));
    const played = result.current.session.controller.state;
    await act(async () => release());
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    expect(result.current.session.controller.state).toBe(played);
  });

  it("gives no second marked run when the first is replaced before it ends", async () => {
    const { result } = await launch(withProfile(0));
    await ready(result);
    await act(async () => result.current.session.startNewRun());
    expect(result.current.session.controller.state.firstRun).toBe(true);
    await act(async () => placeOne(result));
    await act(async () => result.current.session.startNewRun());
    expect(result.current.session.controller.state.piecesPlaced).toBe(0);
    expect(result.current.session.controller.state.firstRun).toBeUndefined();
  });

  it("never replaces a saved run that is opened at launch", async () => {
    const storage = withProfile(0);
    const saved = createInitialGameState("saved-run", NOW);
    await writeActiveRun(storage, saved, 1, NOW);
    const { result } = await launch(storage);
    await ready(result);
    await waitFor(() => expect(result.current.session.canContinue).toBe(true));
    expect(result.current.session.controller.state.seed).toBe("saved-run");
    expect(result.current.session.controller.state.firstRun).toBeUndefined();
  });
});
