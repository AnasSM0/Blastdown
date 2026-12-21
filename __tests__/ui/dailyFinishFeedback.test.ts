import type { GameEvent } from "../../src/domain/events";
import { resolveTurnFeedback } from "../../src/services/feedback/turnFeedback";
import { resolvePraiseForTurn } from "../../src/ui/praise";

const placed: GameEvent = {
  type: "piecePlaced",
  handId: "hand-10-2",
  pieceId: "piece-33",
  cells: [{ row: 0, column: 0 }],
};

function feedbackFor(events: GameEvent[], goal: { kind: "allPlaced" } | null = null) {
  return resolveTurnFeedback({
    sessionGeneration: 1,
    turn: 33,
    events,
    combo: 0,
    newBest: false,
    goal,
  });
}

describe("the end of a Daily", () => {
  it("with every piece placed plays the star sound", () => {
    const events: GameEvent[] = [placed, { type: "dailyFinished", allPlaced: true }];
    expect(feedbackFor(events, { kind: "allPlaced" })?.cue).toBe("starReached");
  });

  it("stuck before the end plays the game-over sound", () => {
    const events: GameEvent[] = [placed, { type: "dailyFinished", allPlaced: false }];
    expect(feedbackFor(events)?.cue).toBe("gameOver");
  });

  it("with every piece placed shows the biggest praise word", () => {
    const praise = resolvePraiseForTurn(
      [placed, { type: "dailyFinished", allPlaced: true }],
      { sessionId: 1, turn: 33 },
      { kind: "allPlaced" },
    );
    expect(praise).toMatchObject({ tier: 4, text: "ALL PLACED!", reason: "goal" });
  });
});
