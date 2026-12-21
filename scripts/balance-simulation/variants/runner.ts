/**
 * Bot policies, per-run metrics and population summaries for the variant
 * engine (BD3-007). Simulation only; not imported by the app.
 *
 * The four policies and their tie-breaking stream are the same as in
 * `../v1BalanceSimulation.ts`, so `TODAY_CONFIG` reproduces that harness.
 */
import { createInitialRngState, nextInt } from "../../../src/domain/seededRandom";
import {
  applyDefuse,
  applyFreeze,
  applySecondChance,
  BOARD,
  canDefuse,
  canFreeze,
  CATALOGS,
  CELLS,
  createInitialState,
  createStepOut,
  EMPTY,
  fits,
  RUBBLE,
  step,
  type SimState,
  type VariantConfig,
} from "./engine";

/** The four policies of the V1 harness. */
export const V1_STRATEGIES = [
  "randomLegal",
  "greedyClear",
  "survival",
  "survivalRecovery",
] as const;

/** "planner" is new here: a one-move-ahead bot that also values a tidy board
 *  and works towards defusing live pieces. It uses no power-ups. */
export const STRATEGIES = [...V1_STRATEGIES, "planner"] as const;
export type Strategy = (typeof STRATEGIES)[number];

/** Turns simulated after a Second Chance before the extension is censored. */
const SECOND_CHANCE_EXTENSION_CAP = 300;

export type VariantRun = {
  seed: string;
  turns: number;
  score: number;
  linesCleared: number;
  explosions: number;
  censored: boolean;
  /** The run ended on a freshly dealt hand in which nothing fitted. */
  endedOnDeadRefill: boolean;
  firstExplosionTurn: number | null;
  /** Turns that began with at least one fuse at 1. */
  fuseAtOneTurns: number;
  /** Of those, turns in which every legal move still led to an explosion. */
  unsavableTurns: number;
  naturalDefuses: number;
  rescuesAt1: number;
  savesAt2OrLess: number;
  livePiecesPlaced: number;
  activeTimerSamples: number;
  rubbleCreated: number;
  blastRubbleRemoved: number;
  bestComboStrict: number;
  bestComboWindow: number;
  hands: number;
  duplicateHands: number;
  liveShortHands: number;
  finalOccupancy: number;
  finalRubble: number;
  freezeUses: number;
  defuseUses: number;
  /** Extra turns survived after one Second Chance; null when the run was
   *  censored before any game over. */
  secondChanceExtension: number | null;
  secondChanceExtensionCensored: boolean;
};

type Counters = {
  firstExplosionTurn: number | null;
  fuseAtOneTurns: number;
  unsavableTurns: number;
  naturalDefuses: number;
  rescuesAt1: number;
  savesAt2OrLess: number;
  livePiecesPlaced: number;
  activeTimerSamples: number;
  rubbleCreated: number;
  blastRubbleRemoved: number;
  hands: number;
  duplicateHands: number;
  liveShortHands: number;
  endedOnDeadRefill: boolean;
};

function createCounters(): Counters {
  return {
    firstExplosionTurn: null,
    fuseAtOneTurns: 0,
    unsavableTurns: 0,
    naturalDefuses: 0,
    rescuesAt1: 0,
    savesAt2OrLess: 0,
    livePiecesPlaced: 0,
    activeTimerSamples: 0,
    rubbleCreated: 0,
    blastRubbleRemoved: 0,
    hands: 0,
    duplicateHands: 0,
    liveShortHands: 0,
    endedOnDeadRefill: false,
  };
}

function occupancy(grid: Int16Array): number {
  let count = 0;
  for (let position = 0; position < CELLS; position += 1) {
    if (grid[position] !== EMPTY) count += 1;
  }
  return count;
}

function rubbleCount(grid: Int16Array): number {
  let count = 0;
  for (let position = 0; position < CELLS; position += 1) {
    if (grid[position] === RUBBLE) count += 1;
  }
  return count;
}

/** Legal moves in the production order: hand order, then row, then column.
 *  A move is packed as handIndex * 64 + row * 8 + column. */
