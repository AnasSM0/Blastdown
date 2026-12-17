/**
 * Simulation-only rules engine with switchable rule variants (BD3-007).
 *
 * This file is NOT imported by the app. It is a compact re-implementation of
 * the turn rules in `src/domain/game.ts` so that thousands of long runs can be
 * simulated quickly, plus the proposed rule switches from
 * `docs/proposals/commercial-blueprint-2026-11/02-game-design.md`.
 *
 * With `LIVELY` (variants.ts) it must reproduce the production engine exactly, seed
 * for seed. `__tests__/tooling/variantSimulation.test.ts` and the `--parity`
 * mode of `compareVariants.ts` assert that.
 */
import {
  COMBO_MULTIPLIER_CAP,
  COMBO_MULTIPLIER_STEP,
  DEFUSE_BONUS_BASE,
  DEFUSE_BONUS_PER_REMAINING_TURN,
  EXPLOSION_ADJACENT_RUBBLE_MAX_PER_PIECE,
  EXPLOSION_ADJACENT_RUBBLE_MAX_PER_TURN,
  EXPLOSION_SCORE_PENALTY,
  FREEZE_PLACEMENTS,
  HAND_CATEGORY_WEIGHTS,
  HAND_SIZE,
  LINE_CLEAR_SCORE,
  MAX_REWARDED_DEFUSES_PER_RUN,
  MAX_REWARDED_FREEZES_PER_RUN,
  MULTI_LINE_MULTIPLIERS,
  PIECE_COLOR_IDS,
  PLACEMENT_SCORE_PER_CELL,
  REVIVE_TIMER_BONUS,
  REVIVE_TIMER_CAP,
  TIMED_COUNTDOWN_TIERS,
} from "../../../src/config/balance";
import { createInitialRngState, nextInt, nextRandom } from "../../../src/domain/seededRandom";
import { SHAPE_CATALOG, type ShapeCategory } from "../../../src/domain/shapes";

export const BOARD = 8;
export const CELLS = BOARD * BOARD;
export const EMPTY = 0;
export const RUBBLE = -1;
export const NORMAL = -2;

export type CountdownTier = { minTurn: number; countdown: number };

/** Live pieces per dealt hand, keyed by the turn on which the hand starts.
 *  Sorted descending by `minTurn`, like the countdown tiers. */
export type LiveRampTier = { minTurn: number; live: number; extraChance: number };

export type CatalogId = "v1" | "extended";

/** What it takes to defuse a live piece.
 *  "whole": every cell of the piece must be cleared (today).
 *  "anyCell": clearing any one of its cells defuses it.
 *  "coreCell": the fuse sits on one cell; clearing that cell defuses it.
 *  Under the last two, cells left on the board become ordinary blocks. */
export type DefuseRule = "whole" | "anyCell" | "coreCell";

export type VariantConfig = {
  id: string;
  label: string;
  /** "all": every placed piece is timed (today). "selective": only pieces
   *  flagged live at deal time carry a fuse. */
  fuseMode: "all" | "selective";
  countdownTiers: readonly CountdownTier[];
  liveRamp: readonly LiveRampTier[];
  /** Pieces with fewer cells are never live (selective mode only). */
  liveMinCells: number;
  defuseRule: DefuseRule;
  /** Defusing a live piece by a clear removes rubble orthogonally adjacent
   *  to the cells of it that the clear removed. */
  defuseBlast: boolean;
  /** No duplicate shapes in a hand, refills redrawn until one piece fits,
   *  small/medium shapes only for the first two hands. */
  fairDeal: boolean;
  /** Combo breaks after this many consecutive non-clearing placements.
   *  1 is today's rule. Only affects score. */
  comboWindow: number;
  catalog: CatalogId;
};

export const TODAY_CONFIG: VariantConfig = {
  id: "today",
  label: "Before V2 (V1 rules)",
  fuseMode: "all",
  countdownTiers: TIMED_COUNTDOWN_TIERS,
  liveRamp: [],
  liveMinCells: 1,
  defuseRule: "whole",
  defuseBlast: false,
  fairDeal: false,
  comboWindow: 1,
  catalog: "v1",
};

