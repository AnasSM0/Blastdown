import { useState } from "react";
import { act, fireEvent, render } from "@testing-library/react-native";

import { GameScreenContent, roomBelowBoard } from "../../app/game";
import { HINT_MIN_SHOW_MS, HINT_SEEN_AFTER_MS } from "../../src/config/hints";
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

const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

async function move(result: Awaited<ReturnType<typeof render>>, handId: string, cell: string) {
  await fireEvent.press(result.getByTestId(`tray-piece-${handId}`));
  await fireEvent.press(result.getByTestId(`cell-${cell}`));
}

const hintText = (result: Awaited<ReturnType<typeof render>>) =>
  result.queryByTestId("power-up-hint-text");

/** The flags come back from the profile after each save, like the real route. */
function Saving({
  initialState,
  initialSeen = NO_HINTS_SEEN,
}: {
  initialState: GameState;
  initialSeen?: SeenHints;
}) {
  const [seen, setSeen] = useState<SeenHints>(initialSeen);
  const onSeen = (hint: PowerUpHintId) => setSeen((current) => markHintSeen(current, hint));
  return (
    <GameScreenContent
      controllerOptions={{ seed: "hint-flow", now: () => NOW, initialState }}
      boardSize={328}
      hints={{ seen, onSeen }}
    />
  );
}

describe("first-use hints on the game screen", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("uses the agreed times", () => {
    expect(HINT_SEEN_AFTER_MS).toBe(2_000);
    expect(HINT_MIN_SHOW_MS).toBe(2_500);
  });

  it("shows one line naming Freeze and Defuse when a fuse is low", async () => {
    const result = await renderRun(runWithFuse(2), NO_HINTS_SEEN);
    const hint = result.getByTestId("power-up-hint-text");
    expect(hint).toHaveTextContent(/FREEZE/);
    expect(hint).toHaveTextContent(/DEFUSE/);
    expect(hint.props.numberOfLines).toBe(1);
  });

  it("records a hint as seen only after it has been on screen 2 s", async () => {
    const onSeen = jest.fn();
    await renderRun(runWithFuse(2), NO_HINTS_SEEN, onSeen);
    await wait(HINT_SEEN_AFTER_MS - 1);
    expect(onSeen).not.toHaveBeenCalled();
    await wait(1);
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(onSeen).toHaveBeenCalledWith("fuse");
  });

  it("never takes a touch", async () => {
    const result = await renderRun(runWithFuse(2), NO_HINTS_SEEN);
    expect(result.getByTestId("power-up-hint").props.pointerEvents).toBe("none");
  });

  it("stays through a quick next move until it has been up 2.5 s", async () => {
    const result = await renderRun(runWithFuse(3), NO_HINTS_SEEN);
    expect(hintText(result)).toBeNull();
    await move(result, "h1", "5-5"); // fuse to 2: the hint appears
    expect(hintText(result)).toHaveTextContent(/FREEZE/);
    await move(result, "h2", "6-6"); // fuse to 1, at once
    expect(hintText(result)).toHaveTextContent(/FREEZE/);
    await wait(HINT_MIN_SHOW_MS);
    expect(hintText(result)).toBeNull();
  });

  it("stays past 2.5 s until the player makes one more move", async () => {
    const result = await renderRun(runWithFuse(2), NO_HINTS_SEEN);
    await wait(HINT_MIN_SHOW_MS * 2);
    expect(hintText(result)).toHaveTextContent(/FREEZE/);
    await move(result, "h1", "5-5");
    expect(hintText(result)).toBeNull();
  });

  it("goes at once when its cause is gone, and is not recorded", async () => {
    const onSeen = jest.fn();
    const result = await renderRun(
      { ...runWithFuse(6), piecesPlaced: 6 },
      { freeze: true, defuse: true, undo: false },
      onSeen,
    );
    await move(result, "h1", "5-5");
    expect(hintText(result)).toHaveTextContent(/UNDO/);
    // Using Undo leaves nothing to undo: the hint's reason has gone.
    await fireEvent.press(result.getByTestId("undo-button"));
    expect(hintText(result)).toBeNull();
    await wait(HINT_MIN_SHOW_MS);
    expect(onSeen).not.toHaveBeenCalled();
  });

  it("holds its clock while the game is paused", async () => {
    const onSeen = jest.fn();
    const result = await renderRun(runWithFuse(2), NO_HINTS_SEEN, onSeen);
    await fireEvent.press(result.getByTestId("pause-button"));
    await wait(HINT_SEEN_AFTER_MS * 2);
    expect(onSeen).not.toHaveBeenCalled();
    await fireEvent.press(result.getByTestId("resume-button"));
    await wait(HINT_SEEN_AFTER_MS);
    expect(onSeen).toHaveBeenCalledWith("fuse");
  });

  it("stays away once seen, as after a reload", async () => {
    const result = await renderRun(runWithFuse(2), { freeze: true, defuse: true, undo: false });
    expect(hintText(result)).toBeNull();
  });

  it("keeps the same room whether or not a hint shows, so nothing moves", async () => {
    const shown = await renderRun(runWithFuse(2), NO_HINTS_SEEN);
    const height = shown.getByTestId("power-up-hint").props.style;
    const hidden = await renderRun(runWithFuse(4), NO_HINTS_SEEN);
    expect(hidden.getByTestId("power-up-hint").props.style).toEqual(height);
  });

  it("lets no other hint appear on the turn right after one ends", async () => {
    const result = await render(<Saving initialState={{ ...runWithFuse(3), piecesPlaced: 6 }} />);
    await move(result, "h1", "5-5"); // fuse to 2
    expect(hintText(result)).toHaveTextContent(/FREEZE/);
    await wait(HINT_MIN_SHOW_MS); // saved, and up long enough
    expect(hintText(result)).toHaveTextContent(/FREEZE/);
    await move(result, "h2", "6-6"); // the fuse hint ends; Undo is due but waits
    expect(hintText(result)).toBeNull();
    await move(result, "h3", "7-7");
    expect(hintText(result)).toHaveTextContent(/UNDO/);
  });
});

describe("the hint row", () => {
  it("gives the board its room back when every hint has been seen", async () => {
    const all = { freeze: true, defuse: true, undo: true };
    const result = await renderRun(runWithFuse(2), all);
    expect(result.queryByTestId("power-up-hint")).toBeNull();
    expect(roomBelowBoard(328, 360, false)).toBe(roomBelowBoard(328, 360, true) - 24);
  });

  it("is decided when the screen opens, so nothing moves in the middle of a run", async () => {
    jest.useFakeTimers();
    const result = await render(
      <Saving
        initialState={{ ...runWithFuse(6), piecesPlaced: 6 }}
        initialSeen={{ freeze: true, defuse: true, undo: false }}
      />,
    );
    await move(result, "h1", "5-5");
    expect(hintText(result)).toHaveTextContent(/UNDO/);
    await act(async () => jest.advanceTimersByTime(HINT_MIN_SHOW_MS));
    await move(result, "h2", "6-6");
    // Every hint is now saved as seen, yet the row keeps its room this run.
    expect(hintText(result)).toBeNull();
    expect(result.getByTestId("power-up-hint")).toBeTruthy();
    jest.clearAllTimers();
    jest.useRealTimers();
  });
});
