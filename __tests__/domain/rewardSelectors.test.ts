import { createInitialGameState } from "../../src/domain/game";
import {
  canActivateFreeze,
  getDefusesLeft,
  getFreezesLeft,
  powerUpBlockReason,
  canApplyRewardedDefuse,
  canRevive,
  getRewardedDefuseTarget,
  nextDefuseIsFree,
  nextFreezeIsFree,
} from "../../src/domain/selectors";
import { defuseLimit, freezeLimit } from "../../src/domain/powerUpLimits";
import { DAILY_FREE_KIT } from "../../src/config/daily";
import type { ActiveTimedPiece, GameState } from "../../src/domain/gameTypes";

const NOW = 1_752_800_000_000;

function timer(id: string, remainingTurns: number, placedOnTurn: number): ActiveTimedPiece {
  return {
    id,
    shapeId: "single",
    remainingTurns,
    placedOnTurn,
    colorId: "cyan",
    core: { row: 0, column: 0 },
  };
}

function withTimers(...timers: ActiveTimedPiece[]): GameState {
  return {
    ...createInitialGameState("sel-seed", NOW),
    status: "playing",
    activeTimers: Object.fromEntries(timers.map((t) => [t.id, t])),
  };
}

describe("getRewardedDefuseTarget", () => {
  it("returns null with no active timers", () => {
    expect(getRewardedDefuseTarget(withTimers())).toBeNull();
  });

  it("picks the lowest remaining timer", () => {
    const target = getRewardedDefuseTarget(withTimers(timer("a", 5, 1), timer("b", 2, 2)));
    expect(target?.id).toBe("b");
  });

  it("breaks ties by earliest placement", () => {
    const target = getRewardedDefuseTarget(withTimers(timer("late", 3, 9), timer("early", 3, 4)));
    expect(target?.id).toBe("early");
  });
});

describe("reward capability predicates", () => {
  it("canActivateFreeze needs a timer and is false while frozen or at the cap", () => {
    expect(canActivateFreeze(withTimers())).toBe(false);
    expect(canActivateFreeze(withTimers(timer("a", 3, 1)))).toBe(true);
    expect(canActivateFreeze({ ...withTimers(timer("a", 3, 1)), freezeTurnsRemaining: 2 })).toBe(
      false,
    );
    expect(canActivateFreeze({ ...withTimers(timer("a", 3, 1)), rewardedFreezeUses: 2 })).toBe(
      true,
    );
    expect(canActivateFreeze({ ...withTimers(timer("a", 3, 1)), rewardedFreezeUses: 3 })).toBe(
      false,
    );
  });

  it("counts the uses left and says why a power-up cannot be used", () => {
    const fused = withTimers(timer("a", 3, 1));
    expect(getFreezesLeft(fused)).toBe(3);
    expect(getFreezesLeft({ ...fused, rewardedFreezeUses: 2 })).toBe(1);
    expect(getDefusesLeft({ ...fused, rewardedDefuseUses: 2 })).toBe(0);
    expect(powerUpBlockReason(3, true)).toBeNull();
    expect(powerUpBlockReason(3, false)).toBe("NO FUSE");
    expect(powerUpBlockReason(0, true)).toBe("NONE LEFT");
    // Nothing left is the lasting reason, so it wins.
    expect(powerUpBlockReason(0, false)).toBe("NONE LEFT");
  });

  it("canApplyRewardedDefuse needs a timer and available uses", () => {
    expect(canApplyRewardedDefuse(withTimers())).toBe(false);
    expect(canApplyRewardedDefuse(withTimers(timer("a", 3, 1)))).toBe(true);
    expect(canApplyRewardedDefuse({ ...withTimers(timer("a", 3, 1)), rewardedDefuseUses: 2 })).toBe(
      false,
    );
  });

  it("canRevive only from game over, once per run", () => {
    const over: GameState = { ...createInitialGameState("s", NOW), status: "gameOver" };
    expect(canRevive(over)).toBe(true);
    expect(canRevive({ ...over, reviveUsed: true })).toBe(false);
    expect(canRevive({ ...over, status: "playing" })).toBe(false);
  });
});

describe("one free Freeze and one free Defuse per run", () => {
  const daily = { date: "2026-12-20", versionId: 1, candidate: 0, practice: false } as const;

  it("keeps the totals per run: 3 Freezes and 2 Defuses", () => {
    expect(freezeLimit({})).toBe(3);
    expect(defuseLimit({})).toBe(2);
  });

  it("gives the first Freeze free and the later ones by reward", () => {
    const fused = withTimers(timer("a", 3, 1));
    expect(nextFreezeIsFree(fused)).toBe(true);
    expect(nextFreezeIsFree({ ...fused, rewardedFreezeUses: 1 })).toBe(false);
    expect(nextFreezeIsFree({ ...fused, rewardedFreezeUses: 2 })).toBe(false);
  });

  it("gives the first Defuse free and the second by reward", () => {
    const fused = withTimers(timer("a", 3, 1));
    expect(nextDefuseIsFree(fused)).toBe(true);
    expect(nextDefuseIsFree({ ...fused, rewardedDefuseUses: 1 })).toBe(false);
  });

  it("follows the Daily's free kit in a Daily", () => {
    const dailyState: GameState = { ...withTimers(timer("a", 3, 1)), daily };
    expect(nextFreezeIsFree(dailyState)).toBe(DAILY_FREE_KIT.freeze > 0);
    expect(nextFreezeIsFree({ ...dailyState, rewardedFreezeUses: DAILY_FREE_KIT.freeze })).toBe(
      false,
    );
    expect(nextDefuseIsFree(dailyState)).toBe(DAILY_FREE_KIT.defuse > 0);
    expect(nextDefuseIsFree({ ...dailyState, rewardedDefuseUses: DAILY_FREE_KIT.defuse })).toBe(
      false,
    );
  });
});