/** Window used for the shadow combo metric when the rule in force is strict. */
export const SHADOW_COMBO_WINDOW = 3;
const FAIR_DUPLICATE_RETRIES = 10;
const FAIR_FIT_RETRIES = 20;
const GENTLE_OPENING_HANDS = 2;
const GENTLE_CATEGORIES: readonly ShapeCategory[] = ["small", "medium"];
const ALL_CATEGORIES = Object.keys(HAND_CATEGORY_WEIGHTS) as ShapeCategory[];

export type SimShape = {
  id: string;
  category: ShapeCategory;
  weight: number;
  n: number;
  dr: number[];
  dc: number[];
  height: number;
  width: number;
};

type RawShape = {
  id: string;
  category: ShapeCategory;
  weight: number;
  cells: readonly (readonly [number, number])[];
};

/** Proposed catalog additions (02-game-design.md §3): the three missing
 *  rotations of the T and the large L, the S/Z pair and the 2x3 / 3x2
 *  rectangles. 3x3 and five-long lines are held back, as the proposal says. */
const EXTENDED_SHAPES: readonly RawShape[] = [
  {
    id: "tUp",
    category: "large",
    weight: 1,
    cells: [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
  },
  {
    id: "tLeft",
    category: "large",
    weight: 1,
    cells: [
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: "tRight",
    category: "large",
    weight: 1,
    cells: [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 0],
    ],
  },
  {
    id: "lLarge90",
    category: "large",
    weight: 1,
    cells: [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
    ],
  },
  {
    id: "lLarge180",
    category: "large",
    weight: 1,
    cells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: "lLarge270",
    category: "large",
    weight: 1,
    cells: [
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
  },
  {
    id: "sShape",
    category: "large",
    weight: 1,
    cells: [
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
    ],
  },
  {
    id: "zShape",
    category: "large",
    weight: 1,
    cells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
  },
  {
    id: "rect2x3",
    category: "large",
    weight: 1,
    cells: [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
  },
  {
    id: "rect3x2",
    category: "large",
    weight: 1,
    cells: [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
    ],
  },
];

function toSimShape(raw: RawShape): SimShape {
  const dr = raw.cells.map((cell) => cell[0]);
  const dc = raw.cells.map((cell) => cell[1]);
  return {
    id: raw.id,
    category: raw.category,
    weight: raw.weight,
    n: raw.cells.length,
    dr,
    dc,
    height: Math.max(...dr) + 1,
    width: Math.max(...dc) + 1,
  };
}

export type Catalog = {
  shapes: readonly SimShape[];
  /** Shape indices per category, in catalog order. */
  byCategory: Record<ShapeCategory, number[]>;
};

function buildCatalog(raw: readonly RawShape[]): Catalog {
  const shapes = raw.map(toSimShape);
  const byCategory: Record<ShapeCategory, number[]> = { small: [], medium: [], large: [] };
  shapes.forEach((shape, index) => byCategory[shape.category].push(index));
  return { shapes, byCategory };
}

const V1_RAW: readonly RawShape[] = SHAPE_CATALOG.map((shape) => ({
  id: shape.id,
  category: shape.category,
  weight: shape.weight,
  cells: shape.cells.map((cell) => [cell.row, cell.column] as const),
}));

export const CATALOGS: Record<CatalogId, Catalog> = {
  v1: buildCatalog(V1_RAW),
  extended: buildCatalog([...V1_RAW, ...EXTENDED_SHAPES]),
};

export type HandSlot = { shape: number; live: boolean };

export type SimState = {
  /** 0 empty, -1 rubble, -2 normal, >0 id of the live piece (its placement turn). */
  grid: Int16Array;
  /** Parallel arrays in placement order. */
  timerIds: number[];
  timerRemaining: number[];
  timerCells: number[];
  /** Board position of each live piece's fuse cell (its first shape cell). */
  timerCore: number[];
  hand: HandSlot[];
  rng: number;
  turn: number;
  score: number;
  /** Combo under today's rule (any non-clearing placement breaks it). */
  comboStrict: number;
  bestStrict: number;
  /** Combo under the window rule. */
  comboWindow: number;
  sinceClear: number;
  bestWindow: number;
  linesCleared: number;
  explosions: number;
  freezeLeft: number;
  freezeUses: number;
  defuseUses: number;
  handRefills: number;
  over: boolean;
};

export type StepOut = {
  lines: number;
  explosions: number;
  rubbleCreated: number;
  defuses: number;
  rescuesAt1: number;
  savesAt2OrLess: number;
  urgency: number;
  blastRemoved: number;
  livePlaced: boolean;
  refilled: boolean;
  refillDuplicate: boolean;
  refillLiveShort: boolean;
};

export function createStepOut(): StepOut {
  return {
    lines: 0,
    explosions: 0,
    rubbleCreated: 0,
    defuses: 0,
    rescuesAt1: 0,
    savesAt2OrLess: 0,
    urgency: 0,
    blastRemoved: 0,
    livePlaced: false,
    refilled: false,
    refillDuplicate: false,
    refillLiveShort: false,
  };
}

function countdownFor(config: VariantConfig, turn: number): number {
  const tiers = config.countdownTiers;
  for (const tier of tiers) {
    if (turn >= tier.minTurn) return tier.countdown;
  }
  return tiers[tiers.length - 1].countdown;
}

export function fits(grid: Int16Array, shape: SimShape, row: number, column: number): boolean {
  if (row + shape.height > BOARD || column + shape.width > BOARD) return false;
  for (let i = 0; i < shape.n; i += 1) {
    if (grid[(row + shape.dr[i]) * BOARD + column + shape.dc[i]] !== EMPTY) return false;
  }
  return true;
}

export function fitsAnywhere(grid: Int16Array, shape: SimShape): boolean {
  for (let row = 0; row + shape.height <= BOARD; row += 1) {
    for (let column = 0; column + shape.width <= BOARD; column += 1) {
      if (fits(grid, shape, row, column)) return true;
    }
  }
  return false;
}

function anyHandPieceFits(grid: Int16Array, catalog: Catalog, hand: readonly HandSlot[]): boolean {
  for (const slot of hand) {
    if (fitsAnywhere(grid, catalog.shapes[slot.shape])) return true;
  }
  return false;
}

type Deal = {
  hand: HandSlot[];
  rng: number;
  duplicate: boolean;
  liveShort: boolean;
};

/** Mirrors `generateHand` draw for draw when no variant switch is on. */
function dealHand(
  config: VariantConfig,
  rngIn: number,
  grid: Int16Array | null,
  nextTurn: number,
  refillIndex: number,
  forceFit: boolean,
): Deal {
  const catalog = CATALOGS[config.catalog];
  const categories =
    config.fairDeal && refillIndex < GENTLE_OPENING_HANDS ? GENTLE_CATEGORIES : ALL_CATEGORIES;
  const categoryTotal = categories.reduce((sum, item) => sum + HAND_CATEGORY_WEIGHTS[item], 0);
  const needFit = grid !== null && (config.fairDeal || forceFit);
  const attempts = needFit ? 1 + FAIR_FIT_RETRIES : 1;
  let rng = rngIn;
  let picked: number[] = [];

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    picked = [];
    for (let i = 0; i < HAND_SIZE; i += 1) {
      let shapeIndex = 0;
      let tries = 0;
      do {
        const categoryRoll = nextRandom(rng);
        rng = categoryRoll.nextState;
        let threshold = categoryRoll.value * categoryTotal;
        let category = categories[categories.length - 1];
        for (const item of categories) {
          threshold -= HAND_CATEGORY_WEIGHTS[item];
          if (threshold <= 0) {
            category = item;
            break;
          }
        }

        const pool = catalog.byCategory[category];
        const shapeTotal = pool.reduce((sum, index) => sum + catalog.shapes[index].weight, 0);
        const shapeRoll = nextRandom(rng);
        rng = shapeRoll.nextState;
        threshold = shapeRoll.value * shapeTotal;
        shapeIndex = pool[pool.length - 1];
        for (const index of pool) {
          threshold -= catalog.shapes[index].weight;
          if (threshold <= 0) {
            shapeIndex = index;
            break;
          }
        }
        tries += 1;
      } while (config.fairDeal && picked.includes(shapeIndex) && tries < FAIR_DUPLICATE_RETRIES);

      // Colour does not affect the rules but the draw is part of the stream.
      rng = nextInt(rng, PIECE_COLOR_IDS.length).nextState;
      picked.push(shapeIndex);
    }
    if (!needFit || picked.some((index) => fitsAnywhere(grid, catalog.shapes[index]))) break;
  }

  const hand: HandSlot[] = picked.map((shape) => ({ shape, live: config.fuseMode === "all" }));
  let liveShort = false;
  if (config.fuseMode === "selective") {
    const tier = config.liveRamp.find((entry) => nextTurn >= entry.minTurn);
    let wanted = tier ? tier.live : 0;
    if (tier && tier.extraChance > 0) {
      const roll = nextRandom(rng);
      rng = roll.nextState;
      if (roll.value < tier.extraChance) wanted += 1;
    }
    const eligible: number[] = [];
    hand.forEach((slot, index) => {
      if (catalog.shapes[slot.shape].n >= config.liveMinCells) eligible.push(index);
    });
    liveShort = eligible.length < wanted;
    const count = Math.min(wanted, eligible.length);
    for (let i = 0; i < count; i += 1) {
      const pick = nextInt(rng, eligible.length);
      rng = pick.nextState;
      hand[eligible.splice(pick.value, 1)[0]].live = true;
    }
  }

  return { hand, rng, duplicate: new Set(picked).size < picked.length, liveShort };
}

export type InitialDeal = { state: SimState; duplicate: boolean; liveShort: boolean };

export function createInitialState(config: VariantConfig, seed: string): InitialDeal {
  const deal = dealHand(config, createInitialRngState(seed), null, 1, 0, false);
  return {
    state: {
      grid: new Int16Array(CELLS),
      timerIds: [],
      timerRemaining: [],
      timerCells: [],
      timerCore: [],
      hand: deal.hand,
      rng: deal.rng,
      turn: 0,
      score: 0,
      comboStrict: 0,
      bestStrict: 0,
      comboWindow: 0,
      sinceClear: 0,
      bestWindow: 0,
      linesCleared: 0,
      explosions: 0,
      freezeLeft: 0,
      freezeUses: 0,
      defuseUses: 0,
      handRefills: 1,
      over: false,
    },
    duplicate: deal.duplicate,
    liveShort: deal.liveShort,
  };
}

function multiLineMultiplier(lines: number): number {
  for (const tier of MULTI_LINE_MULTIPLIERS) {
    if (lines >= tier.minLines) return tier.multiplier;
  }
  return 0;
}

const NEIGHBOUR_ROW = [-1, 1, 0, 0];
const NEIGHBOUR_COLUMN = [0, 0, -1, 1];

/** Applies one legal placement. The caller guarantees the move is legal.
 *  Order of operations follows `placePiece` in `src/domain/game.ts`. */
export function step(
  previous: SimState,
  config: VariantConfig,
  handIndex: number,
  row: number,
  column: number,
  out: StepOut,
): SimState {
  const catalog = CATALOGS[config.catalog];
  const slot = previous.hand[handIndex];
  const shape = catalog.shapes[slot.shape];
  const grid = previous.grid.slice();
  const turn = previous.turn + 1;
  const live = config.fuseMode === "all" || slot.live;
  const mark = live ? turn : NORMAL;
  for (let i = 0; i < shape.n; i += 1) {
    grid[(row + shape.dr[i]) * BOARD + column + shape.dc[i]] = mark;
  }

  const timerIds = previous.timerIds.slice();
  const timerRemaining = previous.timerRemaining.slice();
  const timerCells = previous.timerCells.slice();
  const timerCore = previous.timerCore.slice();
  if (live) {
    timerIds.push(turn);
    timerRemaining.push(countdownFor(config, turn));
    timerCells.push(shape.n);
    timerCore.push((row + shape.dr[0]) * BOARD + column + shape.dc[0]);
  }

  out.lines = 0;
  out.explosions = 0;
  out.rubbleCreated = 0;
  out.defuses = 0;
  out.rescuesAt1 = 0;
  out.savesAt2OrLess = 0;
  out.urgency = 0;
  out.blastRemoved = 0;
  out.livePlaced = live;
  out.refilled = false;
  out.refillDuplicate = false;
  out.refillLiveShort = false;

  // Completed rows and columns.
  let rowMask = 0;
  let columnMask = 0;
  let lines = 0;
  for (let r = 0; r < BOARD; r += 1) {
    let full = true;
    for (let c = 0; c < BOARD; c += 1) {
      if (grid[r * BOARD + c] === EMPTY) {
        full = false;
        break;
      }
    }
    if (full) {
      rowMask |= 1 << r;
      lines += 1;
    }
  }
  for (let c = 0; c < BOARD; c += 1) {
    let full = true;
    for (let r = 0; r < BOARD; r += 1) {
      if (grid[r * BOARD + c] === EMPTY) {
        full = false;
        break;
      }
    }
    if (full) {
      columnMask |= 1 << c;
      lines += 1;
    }
  }
  out.lines = lines;

  // Clear, then defuse every live piece the clear has satisfied (under today's
  // rule: no cells left). This happens before the timer decrement, so a piece
  // at 1 can be saved this turn.
  let defuseBonus = 0;
  if (lines > 0) {
    const rule = config.defuseRule;
    const clearedLive: number[] = [];
    const partiallyDefused: number[] = [];
    for (let position = 0; position < CELLS; position += 1) {
      if (((rowMask >> (position >> 3)) & 1) === 0 && ((columnMask >> (position & 7)) & 1) === 0) {
        continue;
      }
      const value = grid[position];
      if (value > 0) {
        const index = timerIds.indexOf(value);
        timerCells[index] -= 1;
        if (rule === "anyCell" || (rule === "coreCell" && position === timerCore[index])) {
          partiallyDefused.push(value);
        }
        if (config.defuseBlast) clearedLive.push(position, value);
      }
      grid[position] = EMPTY;
    }

    const defusedIds: number[] = [];
    for (let i = 0; i < timerIds.length;) {
      if (timerCells[i] !== 0 && !partiallyDefused.includes(timerIds[i])) {
        i += 1;
        continue;
      }
      if (timerCells[i] !== 0) {
        // Defused with cells still on the board: they become ordinary blocks.
        for (let position = 0; position < CELLS; position += 1) {
          if (grid[position] === timerIds[i]) grid[position] = NORMAL;
        }
      }
      const remaining = timerRemaining[i];
      defuseBonus += DEFUSE_BONUS_BASE + DEFUSE_BONUS_PER_REMAINING_TURN * remaining;
      out.defuses += 1;
      if (remaining === 1) out.rescuesAt1 += 1;
      if (remaining <= 2) out.savesAt2OrLess += 1;
      out.urgency += Math.max(0, 8 - remaining);
      defusedIds.push(timerIds[i]);
      timerIds.splice(i, 1);
      timerRemaining.splice(i, 1);
      timerCells.splice(i, 1);
      timerCore.splice(i, 1);
    }

    if (config.defuseBlast && defusedIds.length > 0) {
      for (let k = 0; k < clearedLive.length; k += 2) {
        if (!defusedIds.includes(clearedLive[k + 1])) continue;
        const cellRow = clearedLive[k] >> 3;
        const cellColumn = clearedLive[k] & 7;
        for (let n = 0; n < 4; n += 1) {
          const r = cellRow + NEIGHBOUR_ROW[n];
          const c = cellColumn + NEIGHBOUR_COLUMN[n];
          if (r < 0 || r >= BOARD || c < 0 || c >= BOARD) continue;
          if (grid[r * BOARD + c] === RUBBLE) {
            grid[r * BOARD + c] = EMPTY;
            out.blastRemoved += 1;
          }
        }
      }
    }
  }

  // Timers tick, except the piece just placed. A freeze holds them instead.
  let freezeLeft = previous.freezeLeft;
  if (freezeLeft > 0) {
    freezeLeft -= 1;
  } else {
    for (let i = 0; i < timerIds.length; i += 1) {
      if (timerIds[i] !== turn) timerRemaining[i] -= 1;
    }
  }

  // Expired pieces explode, oldest first, as one non-recursive phase.
  let rng = previous.rng;
  let adjacentBudget = EXPLOSION_ADJACENT_RUBBLE_MAX_PER_TURN;
  let explosions = 0;
  for (let i = 0; i < timerIds.length;) {
    if (timerRemaining[i] > 0) {
      i += 1;
      continue;
    }
    const id = timerIds[i];
    const pieceCells: number[] = [];
    for (let position = 0; position < CELLS; position += 1) {
      if (grid[position] === id) {
        pieceCells.push(position);
        grid[position] = RUBBLE;
      }
    }
    const candidates: number[] = [];
    for (const position of pieceCells) {
      const cellRow = position >> 3;
      const cellColumn = position & 7;
      for (let n = 0; n < 4; n += 1) {
        const r = cellRow + NEIGHBOUR_ROW[n];
        const c = cellColumn + NEIGHBOUR_COLUMN[n];
        if (r < 0 || r >= BOARD || c < 0 || c >= BOARD) continue;
        const neighbour = r * BOARD + c;
        if (grid[neighbour] === EMPTY && !candidates.includes(neighbour)) {
          candidates.push(neighbour);
        }
      }
    }
    candidates.sort((a, b) => a - b);
    const pickCount = Math.min(
      EXPLOSION_ADJACENT_RUBBLE_MAX_PER_PIECE,
      adjacentBudget,
      candidates.length,
    );
    for (let k = 0; k < pickCount; k += 1) {
      const pick = nextInt(rng, candidates.length);
      rng = pick.nextState;
      grid[candidates.splice(pick.value, 1)[0]] = RUBBLE;
    }
    adjacentBudget -= pickCount;
    out.rubbleCreated += pieceCells.length + pickCount;
    explosions += 1;
    timerIds.splice(i, 1);
    timerRemaining.splice(i, 1);
    timerCells.splice(i, 1);
    timerCore.splice(i, 1);
  }
  out.explosions = explosions;

  // Combo under both rules; the configured one drives the score.
  let comboStrict = lines > 0 ? previous.comboStrict + 1 : 0;
  const window = config.comboWindow > 1 ? config.comboWindow : SHADOW_COMBO_WINDOW;
  let comboWindow = previous.comboWindow;
  let sinceClear = previous.sinceClear;
  if (lines > 0) {
    comboWindow += 1;
    sinceClear = 0;
  } else {
    sinceClear += 1;
    if (sinceClear >= window) comboWindow = 0;
  }
  const bestStrict = Math.max(previous.bestStrict, comboStrict);
  const bestWindow = Math.max(previous.bestWindow, comboWindow);

  let scoreDelta = shape.n * PLACEMENT_SCORE_PER_CELL;
  if (lines > 0) {
    const comboInForce = config.comboWindow > 1 ? comboWindow : comboStrict;
    const comboMultiplier = Math.min(
      1 + COMBO_MULTIPLIER_STEP * comboInForce,
      COMBO_MULTIPLIER_CAP,
    );
    scoreDelta += Math.round(
      lines * LINE_CLEAR_SCORE * multiLineMultiplier(lines) * comboMultiplier,
    );
  }
  const score = Math.max(
    0,
    previous.score + scoreDelta + defuseBonus - explosions * EXPLOSION_SCORE_PENALTY,
  );
  if (explosions > 0) {
    comboStrict = 0;
    comboWindow = 0;
  }

  // Consume the piece; refill an empty hand.
  let hand = previous.hand.filter((_, index) => index !== handIndex);
  let handRefills = previous.handRefills;
  if (hand.length === 0) {
    const deal = dealHand(config, rng, grid, turn + 1, handRefills, false);
    hand = deal.hand;
    rng = deal.rng;
    handRefills += 1;
    out.refilled = true;
    out.refillDuplicate = deal.duplicate;
    out.refillLiveShort = deal.liveShort;
  }

  return {
    grid,
    timerIds,
    timerRemaining,
    timerCells,
    timerCore,
    hand,
    rng,
    turn,
    score,
    comboStrict,
    bestStrict,
    comboWindow,
    sinceClear,
    bestWindow,
    linesCleared: previous.linesCleared + lines,
    explosions: previous.explosions + explosions,
    freezeLeft,
    freezeUses: previous.freezeUses,
    defuseUses: previous.defuseUses,
    handRefills,
    over: !anyHandPieceFits(grid, catalog, hand),
  };
}

export function canFreeze(state: SimState): boolean {
  return (
    !state.over &&
    state.freezeLeft === 0 &&
    state.freezeUses < MAX_REWARDED_FREEZES_PER_RUN &&
    state.timerIds.length > 0
  );
}

export function applyFreeze(state: SimState): SimState {
  return { ...state, freezeLeft: FREEZE_PLACEMENTS, freezeUses: state.freezeUses + 1 };
}

export function canDefuse(state: SimState): boolean {
  return (
    !state.over && state.defuseUses < MAX_REWARDED_DEFUSES_PER_RUN && state.timerIds.length > 0
  );
}

/** Rewarded Defuse: the live piece with the lowest fuse (earliest placed on a
 *  tie) becomes ordinary blocks. */
export function applyDefuse(state: SimState): SimState {
  let target = 0;
  for (let i = 1; i < state.timerIds.length; i += 1) {
    // Timers are stored in placement order, so a strict comparison keeps the
    // earliest placed piece on ties.
    if (state.timerRemaining[i] < state.timerRemaining[target]) target = i;
  }
  const id = state.timerIds[target];
  const grid = state.grid.slice();
  for (let position = 0; position < CELLS; position += 1) {
    if (grid[position] === id) grid[position] = NORMAL;
  }
  return {
    ...state,
    grid,
    timerIds: state.timerIds.filter((_, index) => index !== target),
    timerRemaining: state.timerRemaining.filter((_, index) => index !== target),
    timerCells: state.timerCells.filter((_, index) => index !== target),
    timerCore: state.timerCore.filter((_, index) => index !== target),
    defuseUses: state.defuseUses + 1,
  };
}

/** Proposed Second Chance (02-game-design.md §6): from game over, remove all
 *  rubble, add time to every fuse and deal a fresh hand that fits. */
export function applySecondChance(state: SimState, config: VariantConfig): SimState {
  const grid = state.grid.slice();
  for (let position = 0; position < CELLS; position += 1) {
    if (grid[position] === RUBBLE) grid[position] = EMPTY;
  }
  const deal = dealHand(config, state.rng, grid, state.turn + 1, state.handRefills, true);
  return {
    ...state,
    grid,
    timerRemaining: state.timerRemaining.map((remaining) =>
      Math.min(remaining + REVIVE_TIMER_BONUS, REVIVE_TIMER_CAP),
    ),
    hand: deal.hand,
    rng: deal.rng,
    handRefills: state.handRefills + 1,
    comboStrict: 0,
    comboWindow: 0,
    sinceClear: 0,
    over: !anyHandPieceFits(grid, CATALOGS[config.catalog], deal.hand),
  };
}
