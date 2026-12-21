import { simulateRun } from "../../scripts/balance-simulation/v1BalanceSimulation";
import {
  applySecondChance,
  CATALOGS,
  createInitialState,
  createStepOut,
  EMPTY,
  NORMAL,
  RUBBLE,
  step,
  TODAY_CONFIG,
  type SimState,
  type VariantConfig,
} from "../../scripts/balance-simulation/variants/engine";
import {
  simulateVariantRun,
  STRATEGIES,
  V1_STRATEGIES,
} from "../../scripts/balance-simulation/variants/runner";
import {
  allVariants,
  findVariant,
  LIVELY,
} from "../../scripts/balance-simulation/variants/variants";

const SEEDS = ["parity-a", "parity-b", "parity-c"];

function shapeIndex(id: string): number {
  return CATALOGS.v1.shapes.findIndex((shape) => shape.id === id);
}

/** An empty-handed state with one piece to place, on a board the test fills. */
function stateWith(config: VariantConfig, shapeId: string, fill: (grid: Int16Array) => void) {
  const state: SimState = createInitialState(config, "unit").state;
  fill(state.grid);
  state.hand = [{ shape: shapeIndex(shapeId), live: true }];
  return state;
}

describe("variant simulation engine (BD3-007)", () => {
  it.each(V1_STRATEGIES)(
    "matches the production engine under the Lively start rules: %s",
    (strategy) => {
      for (const seed of SEEDS) {
        const production = simulateRun(strategy, seed, 120);
        const variant = simulateVariantRun(LIVELY, strategy, seed, 120);
        expect({
          turns: variant.turns,
          score: variant.score,
          linesCleared: variant.linesCleared,
          explosions: variant.explosions,
          rubbleCreated: variant.rubbleCreated,
          naturalDefuses: variant.naturalDefuses,
          timer1Rescues: variant.rescuesAt1,
          bestCombo: variant.bestComboWindow,
          handRefills: variant.hands,
          duplicateShapeHands: variant.duplicateHands,
          unavoidable: variant.unsavableTurns,
          finalOccupancy: variant.finalOccupancy,
          finalRubble: variant.finalRubble,
        }).toEqual({
          turns: production.turns,
          score: production.score,
          linesCleared: production.linesCleared,
          explosions: production.explosions,
          rubbleCreated: production.rubbleCreated,
          naturalDefuses: production.naturalDefuses,
          timer1Rescues: production.timer1Rescues,
          bestCombo: production.bestCombo,
          handRefills: production.handRefills,
          duplicateShapeHands: production.duplicateShapeHands,
          unavoidable: production.logicallyUnavoidableExplosionTurns,
          finalOccupancy: production.finalOccupancy,
          finalRubble: production.finalRubble,
        });
      }
    },
  );

  it("registers unique variant ids and replays every variant deterministically", () => {
    const ids = allVariants().map((variant) => variant.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const variant of allVariants()) {
      for (const strategy of STRATEGIES) {
        expect(simulateVariantRun(variant, strategy, "replay", 40)).toEqual(
          simulateVariantRun(variant, strategy, "replay", 40),
        );
      }
    }
  });

  it("deals no live piece before the hand that starts on turn 7", () => {
    const selective = findVariant("sel");
    for (const seed of SEEDS) {
      expect(simulateVariantRun(selective, "greedyClear", seed, 6).livePiecesPlaced).toBe(0);
      const today = simulateVariantRun(TODAY_CONFIG, "greedyClear", seed, 6);
      expect(today.livePiecesPlaced).toBe(today.turns);
    }
  });

  it("never deals a duplicate or dead hand under the fair deal", () => {
    const fair = findVariant("today+fair");
    for (let index = 0; index < 20; index += 1) {
      const run = simulateVariantRun(fair, "randomLegal", `fair-${index}`, 200);
      expect(run.duplicateHands).toBe(0);
      expect(run.endedOnDeadRefill).toBe(false);
    }
  });

  it("applies the three defuse rules to a partly cleared live piece", () => {
    // Row 0 needs only column 7. A vertical two-cell piece at (0,7)-(1,7)
    // completes it; its first cell, the fuse cell, is the one cleared.
    const fillRowZero = (grid: Int16Array) => {
      for (let column = 0; column < 7; column += 1) grid[column] = NORMAL;
    };
    const outcome = (defuseRule: VariantConfig["defuseRule"]) => {
      const config: VariantConfig = { ...TODAY_CONFIG, defuseRule };
      const out = createStepOut();
      const next = step(stateWith(config, "line2v", fillRowZero), config, 0, 0, 7, out);
      return { defuses: out.defuses, timers: next.timerIds.length, below: next.grid[15] };
    };

    expect(outcome("whole")).toEqual({ defuses: 0, timers: 1, below: 1 });
    expect(outcome("anyCell")).toEqual({ defuses: 1, timers: 0, below: NORMAL });
    expect(outcome("coreCell")).toEqual({ defuses: 1, timers: 0, below: NORMAL });
  });

  it("removes rubble next to a defused piece only when the defuse blast is on", () => {
    // Row 1 needs columns 0 and 1. Rubble sits above and below those cells.
    const fill = (grid: Int16Array) => {
      for (let column = 2; column < 8; column += 1) grid[8 + column] = NORMAL;
      grid[0] = RUBBLE;
      grid[17] = RUBBLE;
      grid[40] = RUBBLE;
    };
    const run = (defuseBlast: boolean) => {
      const config: VariantConfig = { ...TODAY_CONFIG, defuseBlast };
      const out = createStepOut();
      const next = step(stateWith(config, "line2h", fill), config, 0, 1, 0, out);
      return {
        removed: out.blastRemoved,
        above: next.grid[0],
        below: next.grid[17],
        far: next.grid[40],
      };
    };

    expect(run(false)).toEqual({ removed: 0, above: RUBBLE, below: RUBBLE, far: RUBBLE });
    expect(run(true)).toEqual({ removed: 2, above: EMPTY, below: EMPTY, far: RUBBLE });
  });

  it("clears rubble and deals a playable hand on a Second Chance", () => {
    const state = createInitialState(TODAY_CONFIG, "second-chance").state;
    state.grid.fill(RUBBLE);
    state.over = true;
    const revived = applySecondChance(state, TODAY_CONFIG);
    expect(revived.over).toBe(false);
    expect(Array.from(revived.grid).every((cell) => cell === EMPTY)).toBe(true);
    expect(revived.hand).toHaveLength(3);
  });
});
