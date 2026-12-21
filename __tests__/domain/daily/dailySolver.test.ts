import { DAILY_VERSIONS } from "../../../src/config/daily";
import { buildDailyCandidate } from "../../../src/domain/daily/dailyCandidate";
import { playDailyPuzzle, playDailyPuzzleMoves } from "../../../src/domain/daily/dailySolver";

const candidate = buildDailyCandidate("2026-12-22", DAILY_VERSIONS[0], 0);

describe("the Daily test player", () => {
  it("gives the same result every time", () => {
    expect(playDailyPuzzle(candidate)).toEqual(playDailyPuzzle(candidate));
  });

  it("never uses a power-up", () => {
    const { events } = playDailyPuzzleMoves(candidate);
    const used = events.filter((event) =>
      ["freezeActivated", "defuseActivated", "moveUndone"].includes(event.type),
    );
    expect(used).toEqual([]);
  });

  it("reports all placed only when 33 pieces landed", () => {
    const { state, result } = playDailyPuzzleMoves(candidate);
    expect(result.allPlaced).toBe(state.piecesPlaced === 33);
    expect(result.score).toBe(state.score);
    expect(state.status).toBe("gameOver");
  });
});
