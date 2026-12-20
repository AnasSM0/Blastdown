import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import { GameScreenContent } from "../../app/game";
import { createInitialGameState } from "../../src/domain/game";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { createNoOpAudioService, type AudioService } from "../../src/services/audio";

const NOW = 1_752_800_000_000;

function emptyGrid(): GridCell[][] {
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
}

/** A live run with one active timed piece `t1` (cells at row 0, cols 0–1) and
 *  a spare hand — so both Freeze and Defuse are available. */
function runWithTimer(): GameState {
  const grid = emptyGrid();
  grid[0][0] = { kind: "timed", pieceInstanceId: "t1", colorId: "cyan" };
  grid[0][1] = { kind: "timed", pieceInstanceId: "t1", colorId: "cyan" };
  return {
    ...createInitialGameState("reward-seed", NOW),
    status: "playing",
    grid,
    activeTimers: {
      t1: {
        id: "t1",
        shapeId: "domino",
        remainingTurns: 2,
        placedOnTurn: 1,
        colorId: "cyan",
        core: { row: 0, column: 0 },
      },
    },
    hand: [{ handId: "h-spare", shapeId: "single", colorId: "amber", live: true }],
  };
}

function renderRun(adService: AdService, audioService?: AudioService) {
  return render(
    <GameScreenContent
      controllerOptions={{ seed: "reward-seed", now: () => NOW, initialState: runWithTimer() }}
      boardSize={328}
      adService={adService}
      audioService={audioService}
    />,
  );
}

describe("freeze reward flow", () => {
  it("activates freeze on an earned reward and shows remaining placements", async () => {
    const service = createMockAdService({ rewarded: { rewarded_freeze: "earned" } });
    const audio = createNoOpAudioService();
    const result = await renderRun(service, audio);
    await waitFor(() => expect(audio.musicCalls).toContain("start"));

    await fireEvent.press(result.getByTestId("freeze-button"));

    expect(result.getByTestId("freeze-moves-label").props.children).toEqual([1, " ", "MOVE"]);
    expect(service.shown).toEqual(["rewarded_freeze"]);
    // Cannot stack: the freeze button is now disabled while active.
    expect(result.getByTestId("freeze-button").props.accessibilityState?.disabled).toBe(true);
    expect(audio.cues.some(({ cue }) => cue === "freezeApplied")).toBe(true);
    expect(audio.lifecycleCalls).toEqual(expect.arrayContaining(["suspend", "resume"]));
  });

  it("is over after one move, and can then be used again with one fewer left", async () => {
    const service = createMockAdService({ rewarded: { rewarded_freeze: "earned" } });
    const result = await renderRun(service);
    expect(result.getByTestId("freeze-button-caption").props.children).toBe("3 LEFT");

    await fireEvent.press(result.getByTestId("freeze-button"));
    expect(result.getByText("FROZEN")).toBeTruthy();
    await fireEvent.press(result.getByTestId("tray-piece-h-spare"));
    await fireEvent.press(result.getByTestId("cell-7-7"));

    await waitFor(() => expect(result.queryByText("FROZEN")).toBeNull(), { timeout: 2500 });
    await waitFor(
      () => expect(result.getByTestId("freeze-button-caption").props.children).toBe("2 LEFT"),
      { timeout: 2500 },
    );
    expect(result.getByTestId("freeze-button").props.accessibilityState?.disabled).toBe(false);
  });

  it("says NO FUSE, not LOCKED, when there is nothing to freeze or defuse", async () => {
    const result = await render(
      <GameScreenContent
        controllerOptions={{
          seed: "reward-seed",
          now: () => NOW,
          initialState: { ...runWithTimer(), grid: emptyGrid(), activeTimers: {} },
        }}
        boardSize={328}
        adService={createMockAdService()}
      />,
    );
    expect(result.getByTestId("freeze-button-caption").props.children).toBe("NO FUSE");
    expect(result.getByTestId("defuse-button-caption").props.children).toBe("NO FUSE");
  });

  it.each(["closed", "error"] as const)(
    "leaves state unchanged when the reward is %s",
    async (outcome) => {
      const service = createMockAdService({ rewarded: { rewarded_freeze: outcome } });
      const result = await renderRun(service);

      await fireEvent.press(result.getByTestId("freeze-button"));

      // No active freeze: the moves label never appears.
      expect(result.queryByTestId("freeze-moves-label")).toBeNull();
      expect(service.shown).toEqual(["rewarded_freeze"]);
    },
  );
});

