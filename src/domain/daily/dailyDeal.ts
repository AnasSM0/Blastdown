import type { DailyVersion } from "../../config/daily";
import { FUSE_MIN_CELLS, HAND_CATEGORY_WEIGHTS } from "../../config/balance";
import type { HandPiece } from "../gameTypes";
import { drawPieces, type DrawnPiece } from "../handGeneration";
import { nextInt, nextRandom } from "../seededRandom";
import type { ShapeCategory } from "../shapes";

/** Whole-hand redraws allowed to find enough pieces big enough for its fuses. */
const FUSE_FIT_REDRAWS = 50;

const ALL_CATEGORIES = Object.keys(HAND_CATEGORY_WEIGHTS) as ShapeCategory[];

function eligibleSlots(pieces: readonly DrawnPiece[]): number[] {
  return pieces.flatMap((piece, slot) =>
    piece.shape.cells.length >= FUSE_MIN_CELLS ? [slot] : [],
  );
}

/**
 * Every hand of a Daily, decided by `rngState` alone. It never reads a board,
 * a score or anything the player did, so the same date deals the same pieces
 * to everyone. Every shape category from the first hand; each hand carries
 * `fuses` fuse pieces with an `extraFuseChance` of one more. A hand without
 * enough pieces big enough to carry them is redrawn.
 */
export function buildDailyDeal(rngState: number, version: DailyVersion): HandPiece[][] {
  let state = rngState;
  const hands: HandPiece[][] = [];

  for (let handIndex = 0; handIndex < version.handCount; handIndex++) {
    let wanted = version.fuses;
    const roll = nextRandom(state);
    state = roll.nextState;
    if (roll.value < version.extraFuseChance) {
      wanted += 1;
    }

    let drawn = drawPieces(state, version.handSize, ALL_CATEGORIES);
    state = drawn.nextState;
    for (
      let redraw = 0;
      redraw < FUSE_FIT_REDRAWS && eligibleSlots(drawn.pieces).length < wanted;
      redraw++
    ) {
      drawn = drawPieces(state, version.handSize, ALL_CATEGORIES);
      state = drawn.nextState;
    }

    const eligible = eligibleSlots(drawn.pieces);
    const fuseSlots = new Set<number>();
    while (fuseSlots.size < wanted && eligible.length > 0) {
      const pick = nextInt(state, eligible.length);
      state = pick.nextState;
      fuseSlots.add(eligible.splice(pick.value, 1)[0]);
    }

    hands.push(
      drawn.pieces.map((piece, slot) => ({
        handId: `hand-${handIndex}-${slot}`,
        shapeId: piece.shape.id,
        colorId: piece.colorId,
        live: fuseSlots.has(slot),
      })),
    );
  }

  return hands;
}
