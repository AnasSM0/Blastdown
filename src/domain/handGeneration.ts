import {
  FIRST_RUN_FUSE_FREE_HANDS,
  FUSE_MIN_CELLS,
  FUSE_RAMP,
  GENTLE_HAND_CATEGORIES,
  GENTLE_OPENING_HANDS,
  HAND_CATEGORY_WEIGHTS,
  HAND_FIT_REDRAWS,
  HAND_SIZE,
  HAND_UNIQUE_SHAPE_TRIES,
  PIECE_COLOR_IDS,
} from "../config/balance";
import type { GridCell, HandPiece } from "./gameTypes";
import { canPlaceShapeAnywhere } from "./gameOver";
import { nextInt, nextRandom } from "./seededRandom";
import { SHAPE_CATALOG, type ShapeCategory, type ShapeDefinition } from "./shapes";

export type HandGenerationResult = {
  hand: HandPiece[];
  nextRngState: number;
};

function pickWeighted<T>(
  state: number,
  items: readonly T[],
  getWeight: (item: T) => number,
): { item: T; nextState: number } {
  const total = items.reduce((sum, item) => sum + getWeight(item), 0);
  const { value, nextState } = nextRandom(state);
  let threshold = value * total;
  for (const item of items) {
    threshold -= getWeight(item);
    if (threshold <= 0) {
      return { item, nextState };
    }
  }
  return { item: items[items.length - 1], nextState };
}

export type HandGenerationOptions = {
  handSize?: number;
  refillIndex?: number;
  categories?: readonly ShapeCategory[];
  /** Turn on which the hand's first piece will be placed. */
  turn?: number;
  /** Board the hand must fit. Read only to redraw a hand nothing in which fits;
   *  it must never be used to make a deal harder. */
  grid?: readonly (readonly GridCell[])[];
  /** The player's very first run: its first FIRST_RUN_FUSE_FREE_HANDS hands
   *  carry no fuse. The one thing dealing is ever told about the player. */
  firstRun?: boolean;
};

export type DrawnPiece = { shape: ShapeDefinition; colorId: string };

/** Draw `handSize` pieces from `categories`; shared with the Daily deal. */
export function drawPieces(
  rngState: number,
  handSize: number,
  categories: readonly ShapeCategory[],
): { pieces: DrawnPiece[]; nextState: number } {
  let state = rngState;
  const pieces: DrawnPiece[] = [];

  for (let slot = 0; slot < handSize; slot++) {
    let shape: ShapeDefinition;
    let tries = 0;
    do {
      const categoryPick = pickWeighted(
        state,
        categories,
        (category) => HAND_CATEGORY_WEIGHTS[category],
      );
      const shapePick = pickWeighted(
        categoryPick.nextState,
        SHAPE_CATALOG.filter((candidate) => candidate.category === categoryPick.item),
        (candidate) => candidate.weight,
      );
      state = shapePick.nextState;
      shape = shapePick.item;
      tries += 1;
    } while (
      tries < HAND_UNIQUE_SHAPE_TRIES &&
      pieces.some((piece) => piece.shape.id === shape.id)
    );

    const colorPick = nextInt(state, PIECE_COLOR_IDS.length);
    state = colorPick.nextState;
    pieces.push({ shape, colorId: PIECE_COLOR_IDS[colorPick.value] });
  }

  return { pieces, nextState: state };
}

/** Choose which hand slots carry a fuse for a hand starting on `turn`. */
function drawFuseSlots(
  rngState: number,
  pieces: readonly DrawnPiece[],
  turn: number,
): { slots: Set<number>; nextState: number } {
  let state = rngState;
  const tier = FUSE_RAMP.find((entry) => turn >= entry.minTurn) ?? FUSE_RAMP[FUSE_RAMP.length - 1];
  let wanted = tier.fuses;
  if (tier.extraChance > 0) {
    const roll = nextRandom(state);
    state = roll.nextState;
    if (roll.value < tier.extraChance) {
      wanted += 1;
    }
  }

  const eligible = pieces.flatMap((piece, slot) =>
    piece.shape.cells.length >= FUSE_MIN_CELLS ? [slot] : [],
  );
  const slots = new Set<number>();
  while (slots.size < wanted && eligible.length > 0) {
    const pick = nextInt(state, eligible.length);
    state = pick.nextState;
    slots.add(eligible.splice(pick.value, 1)[0]);
  }
  return { slots, nextState: state };
}

export function generateHand(
  rngState: number,
  options: HandGenerationOptions = {},
): HandGenerationResult {
  const { handSize = HAND_SIZE, refillIndex = 0, turn = 1, grid } = options;
  const categories =
    options.categories ??
    (refillIndex < GENTLE_OPENING_HANDS
      ? GENTLE_HAND_CATEGORIES
      : (Object.keys(HAND_CATEGORY_WEIGHTS) as ShapeCategory[]));

  let drawn = drawPieces(rngState, handSize, categories);
  if (grid) {
    const fits = (piece: DrawnPiece) => canPlaceShapeAnywhere(grid, piece.shape);
    for (let redraw = 0; redraw < HAND_FIT_REDRAWS && !drawn.pieces.some(fits); redraw++) {
      drawn = drawPieces(drawn.nextState, handSize, categories);
    }
  }

  const fuseFree = options.firstRun === true && refillIndex < FIRST_RUN_FUSE_FREE_HANDS;
  const fuses = fuseFree
    ? { slots: new Set<number>(), nextState: drawn.nextState }
    : drawFuseSlots(drawn.nextState, drawn.pieces, turn);
  return {
    hand: drawn.pieces.map((piece, slot) => ({
      handId: `hand-${refillIndex}-${slot}`,
      shapeId: piece.shape.id,
      colorId: piece.colorId,
      live: fuses.slots.has(slot),
    })),
    nextRngState: fuses.nextState,
  };
}