describe("defuse reward flow", () => {
  it("confirms, targets the domain-selected piece, and defuses on earn", async () => {
    const service = createMockAdService({ rewarded: { rewarded_defuse: "earned" } });
    const audio = createNoOpAudioService();
    const result = await renderRun(service, audio);
    await waitFor(() => expect(audio.musicCalls).toContain("start"));

    await fireEvent.press(result.getByTestId("defuse-button"));
    // Confirm card up and the target piece's cells are highlighted.
    expect(result.getByTestId("defuse-confirm")).toBeTruthy();
    expect(result.getByTestId("highlight-0-0")).toBeTruthy();
    expect(result.getByTestId("highlight-0-1")).toBeTruthy();

    await fireEvent.press(result.getByTestId("defuse-confirm-button"));
    // Card dismissed, reward spent, and the timer badge is gone (piece defused).
    expect(result.queryByTestId("defuse-confirm")).toBeNull();
    expect(result.queryByTestId("highlight-0-0")).toBeNull();
    expect(service.shown).toEqual(["rewarded_defuse"]);
    expect(audio.cues.some(({ cue }) => cue === "defusePowerUpApplied")).toBe(true);
    expect(audio.lifecycleCalls).toEqual(expect.arrayContaining(["suspend", "resume"]));
  });

  it("cancel closes the card and shows no ad, no mutation", async () => {
    const service = createMockAdService();
    const result = await renderRun(service);

    await fireEvent.press(result.getByTestId("defuse-button"));
    await fireEvent.press(result.getByTestId("defuse-cancel-button"));

    expect(result.queryByTestId("defuse-confirm")).toBeNull();
    expect(service.shown).toEqual([]);
  });

  it("does not mutate when the confirm reward fails", async () => {
    const service = createMockAdService({ rewarded: { rewarded_defuse: "error" } });
    const result = await renderRun(service);

    await fireEvent.press(result.getByTestId("defuse-button"));
    await fireEvent.press(result.getByTestId("defuse-confirm-button"));

    expect(result.queryByTestId("defuse-confirm")).toBeNull();
    // The piece survived: pressing defuse again re-targets the same cells.
    await fireEvent.press(result.getByTestId("defuse-button"));
    expect(result.getByTestId("highlight-0-0")).toBeTruthy();
  });
});

/** The dock's transient outcome flash (pending/success/failure/cancelled) is
 *  presentation-only reward-state mapping in game.tsx: the earn-only mutation is
 *  unchanged (asserted above). These cover the outcome→caption mapping and the
 *  auto-clear. Real timers throughout (faking timers deadlocks RNTL's async
 *  `act`, which flushes via a faked `setImmediate`); the flash is short and the
 *  clear is awaited with `waitFor`. */
describe("dock transient reward feedback", () => {
  it.each([
    ["closed", "CANCELLED"],
    ["error", "AD FAILED"],
  ] as const)("flashes the freeze caption on a %s reward, then clears it", async (outcome, cue) => {
    const service = createMockAdService({ rewarded: { rewarded_freeze: outcome } });
    const result = await renderRun(service);

    await fireEvent.press(result.getByTestId("freeze-button"));
    // The outcome is surfaced on the button (freeze is not active on a non-earn).
    expect(result.getByTestId("freeze-button-caption").props.children).toBe(cue);

    // The flash auto-clears back to the resting caption (flash is 1400ms; give
    // waitFor headroom past that and its 1000ms default).
    await waitFor(
      () => expect(result.getByTestId("freeze-button-caption").props.children).toBe("3 LEFT"),
      { timeout: 2500 },
    );
  });

  it("keeps active freeze intact after the earned-reward flash timer fires", async () => {
    const service = createMockAdService({ rewarded: { rewarded_freeze: "earned" } });
    const result = await renderRun(service);

    await fireEvent.press(result.getByTestId("freeze-button"));
    // Active wins immediately: the moves label shows, not a success caption.
    expect(result.getByTestId("freeze-moves-label").props.children).toEqual([1, " ", "MOVE"]);
    expect(result.queryByTestId("freeze-button-caption")).toBeNull();

    // Actually elapse past the 1400ms flash window (inside act, so the success
    // timer's state update flushes) — the active freeze must survive it; the
    // transient phase never displaces the active state.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1600));
    });
    expect(result.getByTestId("freeze-moves-label").props.children).toEqual([1, " ", "MOVE"]);
    expect(result.queryByTestId("freeze-button-caption")).toBeNull();
  });

  it("flashes the defuse caption on a failed confirm reward, then clears it", async () => {
    const service = createMockAdService({ rewarded: { rewarded_defuse: "error" } });
    const result = await renderRun(service);

    await fireEvent.press(result.getByTestId("defuse-button"));
    await fireEvent.press(result.getByTestId("defuse-confirm-button"));
    expect(result.getByTestId("defuse-button-caption").props.children).toBe("AD FAILED");

    await waitFor(
      () => expect(result.getByTestId("defuse-button-caption").props.children).toBe("2 LEFT"),
      { timeout: 2500 },
    );
  });

  it("shows no transient when the defuse confirm card is cancelled (no ad)", async () => {
    const service = createMockAdService();
    const result = await renderRun(service);

    await fireEvent.press(result.getByTestId("defuse-button"));
    await fireEvent.press(result.getByTestId("defuse-cancel-button"));

    // Cancelling the card never ran the ad, so no outcome flash appears.
    expect(result.getByTestId("defuse-button-caption").props.children).toBe("2 LEFT");
    expect(service.shown).toEqual([]);
  });
});
