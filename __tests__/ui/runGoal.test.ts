import { STAR_SCORES } from "../../src/config/balance";
import { advanceGoal, resolveRunGoal, starsFor, startGoal } from "../../src/ui/runGoal";

const run = (score: number, turn: number, best = 0, classic = false) => ({
  score,
  turn,
  best,
  classic,
});

describe("star targets", () => {
  it("uses the three approved scores", () => {
    expect(STAR_SCORES).toEqual([1_000, 3_000, 7_000]);
    expect([0, 999, 1_000, 2_999, 3_000, 6_999, 7_000].map(starsFor)).toEqual([
      0, 0, 1, 1, 2, 2, 3,
    ]);
  });

  it("aims at the next star, then at the best score, then at nothing", () => {
    expect(resolveRunGoal({ score: 0, best: 0, classic: false })).toEqual({
      kind: "star",
      target: 1_000,
      from: 0,
      stars: 0,
    });
    expect(resolveRunGoal({ score: 1_200, best: 500, classic: false })).toEqual({
      kind: "star",
      target: 3_000,
      from: 1_000,
      stars: 1,
    });
    expect(resolveRunGoal({ score: 7_500, best: 9_000, classic: false })).toEqual({
      kind: "best",
      target: 9_000,
      from: 7_000,
      stars: 3,
    });
    expect(resolveRunGoal({ score: 9_000, best: 9_000, classic: false }).kind).toBe("best");
    expect(resolveRunGoal({ score: 9_100, best: 9_000, classic: false }).kind).toBe("done");
    expect(resolveRunGoal({ score: 7_100, best: 0, classic: false }).kind).toBe("done");
  });

  it("gives a run from the old rules no stars, only its own best", () => {
    expect(resolveRunGoal({ score: 1_200, best: 2_864, classic: true })).toEqual({
      kind: "best",
      target: 2_864,
      from: 0,
      stars: 0,
    });
    expect(resolveRunGoal({ score: 3_200, best: 2_864, classic: true })).toMatchObject({
      kind: "done",
      stars: 0,
    });
  });
});

describe("goal moments", () => {
  it("marks a star once, even when an explosion takes the score back below it", () => {
    const started = startGoal(run(980, 10));
    const passed = advanceGoal(started, run(1_040, 11));
    expect(passed.moment).toEqual({ kind: "star", stars: 1 });
    const dropped = advanceGoal(passed, run(990, 12));
    expect(dropped.moment).toBeNull();
    expect(advanceGoal(dropped, run(1_060, 13)).moment).toBeNull();
  });

  it("marks only the highest star passed in one turn", () => {
    expect(advanceGoal(startGoal(run(900, 10)), run(3_100, 11)).moment).toEqual({
      kind: "star",
      stars: 2,
    });
  });

  it("marks passing the best score once, and puts it before a star", () => {
    const passed = advanceGoal(startGoal(run(950, 10, 960)), run(1_040, 11, 960));
    expect(passed.moment).toEqual({ kind: "best" });
    expect(advanceGoal(passed, run(1_090, 12, 960)).moment).toBeNull();
  });

  it("has no best moment without a best score, or when the best loads after a resume", () => {
    expect(advanceGoal(startGoal(run(100, 4)), run(140, 5)).moment).toBeNull();
    expect(advanceGoal(startGoal(run(900, 10, 0)), run(950, 11, 500)).moment).toBeNull();
  });

  it("gives a run from the old rules no star moment", () => {
    const started = startGoal(run(980, 10, 2_864, true));
    expect(advanceGoal(started, run(1_040, 11, 2_864, true)).moment).toBeNull();
  });

  describe("an undo", () => {
    it("celebrates no star or best that the undo gives back", () => {
      // A reopened run starts with the stars its score holds. An explosion had
      // dropped it under 1,000; taking that move back lifts it over again.
      const reopened = startGoal(run(980, 20, 1_000));
      const undone = advanceGoal(reopened, { ...run(1_030, 21, 1_000), undone: true });
      expect(undone.moment).toBeNull();
      expect(undone.stars).toBe(1);
      expect(undone.bestPassed).toBe(true);
      // Nothing is owed later either: the star and the best count as held.
      expect(advanceGoal(undone, run(1_100, 22, 1_000)).moment).toBeNull();
    });
  });
});
