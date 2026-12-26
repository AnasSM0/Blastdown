import { readFileSync } from "fs";
import { join } from "path";

import { createInitialGameState, placePiece } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { generateHand, type HandGenerationOptions } from "../../src/domain/handGeneration";
import { createInitialRngState } from "../../src/domain/seededRandom";

const NOW = 1_797_500_000_000;

/** Place the hand's first piece at the first cell, row by row, where it fits. */
function placeAnywhere(state: GameState): GameState {
  const piece = state.hand[0];
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const result = placePiece(state, piece.handId, { row, column }, NOW);
      if (result.ok) {
        return result.state;
      }
    }
  }
  throw new Error("the piece fits nowhere");
}

function seeds(count: number, prefix: string): number[] {
  return Array.from({ length: count }, (_, index) => createInitialRngState(`${prefix}-${index}`));
}

describe("fair dealing", () => {
  it("a first run's first two hands carry no fuse", () => {
    for (const rng of seeds(50, "first-run")) {
      for (const refillIndex of [0, 1]) {
        const { hand } = generateHand(rng, {
          refillIndex,
          turn: refillIndex * 3 + 1,
          firstRun: true,
        });
        expect(hand.every((piece) => piece.live === false)).toBe(true);
      }
    }
  });

  it("a first run's third hand follows the normal schedule", () => {
    const anyFuse = seeds(200, "third-hand").some((rng) =>
      generateHand(rng, { refillIndex: 2, turn: 7, firstRun: true }).hand.some(
        (piece) => piece.live,
      ),
    );
    expect(anyFuse).toBe(true);
  });

  it("without the mark, hands are exactly as before", () => {
    for (const rng of seeds(50, "unmarked")) {
      for (const refillIndex of [0, 1, 5]) {
        const opts: HandGenerationOptions = { refillIndex, turn: refillIndex * 3 + 1 };
        expect(generateHand(rng, opts)).toEqual(generateHand(rng, { ...opts, firstRun: false }));
      }
    }
  });

  it("the next hand does not depend on score, totals or rescue use", () => {
    const base = createInitialGameState("fair-seed", NOW);
    const lastPiece = base.hand[0];
    const plain: GameState = { ...base, hand: [lastPiece] };
    const different: GameState = {
      ...plain,
      score: 98_765,
      combo: 4,
      bestCombo: 9,
      linesCleared: 512,
      piecesPlaced: 2_310,
      piecesDefused: 96,
      explosions: 17,
      rubbleCleared: 33,
      rewardedFreezeUses: 2,
      rewardedDefuseUses: 1,
      undoUses: 3,
      startedAt: NOW - 86_400_000,
    };
    const a = placePiece(plain, lastPiece.handId, { row: 0, column: 0 }, NOW);
    const b = placePiece(different, lastPiece.handId, { row: 0, column: 0 }, NOW);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(a.state.hand).toEqual(b.state.hand);
    expect(a.state.rngState).toBe(b.state.rngState);
  });

  it("a first run is marked on its state, and its second hand carries no fuse", () => {
    for (let index = 0; index < 30; index++) {
      const first = createInitialGameState(`marked-${index}`, NOW, { firstRun: true });
      expect(first.firstRun).toBe(true);
      expect(first.hand.some((piece) => piece.live)).toBe(false);
      // Place the first hand's three pieces wherever each first fits.
      let state = first;
      for (let slot = 0; slot < 3; slot++) {
        state = placeAnywhere(state);
      }
      expect(state.handRefills).toBe(2);
      expect(state.firstRun).toBe(true);
      expect(state.hand.some((piece) => piece.live)).toBe(false);
    }
  });

  it("a run that is not the first carries no mark", () => {
    expect(createInitialGameState("plain", NOW).firstRun).toBeUndefined();
    expect(createInitialGameState("plain", NOW, { firstRun: false }).firstRun).toBeUndefined();
    expect(createInitialGameState("plain", NOW, { firstRun: false })).toEqual(
      createInitialGameState("plain", NOW),
    );
  });

  it("dealing is told one thing about the player", () => {
    const told: Record<keyof HandGenerationOptions, true> = {
      handSize: true,
      refillIndex: true,
      turn: true,
      grid: true,
      categories: true,
      firstRun: true,
    };
    expect(Object.keys(told).sort()).toEqual([
      "categories",
      "firstRun",
      "grid",
      "handSize",
      "refillIndex",
      "turn",
    ]);
  });

  it("dealing code imports nothing about the player", () => {
    const files = ["src/domain/handGeneration.ts", "src/domain/daily/dailyDeal.ts"];
    for (const file of files) {
      const text = readFileSync(join(__dirname, "..", "..", file), "utf8");
      const paths = [...text.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
      expect(paths.length).toBeGreaterThan(0);
      for (const path of paths) {
        expect(path).toMatch(/^\.\.?\//);
        for (const word of ["state", "services", "profile", "ads", "hooks", "components"]) {
          expect(path).not.toContain(word);
        }
      }
    }
  });
});
