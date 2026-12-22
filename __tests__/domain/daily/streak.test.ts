import { addDays } from "../../../src/domain/daily/dailyDate";
import {
  EMPTY_STREAK,
  streakAfterFinish,
  streakAfterRemoval,
  streakAfterRestore,
  streakView,
  type StreakState,
} from "../../../src/domain/daily/streak";

const D = "2026-12-10";
const day = (n: number) => addDays(D, n);

function streakOf(count: number, last = D): StreakState {
  return { count, lastFinishedDate: last, longest: count, bridgedThrough: null, held: null };
}

function finish(streak: StreakState, date: string): StreakState {
  return streakAfterFinish(streak, date).streak;
}

describe("streak", () => {
  it("first day: count 1, longest 1", () => {
    const result = streakAfterFinish(EMPTY_STREAK, D);
    expect(result.streak.count).toBe(1);
    expect(result.streak.longest).toBe(1);
    expect(result.broke).toBeNull();
    expect(result.milestone).toBeNull();
  });

  it("days in a row count up", () => {
    expect(finish(finish(finish(EMPTY_STREAK, D), day(1)), day(2)).count).toBe(3);
  });

  it("the same date twice changes nothing", () => {
    const result = streakAfterFinish(streakOf(12), D);
    expect(result.streak).toEqual(streakOf(12));
    expect(result.broke).toBeNull();
  });

  it("an earlier date changes nothing", () => {
    expect(finish(streakOf(12), day(-1))).toEqual(streakOf(12));
  });

  it("next morning: current 12, no offer", () => {
    expect(streakView(streakOf(12), day(1))).toEqual({ current: 12, longest: 12, restore: null });
  });

  it("one missed day: current 0, offer until D+3", () => {
    expect(streakView(streakOf(12), day(2))).toEqual({
      current: 0,
      longest: 12,
      restore: { count: 12, lastDay: day(3) },
    });
  });

  it("two missed days: current 0, offer until D+3", () => {
    expect(streakView(streakOf(12), day(3)).restore).toEqual({ count: 12, lastDay: day(3) });
    expect(streakView(streakOf(12), day(3)).current).toBe(0);
  });

  it("three missed days: current 0, no offer", () => {
    expect(streakView(streakOf(12), day(4))).toEqual({ current: 0, longest: 12, restore: null });
  });

  it("restore then play: 13", () => {
    const restored = streakAfterRestore(streakOf(12), day(2));
    expect(streakView(restored, day(2))).toEqual({ current: 12, longest: 12, restore: null });
    expect(finish(restored, day(2)).count).toBe(13);
  });

  it("restore without playing: broken again the next day, offer still open", () => {
    const restored = streakAfterRestore(streakOf(12), day(2));
    expect(streakView(restored, day(3))).toEqual({
      current: 0,
      longest: 12,
      restore: { count: 12, lastDay: day(3) },
    });
  });

  it("restore twice, then play: 13", () => {
    const twice = streakAfterRestore(streakAfterRestore(streakOf(12), day(2)), day(3));
    expect(finish(twice, day(3)).count).toBe(13);
  });

  it("restore and never play: gone after three missed days", () => {
    const restored = streakAfterRestore(streakOf(12), day(3));
    expect(streakView(restored, day(4))).toEqual({ current: 0, longest: 12, restore: null });
  });

  it("play without restoring: count 1, the old streak held", () => {
    const result = streakAfterFinish(streakOf(12), day(2));
    expect(result.streak.count).toBe(1);
    expect(result.streak.held).toEqual({ count: 12, lastFinishedDate: D });
    expect(result.broke).toEqual({ count: 12, missedDays: 1 });
    expect(streakView(result.streak, day(2))).toEqual({
      current: 1,
      longest: 12,
      restore: { count: 12, lastDay: day(3) },
    });
  });

  it("play, play again, restore later: 14", () => {
    const played = finish(finish(streakOf(12), day(2)), day(3));
    expect(played.count).toBe(2);
    const restored = streakAfterRestore(played, day(3));
    expect(restored.count).toBe(14);
    expect(restored.held).toBeNull();
    expect(streakView(restored, day(3))).toEqual({ current: 14, longest: 14, restore: null });
  });

  it("offer runs out: the 12 is gone, the new streak of 1 has its own offer", () => {
    const played = finish(streakOf(12), day(2));
    expect(streakView(played, day(4))).toEqual({
      current: 0,
      longest: 12,
      restore: { count: 1, lastDay: day(5) },
    });
    const restored = streakAfterRestore(played, day(4));
    expect(finish(restored, day(4)).count).toBe(2);
  });

  it("long gap: count 1, nothing held", () => {
    const result = streakAfterFinish(streakOf(12), day(4));
    expect(result.streak.count).toBe(1);
    expect(result.streak.held).toBeNull();
    expect(result.broke).toEqual({ count: 12, missedDays: 3 });
  });

  it("reaching 7 is a milestone", () => {
    expect(streakAfterFinish(streakOf(6), day(1)).milestone).toBe(7);
    expect(streakAfterFinish(streakOf(7), day(1)).milestone).toBeNull();
    expect(streakAfterFinish(streakOf(29), day(1)).milestone).toBe(30);
    expect(streakAfterFinish(streakOf(99), day(1)).milestone).toBe(100);
  });

  it("keeps the longest streak", () => {
    expect(finish(streakOf(12), day(5)).longest).toBe(12);
  });

  it("restore does nothing when no offer is open", () => {
    expect(streakAfterRestore(streakOf(12), day(1))).toEqual(streakOf(12));
    expect(streakAfterRestore(streakOf(12), day(4))).toEqual(streakOf(12));
    expect(streakAfterRestore(EMPTY_STREAK, D)).toEqual(EMPTY_STREAK);
  });

  it("honours an offer seen before its last day ended", () => {
    const offer = { count: 12, lastDay: day(3) };
    expect(streakAfterRestore(streakOf(12), day(4))).toEqual(streakOf(12));
    const honoured = streakAfterRestore(streakOf(12), day(4), offer);
    expect(finish(honoured, day(4)).count).toBe(13);
    // An offer that does not match the streak is not honoured.
    expect(streakAfterRestore(streakOf(12), day(4), { count: 11, lastDay: day(3) })).toEqual(
      streakOf(12),
    );
  });

  it("removal: count 5, two dates removed, back to 3", () => {
    const streak = streakOf(5, day(4));
    const result = streakAfterRemoval(streak, [day(3), day(4)], day(2));
    expect(result.count).toBe(3);
    expect(result.lastFinishedDate).toBe(day(2));
  });

  it("removal of every finished date empties the streak", () => {
    const result = streakAfterRemoval(streakOf(2, day(1)), [D, day(1)], null);
    expect(result.count).toBe(0);
    expect(result.lastFinishedDate).toBeNull();
  });

  // Seen on the emulator: day 0 finished, day 1 missed, day 2 finished after
  // a clock moved forward, then internet time removed day 2. The count fell to
  // 0 while day 0 stayed finished: the flame showed 0 and Home offered to
  // restore a "0-day streak".
  it("removal back to a day a held streak ended on brings that streak back", () => {
    const afterGap = finish(finish(EMPTY_STREAK, D), day(2));
    expect(afterGap.held).toEqual({ count: 1, lastFinishedDate: D });
    const result = streakAfterRemoval(afterGap, [day(2)], D);
    expect(result.count).toBe(1);
    expect(result.lastFinishedDate).toBe(D);
    expect(result.held).toBeNull();
    expect(streakView(result, day(1))).toEqual({ current: 1, longest: 1, restore: null });
  });

  it("removal never leaves a 0-day streak while a finished day remains", () => {
    const streak = streakOf(1, day(3));
    const result = streakAfterRemoval(streak, [day(3)], day(1));
    expect(result.count).toBe(1);
    expect(result.lastFinishedDate).toBe(day(1));
  });

  it("never offers to restore a 0-day streak (a record saved before the fix)", () => {
    const saved: StreakState = {
      count: 0,
      lastFinishedDate: D,
      longest: 1,
      bridgedThrough: null,
      held: null,
    };
    expect(streakView(saved, day(2)).restore).toBeNull();
  });
});