function enumerateMoves(state: SimState, config: VariantConfig): number[] {
  const shapes = CATALOGS[config.catalog].shapes;
  const moves: number[] = [];
  for (let handIndex = 0; handIndex < state.hand.length; handIndex += 1) {
    const shape = shapes[state.hand[handIndex].shape];
    for (let row = 0; row < BOARD; row += 1) {
      for (let column = 0; column < BOARD; column += 1) {
        if (fits(state.grid, shape, row, column)) {
          moves.push(handIndex * CELLS + row * BOARD + column);
        }
      }
    }
  }
  return moves;
}

/** Lines a move would complete, without running the whole turn. */
function linesCompleted(state: SimState, config: VariantConfig, move: number): number {
  const shape = CATALOGS[config.catalog].shapes[state.hand[move >> 6].shape];
  const row = (move >> 3) & 7;
  const column = move & 7;
  const grid = state.grid;
  let lines = 0;
  for (let r = row; r < row + shape.height; r += 1) {
    let filled = 0;
    for (let c = 0; c < BOARD; c += 1) {
      if (grid[r * BOARD + c] !== EMPTY) filled += 1;
    }
    for (let i = 0; i < shape.n; i += 1) {
      if (row + shape.dr[i] === r) filled += 1;
    }
    if (filled === BOARD) lines += 1;
  }
  for (let c = column; c < column + shape.width; c += 1) {
    let filled = 0;
    for (let r = 0; r < BOARD; r += 1) {
      if (grid[r * BOARD + c] !== EMPTY) filled += 1;
    }
    for (let i = 0; i < shape.n; i += 1) {
      if (column + shape.dc[i] === c) filled += 1;
    }
    if (filled === BOARD) lines += 1;
  }
  return lines;
}

const SCORE_LENGTH = 7;

const PLANNER = {
  gameOver: 1_000_000,
  explosion: 500,
  line: 40,
  defuse: 30,
  emptyCell: 1,
  deadEnd: 4,
  transition: 1.2,
  mobility: 0.6,
  fusePressure: 12,
} as const;

const rowEmpty = new Int8Array(BOARD);
const columnEmpty = new Int8Array(BOARD);

/** Hand-tuned board value for the planner. Higher is better. It rewards open,
 *  compact space and penalises live pieces that are far from being defused
 *  relative to the time they have left. */
function plannerValue(state: SimState, config: VariantConfig): number {
  const grid = state.grid;
  rowEmpty.fill(0);
  columnEmpty.fill(0);
  let empty = 0;
  let deadEnds = 0;
  let transitions = 0;
  let mobility = 0;
  for (let position = 0; position < CELLS; position += 1) {
    const row = position >> 3;
    const column = position & 7;
    const isEmpty = grid[position] === EMPTY;
    if (column < BOARD - 1 && isEmpty !== (grid[position + 1] === EMPTY)) transitions += 1;
    if (row < BOARD - 1 && isEmpty !== (grid[position + BOARD] === EMPTY)) transitions += 1;
    if (!isEmpty) continue;
    empty += 1;
    rowEmpty[row] += 1;
    columnEmpty[column] += 1;
    const right = column < BOARD - 1 && grid[position + 1] === EMPTY;
    const down = row < BOARD - 1 && grid[position + BOARD] === EMPTY;
    let openNeighbours = (right ? 1 : 0) + (down ? 1 : 0);
    if (column > 0 && grid[position - 1] === EMPTY) openNeighbours += 1;
    if (row > 0 && grid[position - BOARD] === EMPTY) openNeighbours += 1;
    if (openNeighbours === 0) deadEnds += 2;
    else if (openNeighbours === 1) deadEnds += 1;
    // Room for a 2x2 square and for four-long lines starting here.
    if (right && down && grid[position + BOARD + 1] === EMPTY) mobility += 1;
    if (
      column <= BOARD - 4 &&
      right &&
      grid[position + 2] === EMPTY &&
      grid[position + 3] === EMPTY
    ) {
      mobility += 1;
    }
    if (
      row <= BOARD - 4 &&
      down &&
      grid[position + 2 * BOARD] === EMPTY &&
      grid[position + 3 * BOARD] === EMPTY
    ) {
      mobility += 1;
    }
  }

  // Fuse pressure: cells still to fill before each live piece is defused,
  // divided by the turns it has left.
  let pressure = 0;
  for (let i = 0; i < state.timerIds.length; i += 1) {
    const id = state.timerIds[i];
    let cost: number;
    if (config.defuseRule === "coreCell") {
      const core = state.timerCore[i];
      cost = Math.min(rowEmpty[core >> 3], columnEmpty[core & 7]);
    } else {
      let rowMask = 0;
      let columnMask = 0;
      let cheapest = Infinity;
      for (let position = 0; position < CELLS; position += 1) {
        if (grid[position] !== id) continue;
        rowMask |= 1 << (position >> 3);
        columnMask |= 1 << (position & 7);
        cheapest = Math.min(cheapest, rowEmpty[position >> 3], columnEmpty[position & 7]);
      }
      if (config.defuseRule === "anyCell") {
        cost = cheapest;
      } else {
        // Whole piece: complete all of its rows, or all of its columns.
        let viaRows = 0;
        let viaColumns = 0;
        for (let k = 0; k < BOARD; k += 1) {
          if ((rowMask >> k) & 1) viaRows += rowEmpty[k];
          if ((columnMask >> k) & 1) viaColumns += columnEmpty[k];
        }
        cost = Math.min(viaRows, viaColumns);
      }
    }
    pressure += cost / Math.max(1, state.timerRemaining[i]);
  }

  return (
    PLANNER.emptyCell * empty -
    PLANNER.deadEnd * deadEnds -
    PLANNER.transition * transitions +
    PLANNER.mobility * mobility -
    PLANNER.fusePressure * pressure
  );
}

