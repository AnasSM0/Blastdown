import {
  BETWEEN_RUNS_AD_EVERY_RUNS,
  FIRST_BETWEEN_RUNS_AD_AT_RUN,
  FULL_SCREEN_AD_MIN_GAP_MS,
} from "../../src/config/ads";
import {
  afterBetweenRunsAd,
  afterFinishedRun,
  afterRewardedAd,
  INITIAL_AD_PACE,
  isBetweenRunsAdDue,
  type AdPace,
} from "../../src/domain/adPace";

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
