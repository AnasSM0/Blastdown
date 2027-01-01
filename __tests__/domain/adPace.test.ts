import {
  BETWEEN_RUNS_AD_EVERY_RUNS,
  FIRST_BETWEEN_RUNS_AD_AT_RUN,
  FULL_SCREEN_AD_MIN_GAP_MS,
  GIVEN_UP_RUN_MIN_PLAY_MS,
} from "../../src/config/ads";
import {
  afterBetweenRunsAd,
  afterFinishedRun,
  afterRewardedAd,
  givenUpRunCounts,
  INITIAL_AD_PACE,
  isBetweenRunsAdDue,
  type AdPace,
} from "../../src/domain/adPace";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState, createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";

const T0 = 1_766_800_000_000;
const LATER = T0 + 60 * 60 * 1000;

function afterRuns(count: number, pace: AdPace = INITIAL_AD_PACE): AdPace {
  let next = pace;
  for (let run = 0; run < count; run++) next = afterFinishedRun(next);
  return next;
}

describe("the pace of advertisements between runs", () => {
  it("uses the Standard settings", () => {
    expect(FIRST_BETWEEN_RUNS_AD_AT_RUN).toBe(2);
    expect(BETWEEN_RUNS_AD_EVERY_RUNS).toBe(2);
    expect(FULL_SCREEN_AD_MIN_GAP_MS).toBe(120_000);
    expect(INITIAL_AD_PACE).toEqual({ finishedRuns: 0, nextAdAtRun: 2, lastFullScreenAdAt: 0 });
  });

  it("no ad is due after the first finished run", () => {
    expect(isBetweenRunsAdDue(afterRuns(1), LATER)).toBe(false);
  });

  it("an ad is due after the second finished run", () => {
    expect(isBetweenRunsAdDue(afterRuns(2), LATER)).toBe(true);
  });

  it("after an ad at run 2 the next is due at run 4, not 3", () => {
    const shown = afterBetweenRunsAd(afterRuns(2), LATER);
    const muchLater = LATER + 10 * FULL_SCREEN_AD_MIN_GAP_MS;

    expect(isBetweenRunsAdDue(afterRuns(1, shown), muchLater)).toBe(false);
    expect(isBetweenRunsAdDue(afterRuns(2, shown), muchLater)).toBe(true);
  });

  it("a due ad that was not shown stays due at the next finished run, and the one after it comes two runs later", () => {
    const notShownAt2 = afterRuns(2);
    const at3 = afterFinishedRun(notShownAt2);
    expect(isBetweenRunsAdDue(at3, LATER)).toBe(true);

    const shownAt3 = afterBetweenRunsAd(at3, LATER);
    const muchLater = LATER + 10 * FULL_SCREEN_AD_MIN_GAP_MS;
    expect(isBetweenRunsAdDue(afterRuns(1, shownAt3), muchLater)).toBe(false);
    expect(isBetweenRunsAdDue(afterRuns(2, shownAt3), muchLater)).toBe(true);
    expect(afterRuns(2, shownAt3).finishedRuns).toBe(5);
  });

  it("nothing is due within two minutes of a rewarded ad", () => {
    const pace = afterRewardedAd(afterRuns(2), LATER);

    expect(isBetweenRunsAdDue(pace, LATER + FULL_SCREEN_AD_MIN_GAP_MS - 1)).toBe(false);
    expect(isBetweenRunsAdDue(pace, LATER + FULL_SCREEN_AD_MIN_GAP_MS)).toBe(true);
  });

  it("nothing is due within two minutes of the previous advertisement between runs", () => {
    const shown = afterBetweenRunsAd(afterRuns(2), LATER);

    expect(isBetweenRunsAdDue(afterRuns(2, shown), LATER + 1_000)).toBe(false);
  });

  it("a clock moved backwards counts as the gap having passed", () => {
    const pace = afterRewardedAd(afterRuns(2), LATER);

    expect(isBetweenRunsAdDue(pace, LATER - 1)).toBe(true);
  });

  it("a rewarded ad does not move the run count", () => {
    const pace = afterRuns(3);

    expect(afterRewardedAd(pace, LATER)).toEqual({ ...pace, lastFullScreenAdAt: LATER });
  });
});

// Owner decision of 2027-01-01, "Count restarted runs": a normal run given up
// after at least one minute of play counts as a finished run for the pace.
describe("a run given up", () => {
  const started = createInitialGameState("given-up", T0);
  function played(ms: number, overrides: Partial<GameState> = {}): GameState {
    return { ...started, piecesPlaced: 5, lastUpdatedAt: T0 + ms, ...overrides };
  }

  it("needs one minute of play", () => {
    expect(GIVEN_UP_RUN_MIN_PLAY_MS).toBe(60_000);
  });

  it("counts after at least a minute from its start to its last move", () => {
    expect(givenUpRunCounts(played(59_999))).toBe(false);
    expect(givenUpRunCounts(played(60_000))).toBe(true);
    expect(givenUpRunCounts(played(3_600_000))).toBe(true);
  });

  it("never counts with nothing placed", () => {
    expect(givenUpRunCounts(played(120_000, { piecesPlaced: 0 }))).toBe(false);
  });

  it("never counts for a Daily try or a practice try", () => {
    for (const practice of [false, true]) {
      const daily = createDailyGameState(dailyPuzzleFor("2026-12-22"), practice, T0);
      expect(givenUpRunCounts({ ...daily, piecesPlaced: 5, lastUpdatedAt: T0 + 120_000 })).toBe(
        false,
      );
    }
  });

  it("is only a run still in progress: an ended run counts as finished instead", () => {
    expect(givenUpRunCounts(played(120_000, { status: "gameOver" }))).toBe(false);
  });

  it("does not count a clock set back, which leaves no time played", () => {
    expect(givenUpRunCounts(played(-120_000))).toBe(false);
  });
});