/** Plays `state` until game over or `maxTurns`, adding to `counters`. */
function play(
  start: SimState,
  config: VariantConfig,
  strategy: Strategy,
  playerRngIn: number,
  maxTurns: number,
  counters: Counters,
): { state: SimState; playerRng: number } {
  const shapes = CATALOGS[config.catalog].shapes;
  const out = createStepOut();
  const scratch = createStepOut();
  let state = start;
  let playerRng = playerRngIn;

  while (!state.over && state.turn < maxTurns) {
    if (strategy === "survivalRecovery") {
      const timersBefore = state.timerIds.length;
      if (state.timerRemaining.includes(1) && canDefuse(state)) state = applyDefuse(state);
      let lowTimers = 0;
      for (const remaining of state.timerRemaining) {
        if (remaining <= 2) lowTimers += 1;
      }
      if (timersBefore > 0 && lowTimers >= 2 && canFreeze(state)) state = applyFreeze(state);
    }

    const moves = enumerateMoves(state, config);
    if (moves.length === 0) break;
    const fuseAtOne = state.timerRemaining.includes(1);
    let everyMoveExplodes = fuseAtOne;
    let chosen: number;

    if (strategy === "randomLegal" || strategy === "greedyClear") {
      if (fuseAtOne) {
        for (const move of moves) {
          step(state, config, move >> 6, (move >> 3) & 7, move & 7, scratch);
          if (scratch.explosions === 0) {
            everyMoveExplodes = false;
            break;
          }
        }
      }
      let pool = moves;
      if (strategy === "greedyClear") {
        const lines = moves.map((move) => linesCompleted(state, config, move));
        const bestLines = Math.max(...lines);
        let smallest = Infinity;
        moves.forEach((move, index) => {
          if (lines[index] === bestLines) {
            smallest = Math.min(smallest, shapes[state.hand[move >> 6].shape].n);
          }
        });
        pool = moves.filter(
          (move, index) =>
            lines[index] === bestLines && shapes[state.hand[move >> 6].shape].n === smallest,
        );
      }
      const pick = nextInt(playerRng, pool.length);
      playerRng = pick.nextState;
      chosen = pool[pick.value];
    } else if (strategy === "planner") {
      let bestValue = -Infinity;
      let bestMoves: number[] = [];
      for (const move of moves) {
        const next = step(state, config, move >> 6, (move >> 3) & 7, move & 7, scratch);
        if (scratch.explosions === 0) everyMoveExplodes = false;
        const value =
          plannerValue(next, config) +
          PLANNER.line * scratch.lines +
          PLANNER.defuse * scratch.defuses -
          PLANNER.explosion * scratch.explosions -
          (next.over ? PLANNER.gameOver : 0);
        if (value > bestValue) {
          bestValue = value;
          bestMoves = [move];
        } else if (value === bestValue) {
          bestMoves.push(move);
        }
      }
      const pick = nextInt(playerRng, bestMoves.length);
      playerRng = pick.nextState;
      chosen = bestMoves[pick.value];
    } else {
      // Survival: lexicographic preference, identical to the V1 harness.
      const best = new Array<number>(SCORE_LENGTH).fill(-Infinity);
      const current = new Array<number>(SCORE_LENGTH).fill(0);
      let bestMoves: number[] = [];
      for (const move of moves) {
        const next = step(state, config, move >> 6, (move >> 3) & 7, move & 7, scratch);
        if (scratch.explosions === 0) everyMoveExplodes = false;
        let critical = 0;
        for (const remaining of next.timerRemaining) {
          if (remaining <= 2) critical += 1;
        }
        current[0] = next.over ? 0 : 1;
        current[1] = -scratch.explosions;
        current[2] = scratch.rescuesAt1;
        current[3] = scratch.urgency;
        current[4] = scratch.lines;
        current[5] = -critical;
        current[6] = -occupancy(next.grid);
        let comparison = 0;
        for (let i = 0; i < SCORE_LENGTH; i += 1) {
          if (current[i] !== best[i]) {
            comparison = current[i] - best[i];
            break;
          }
        }
        if (comparison > 0) {
          for (let i = 0; i < SCORE_LENGTH; i += 1) best[i] = current[i];
          bestMoves = [move];
        } else if (comparison === 0) {
          bestMoves.push(move);
        }
      }
      const pick = nextInt(playerRng, bestMoves.length);
      playerRng = pick.nextState;
      chosen = bestMoves[pick.value];
    }

    if (fuseAtOne) {
      counters.fuseAtOneTurns += 1;
      if (everyMoveExplodes) counters.unsavableTurns += 1;
    }

    state = step(state, config, chosen >> 6, (chosen >> 3) & 7, chosen & 7, out);
    if (out.explosions > 0 && counters.firstExplosionTurn === null) {
      counters.firstExplosionTurn = state.turn;
    }
    counters.naturalDefuses += out.defuses;
    counters.rescuesAt1 += out.rescuesAt1;
    counters.savesAt2OrLess += out.savesAt2OrLess;
    counters.rubbleCreated += out.rubbleCreated;
    counters.blastRubbleRemoved += out.blastRemoved;
    counters.activeTimerSamples += state.timerIds.length;
    if (out.livePlaced) counters.livePiecesPlaced += 1;
    if (out.refilled) {
      counters.hands += 1;
      if (out.refillDuplicate) counters.duplicateHands += 1;
      if (out.refillLiveShort) counters.liveShortHands += 1;
    }
    counters.endedOnDeadRefill = state.over && out.refilled;
  }

  return { state, playerRng };
}

