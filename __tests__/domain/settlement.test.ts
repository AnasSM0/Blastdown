import { createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { defaultProfile } from "../../src/services/storage/schemas";
import { computeBoltsEarned, runId, settleRun } from "../../src/services/profile/settlement";

const NOW = 1_752_800_000_000;

function finishedRun(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialGameState("settle-seed", NOW),
    status: "gameOver",
    score: 5300,
    bestCombo: 8,
    linesCleared: 20,
    piecesPlaced: 40,
    piecesDefused: 6,
    explosions: 3,
    rubbleCleared: 12,
    ...overrides,
  };
}

describe("computeBoltsEarned", () => {
  it("is floor(score / 250) + pieces defused", () => {
    expect(computeBoltsEarned(finishedRun({ score: 5300, piecesDefused: 6 }))).toBe(21 + 6);
    expect(computeBoltsEarned(finishedRun({ score: 0, piecesDefused: 0 }))).toBe(0);
    expect(computeBoltsEarned(finishedRun({ score: 249, piecesDefused: 2 }))).toBe(0 + 2);
  });
});

describe("settleRun", () => {
  it("preserves legacy fields, raises best score/combo, and accumulates V1 stats", () => {
    const profile = { ...defaultProfile(NOW), bestScore: 4000, bestCombo: 10, bolts: 100 };
    const { profile: next } = settleRun(profile, finishedRun(), NOW + 1);

    expect(next.bolts).toBe(100);
    expect(next.bestScore).toBe(5300); // 5300 > 4000
    expect(next.bestCombo).toBe(10); // 10 > 8 kept
    expect(next.totalRuns).toBe(1);
    expect(next.piecesPlaced).toBe(40);
    expect(next.linesCleared).toBe(20);
    expect(next.piecesDefused).toBe(6);
    expect(next.explosions).toBe(3);
    expect(next.rubbleCleared).toBe(12);
    expect(next.revivesUsed).toBe(0);
    expect(next.updatedAt).toBe(NOW + 1);
  });

  it("keeps the higher existing best score and preserves the legacy revive count", () => {
    const profile = { ...defaultProfile(NOW), bestScore: 9999, revivesUsed: 7 };
    const { profile: next } = settleRun(profile, finishedRun({ reviveUsed: true }), NOW);
    expect(next.bestScore).toBe(9999);
    expect(next.revivesUsed).toBe(7);
  });

  it("accumulates across two settled runs", () => {
    const first = settleRun(defaultProfile(NOW), finishedRun(), NOW).profile;
    const second = settleRun(
      first,
      finishedRun({ seed: "second-run", score: 1000, piecesDefused: 1 }),
      NOW,
    ).profile;
    expect(second.totalRuns).toBe(2);
    expect(second.piecesPlaced).toBe(80);
    expect(second.bolts).toBe(0);
  });
});

describe("settleRun and the pace of advertisements between runs", () => {
  it("a run that ended by game over adds one finished run", () => {
    const { profile } = settleRun(defaultProfile(NOW), finishedRun(), NOW + 1);

    expect(profile.finishedRuns).toBe(1);
    expect(profile.nextAdAtRun).toBe(2);
    expect(profile.lastFullScreenAdAt).toBe(0);
  });

  it("an abandoned run adds none", () => {
    const abandoned = finishedRun({ status: "playing" });
    const { profile } = settleRun(defaultProfile(NOW), abandoned, NOW + 1);

    expect(profile.totalRuns).toBe(1);
    expect(profile.finishedRuns).toBe(0);
  });

  // Owner decision of 2027-01-01, "Count restarted runs".
  it("a run given up after a minute's play adds one finished run", () => {
    const givenUp = finishedRun({ status: "playing", lastUpdatedAt: NOW + 60_000 });
    const { profile } = settleRun(defaultProfile(NOW), givenUp, NOW + 61_000, { givenUp: true });

    expect(profile.finishedRuns).toBe(1);
    expect(profile.totalRuns).toBe(1);
  });

  it("a run given up under a minute's play adds none", () => {
    const givenUp = finishedRun({ status: "playing", lastUpdatedAt: NOW + 59_999 });
    const { profile } = settleRun(defaultProfile(NOW), givenUp, NOW + 61_000, { givenUp: true });

    expect(profile.finishedRuns).toBe(0);
    expect(profile.totalRuns).toBe(1);
  });

  it("a long run replaced without being given up adds none", () => {
    const replaced = finishedRun({ status: "playing", lastUpdatedAt: NOW + 600_000 });
    const { profile } = settleRun(defaultProfile(NOW), replaced, NOW + 601_000);

    expect(profile.finishedRuns).toBe(0);
  });

  it("counting a given-up run changes nothing else in the profile", () => {
    const givenUp = finishedRun({ status: "playing", lastUpdatedAt: NOW + 60_000 });
    const counted = settleRun(defaultProfile(NOW), givenUp, NOW + 61_000, { givenUp: true });
    const plain = settleRun(defaultProfile(NOW), givenUp, NOW + 61_000);

    expect({ ...counted.profile, finishedRuns: 0 }).toEqual(plain.profile);
  });

  it("settling the same run twice adds one", () => {
    const once = settleRun(defaultProfile(NOW), finishedRun(), NOW + 1).profile;
    const twice = settleRun(once, finishedRun(), NOW + 2).profile;

    expect(twice.finishedRuns).toBe(1);
    expect(twice.totalRuns).toBe(1);
  });
});

describe("runId", () => {
  it("is stable for the same run and differs across runs", () => {
    const a = finishedRun();
    expect(runId(a)).toBe(runId({ ...a }));
    expect(runId(a)).not.toBe(runId({ ...a, startedAt: NOW + 1 }));
  });
});
