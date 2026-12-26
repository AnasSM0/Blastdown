import { createInitialGameState, placePiece } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { getTimerBadgePlacements } from "../../src/domain/selectors";
import { tutorialSteps, type TutorialStep } from "../../src/features/tutorial/tutorialContent";
import { resolvePraiseForTurn } from "../../src/ui/praise";

/** A played step as a run, as the tutorial screen builds it. */
function asRun(step: TutorialStep): GameState {
  return {
    ...createInitialGameState("tutorial", 0),
    grid: step.grid,
    hand: step.interactiveHand ?? [],
    activeTimers: step.activeTimers ?? {},
  };
}

function playTarget(step: TutorialStep) {
  const state = asRun(step);
  const target = step.targetCells?.[0];
  if (!target) {
    throw new Error(`step ${step.id} has no target`);
  }
  return placePiece(state, state.hand[0].handId, target, 0);
}

describe("tutorial content", () => {
  it("keeps six steps, numbered 1 to 6, with their messages", () => {
    expect(tutorialSteps().map((step) => [step.id, step.message])).toEqual([
      [1, "Drag a block onto the board."],
      [2, "Complete a row or column to clear it."],
      [3, "Some blocks carry a fuse."],
      [4, "Clear the numbered block before it reaches zero."],
      [5, "Expired pieces create rubble."],
      [6, "Complete its row or column to repair the board."],
    ]);
  });

  it("is played on steps 1, 2 and 4, and shown on 3, 5 and 6", () => {
    expect(
      tutorialSteps()
        .filter((step) => step.interactiveHand !== undefined)
        .map((step) => step.id),
    ).toEqual([1, 2, 4]);
  });

  it("step 1 can be played anywhere", () => {
    expect(tutorialSteps()[0].targetCells).toBeUndefined();
  });

  it("step 2: the one target clears the row", () => {
    const step = tutorialSteps()[1];
    expect(step.targetCells).toEqual([{ row: 3, column: 7 }]);
    const turn = playTarget(step);
    expect(turn.ok).toBe(true);
    expect(turn.events).toContainEqual({ type: "linesCleared", rows: [3], columns: [] });
    expect(turn.state.grid[3].every((cell) => cell.kind === "empty")).toBe(true);
  });

  it("step 4: a fuse at 3 that the one target clears and defuses, praised as DEFUSED", () => {
    const step = tutorialSteps()[3];
    const run = asRun(step);
    const badges = getTimerBadgePlacements(run);
    expect(badges).toHaveLength(1);
    expect(badges[0].remainingTurns).toBe(3);
    expect(step.badges.map((badge) => badge.remainingTurns)).toEqual([3]);
    expect(step.targetCells).toHaveLength(1);

    const turn = playTarget(step);
    expect(turn.ok).toBe(true);
    expect(turn.events).toContainEqual(
      expect.objectContaining({ type: "linesCleared", rows: [5] }),
    );
    expect(turn.events).toContainEqual(
      expect.objectContaining({ type: "pieceDefused", remainingTurns: 3 }),
    );
    expect(turn.state.activeTimers).toEqual({});
    expect(resolvePraiseForTurn(turn.events, { sessionId: 1, turn: 1 })?.text).toBe("DEFUSED");
  });

  it("step 4's screen-reader text no longer says one move is left", () => {
    const hint = tutorialSteps()[3].accessibilityHint;
    expect(hint).not.toMatch(/one move left/);
    expect(hint).toMatch(/three moves left/);
  });

  it("step 1's screen-reader text no longer says it is the only step with an action", () => {
    expect(tutorialSteps()[0].accessibilityHint).not.toMatch(/only step/);
  });
});