export function simulateVariantRun(
  config: VariantConfig,
  strategy: Strategy,
  seed: string,
  maxTurns = 500,
): VariantRun {
  const initial = createInitialState(config, seed);
  const counters = createCounters();
  counters.hands = 1;
  if (initial.duplicate) counters.duplicateHands = 1;
  if (initial.liveShort) counters.liveShortHands = 1;

  const main = play(
    initial.state,
    config,
    strategy,
    createInitialRngState(`player:${seed}`),
    maxTurns,
    counters,
  );
  const state = main.state;
  const censored = !state.over && state.turn >= maxTurns;

  let secondChanceExtension: number | null = null;
  let secondChanceExtensionCensored = false;
  if (state.over) {
    const revived = applySecondChance(state, config);
    const extended = play(
      revived,
      config,
      strategy,
      main.playerRng,
      state.turn + SECOND_CHANCE_EXTENSION_CAP,
      createCounters(),
    );
    secondChanceExtension = extended.state.turn - state.turn;
    secondChanceExtensionCensored = !extended.state.over;
  }

  return {
    seed,
    turns: state.turn,
    score: state.score,
    linesCleared: state.linesCleared,
    explosions: state.explosions,
    censored,
    endedOnDeadRefill: state.over && counters.endedOnDeadRefill,
    firstExplosionTurn: counters.firstExplosionTurn,
    fuseAtOneTurns: counters.fuseAtOneTurns,
    unsavableTurns: counters.unsavableTurns,
    naturalDefuses: counters.naturalDefuses,
    rescuesAt1: counters.rescuesAt1,
    savesAt2OrLess: counters.savesAt2OrLess,
    livePiecesPlaced: counters.livePiecesPlaced,
    activeTimerSamples: counters.activeTimerSamples,
    rubbleCreated: counters.rubbleCreated,
    blastRubbleRemoved: counters.blastRubbleRemoved,
    bestComboStrict: state.bestStrict,
    bestComboWindow: state.bestWindow,
    hands: counters.hands,
    duplicateHands: counters.duplicateHands,
    liveShortHands: counters.liveShortHands,
    finalOccupancy: occupancy(state.grid),
    finalRubble: rubbleCount(state.grid),
    freezeUses: state.freezeUses,
    defuseUses: state.defuseUses,
    secondChanceExtension,
    secondChanceExtensionCensored,
  };
}

