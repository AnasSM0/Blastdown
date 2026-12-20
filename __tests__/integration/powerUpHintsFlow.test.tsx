import { useState } from "react";
import { fireEvent, render } from "@testing-library/react-native";

import { GameScreenContent } from "../../app/game";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import {
  markHintSeen,
  NO_HINTS_SEEN,
  type PowerUpHintId,
  type SeenHints,
} from "../../src/ui/powerUpHints";

const NOW = 1_752_800_000_000;

/** A live run with one fuse at `left` moves and three plain singles in hand. */
function runWithFuse(left: number): GameState {
  const grid: GridCell[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
  grid[0][0] = { kind: "timed", pieceInstanceId: "piece-1", colorId: "purple" };
  return {
    ...createInitialGameState("hint-flow", NOW),
    turn: 1,
    piecesPlaced: 1,
    grid,
    activeTimers: {
      "piece-1": {
        id: "piece-1",
        shapeId: "single",
        remainingTurns: left,
        placedOnTurn: 1,
        colorId: "purple",
        core: { row: 0, column: 0 },
      },
    },
    hand: [
      { handId: "h1", shapeId: "single", colorId: "amber", live: false },
      { handId: "h2", shapeId: "single", colorId: "green", live: false },
      { handId: "h3", shapeId: "single", colorId: "cyan", live: false },
    ],
  };
}

function renderRun(state: GameState, seen: SeenHints, onSeen = jest.fn()) {
  return render(
    <GameScreenContent
      controllerOptions={{ seed: "hint-flow", now: () => NOW, initialState: state }}
      boardSize={328}
      hints={{ seen, onSeen }}
    />,
  );
}

describe("first-use hints on the game screen", () => {
  it("shows one line naming Freeze and Defuse when a fuse is low, and records it", async () => {
    const onSeen = jest.fn();
    const result = await renderRun(runWithFuse(2), NO_HINTS_SEEN, onSeen);
    const hint = result.getByTestId("power-up-hint-text");
    expect(hint).toHaveTextContent(/FREEZE/);
    expect(hint).toHaveTextContent(/DEFUSE/);
    expect(hint.props.numberOfLines).toBe(1);
    expect(onSeen).toHaveBeenCalledWith("fuse");
  });

  it("never takes a touch", async () => {
    const result = await renderRun(runWithFuse(2), NO_HINTS_SEEN);
    expect(result.getByTestId("power-up-hint").props.pointerEvents).toBe("none");
  });

  it("is gone after the next move and does not come back that run", async () => {
    const result = await renderRun(runWithFuse(3), NO_HINTS_SEEN);
    expect(result.queryByTestId("power-up-hint-text")).toBeNull();
    // This move takes the fuse to 2: the hint appears.
    await fireEvent.press(result.getByTestId("tray-piece-h1"));
    await fireEvent.press(result.getByTestId("cell-5-5"));
    expect(result.getByTestId("power-up-hint-text")).toHaveTextContent(/FREEZE/);
    // The next move takes it to 1. The hint has been shown: it goes.
    await fireEvent.press(result.getByTestId("tray-piece-h2"));
    await fireEvent.press(result.getByTestId("cell-6-6"));
    expect(result.queryByTestId("power-up-hint-text")).toBeNull();
  });

  it("stays away once seen, as after a reload", async () => {
    const result = await renderRun(runWithFuse(2), { freeze: true, defuse: true, undo: false });
    expect(result.queryByTestId("power-up-hint-text")).toBeNull();
  });

  it("keeps the same room whether or not a hint shows, so nothing moves", async () => {
    const shown = await renderRun(runWithFuse(2), NO_HINTS_SEEN);
    const height = shown.getByTestId("power-up-hint").props.style;
    const hidden = await renderRun(runWithFuse(4), NO_HINTS_SEEN);
    expect(hidden.getByTestId("power-up-hint").props.style).toEqual(height);
  });

  it("brings the Undo hint on the next move once the fuse hint is saved, as on a phone", async () => {
    // The flags come back from the profile after each save, like the real route.
    function Saving() {
      const [seen, setSeen] = useState<SeenHints>(NO_HINTS_SEEN);
      const onSeen = (hint: PowerUpHintId) => setSeen((current) => markHintSeen(current, hint));
      return (
        <GameScreenContent
          controllerOptions={{
            seed: "hint-flow",
            now: () => NOW,
            initialState: { ...runWithFuse(3), piecesPlaced: 6 },
          }}
          boardSize={328}
          hints={{ seen, onSeen }}
        />
      );
    }
    const result = await render(<Saving />);
    await fireEvent.press(result.getByTestId("tray-piece-h1"));
    await fireEvent.press(result.getByTestId("cell-5-5"));
    expect(result.getByTestId("power-up-hint-text")).toHaveTextContent(/FREEZE/);
    await fireEvent.press(result.getByTestId("tray-piece-h2"));
    await fireEvent.press(result.getByTestId("cell-6-6"));
    expect(result.getByTestId("power-up-hint-text")).toHaveTextContent(/UNDO/);
  });
});