export type Quartiles = { p25: number; median: number; p75: number; p90: number };

export type VariantSummary = {
  variant: string;
  strategy: Strategy;
  runs: number;
  maxTurns: number;
  censoredPercent: number;
  turns: Quartiles;
  score: Quartiles;
  bestComboStrict: Quartiles;
  bestComboWindow: Quartiles;
  finalOccupancy: Quartiles;
  finalRubble: Quartiles;
  secondChanceExtension: Quartiles | null;
  secondChanceExtensionCensoredPercent: number;
  /** Median turn of the first explosion. Runs with no explosion count as
   *  later than any turn, so null means most runs never had one. */
  firstExplosionMedianTurn: number | null;
  runsWithoutExplosionPercent: number;
  runsWithExplosionByTurn10Percent: number;
  runsWithExplosionByTurn20Percent: number;
  linesPer100Turns: number;
  explosionsPer100Turns: number;
  naturalDefusesPer100Turns: number;
  rescuesAt1Per100Turns: number;
  savesAt2OrLessPer100Turns: number;
  rubbleCreatedPer100Turns: number;
  blastRubbleRemovedPer100Turns: number;
  /** Share of all turns in which no legal move avoided an explosion. */
  unsavableTurnPercent: number;
  /** Share of turns that began with a fuse at 1. */
  fuseAtOneTurnPercent: number;
  /** Of turns that began with a fuse at 1, the share with no saving move. */
  unsavableGivenFuseAtOnePercent: number;
  /** Of fuses that ended (defused or exploded), the share that exploded. */
  fusesEndingInExplosionPercent: number;
  livePiecePercent: number;
  averageActiveFuses: number;
  deadRefillEndPercent: number;
  duplicateHandPercent: number;
  liveShortHandPercent: number;
  freezeUsesPerRun: number;
  defuseUsesPerRun: number;
};

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function percentile(values: readonly number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return round(sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower));
}

function quartiles(values: readonly number[]): Quartiles {
  return {
    p25: percentile(values, 0.25),
    median: percentile(values, 0.5),
    p75: percentile(values, 0.75),
    p90: percentile(values, 0.9),
  };
}

function percent(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : round((numerator / denominator) * 100);
}

function sum(runs: readonly VariantRun[], pick: (run: VariantRun) => number): number {
  let total = 0;
  for (const run of runs) total += pick(run);
  return total;
}

export function summarizeVariantRuns(
  variant: string,
  strategy: Strategy,
  maxTurns: number,
  runs: readonly VariantRun[],
): VariantSummary {
  if (runs.length === 0) throw new Error("Cannot summarize an empty population");
  const turns = sum(runs, (run) => run.turns);
  const explosions = sum(runs, (run) => run.explosions);
  const defuses = sum(runs, (run) => run.naturalDefuses);
  const fuseAtOne = sum(runs, (run) => run.fuseAtOneTurns);
  const unsavable = sum(runs, (run) => run.unsavableTurns);
  const hands = sum(runs, (run) => run.hands);
  const ended = runs.filter((run) => !run.censored);
  const extensions = runs
    .map((run) => run.secondChanceExtension)
    .filter((value): value is number => value !== null);

  const firstExplosions = runs
    .map((run) => run.firstExplosionTurn ?? Number.POSITIVE_INFINITY)
    .sort((a, b) => a - b);
  const middleLow = firstExplosions[Math.floor((firstExplosions.length - 1) / 2)];
  const middleHigh = firstExplosions[Math.ceil((firstExplosions.length - 1) / 2)];
  const firstExplosionMedian = (middleLow + middleHigh) / 2;

  return {
    variant,
    strategy,
    runs: runs.length,
    maxTurns,
    censoredPercent: percent(runs.length - ended.length, runs.length),
    turns: quartiles(runs.map((run) => run.turns)),
    score: quartiles(runs.map((run) => run.score)),
    bestComboStrict: quartiles(runs.map((run) => run.bestComboStrict)),
    bestComboWindow: quartiles(runs.map((run) => run.bestComboWindow)),
    finalOccupancy: quartiles(runs.map((run) => run.finalOccupancy)),
    finalRubble: quartiles(runs.map((run) => run.finalRubble)),
    secondChanceExtension: extensions.length === 0 ? null : quartiles(extensions),
    secondChanceExtensionCensoredPercent: percent(
      runs.filter((run) => run.secondChanceExtensionCensored).length,
      extensions.length,
    ),
    firstExplosionMedianTurn: Number.isFinite(firstExplosionMedian) ? firstExplosionMedian : null,
    runsWithoutExplosionPercent: percent(
      runs.filter((run) => run.firstExplosionTurn === null).length,
      runs.length,
    ),
    runsWithExplosionByTurn10Percent: percent(
      runs.filter((run) => run.firstExplosionTurn !== null && run.firstExplosionTurn <= 10).length,
      runs.length,
    ),
    runsWithExplosionByTurn20Percent: percent(
      runs.filter((run) => run.firstExplosionTurn !== null && run.firstExplosionTurn <= 20).length,
      runs.length,
    ),
    linesPer100Turns: percent(
      sum(runs, (run) => run.linesCleared),
      turns,
    ),
    explosionsPer100Turns: percent(explosions, turns),
    naturalDefusesPer100Turns: percent(defuses, turns),
    rescuesAt1Per100Turns: percent(
      sum(runs, (run) => run.rescuesAt1),
      turns,
    ),
    savesAt2OrLessPer100Turns: percent(
      sum(runs, (run) => run.savesAt2OrLess),
      turns,
    ),
    rubbleCreatedPer100Turns: percent(
      sum(runs, (run) => run.rubbleCreated),
      turns,
    ),
    blastRubbleRemovedPer100Turns: percent(
      sum(runs, (run) => run.blastRubbleRemoved),
      turns,
    ),
    unsavableTurnPercent: percent(unsavable, turns),
    fuseAtOneTurnPercent: percent(fuseAtOne, turns),
    unsavableGivenFuseAtOnePercent: percent(unsavable, fuseAtOne),
    fusesEndingInExplosionPercent: percent(explosions, explosions + defuses),
    livePiecePercent: percent(
      sum(runs, (run) => run.livePiecesPlaced),
      turns,
    ),
    averageActiveFuses: round(sum(runs, (run) => run.activeTimerSamples) / Math.max(1, turns)),
    deadRefillEndPercent: percent(
      ended.filter((run) => run.endedOnDeadRefill).length,
      ended.length,
    ),
    duplicateHandPercent: percent(
      sum(runs, (run) => run.duplicateHands),
      hands,
    ),
    liveShortHandPercent: percent(
      sum(runs, (run) => run.liveShortHands),
      hands,
    ),
    freezeUsesPerRun: round(sum(runs, (run) => run.freezeUses) / runs.length),
    defuseUsesPerRun: round(sum(runs, (run) => run.defuseUses) / runs.length),
  };
}

/** Same seed naming as the V1 harness, so populations are comparable. */
export function seedFor(index: number): string {
  return `b10-${index.toString().padStart(5, "0")}`;
}

export function simulateVariantPopulation(
  config: VariantConfig,
  strategy: Strategy,
  runCount: number,
  maxTurns = 500,
): VariantSummary {
  const runs: VariantRun[] = [];
  for (let index = 0; index < runCount; index += 1) {
    runs.push(simulateVariantRun(config, strategy, seedFor(index), maxTurns));
  }
  return summarizeVariantRuns(config.id, strategy, maxTurns, runs);
}
