import {
  activateFreeze,
  applyRewardedDefuse,
  placePiece,
  undoLastMove,
} from "../../../src/domain/game";
import type { GameState } from "../../../src/domain/gameTypes";
import type { GameEvent } from "../../../src/domain/events";
import { getShapeById } from "../../../src/domain/shapes";
import { isValidPlacement } from "../../../src/domain/placement";

export type Move = { handId: string; row: number; column: number };

export type PlayLog = {
  state: GameState;
  events: GameEvent[];
  /** The hand as each one was dealt, by its index in the deal. */
  dealt: Map<number, GameState["hand"]>;
  moves: Move[];
};

/** Every legal move now, hand order then row then column. */
export function legalMoves(state: GameState): Move[] {
  const moves: Move[] = [];
  for (const piece of state.hand) {
    const shape = getShapeById(piece.shapeId)!;
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        if (isValidPlacement(state.grid, shape, { row, column })) {
          moves.push({ handId: piece.handId, row, column });
        }
      }
    }
  }
  return moves;
}

/**
 * A test player: prefers moves that clear lines, ties broken by the first or
 * the last legal move. With `powerUps`, it uses Freeze on its 4th move, Undo on
 * its 6th and Defuse on its 8th, when it can.
 */
export function playOut(
  start: GameState,
  options: { prefer: "first" | "last"; powerUps: boolean },
): PlayLog {
  let state = start;
  const events: GameEvent[] = [];
  const dealt = new Map<number, GameState["hand"]>([[0, start.hand]]);
  const moves: Move[] = [];
  let now = start.startedAt;
  for (let step = 0; step < 200 && state.status === "playing"; step++) {
    if (options.powerUps) {
      const used =
        step === 3
          ? activateFreeze(state, ++now)
          : step === 5
            ? undoLastMove(state, ++now)
            : step === 7
              ? applyRewardedDefuse(state, ++now)
              : null;
      if (used?.ok) {
        state = used.state;
        events.push(...used.events);
      }
    }
    const candidates = legalMoves(state);
    if (candidates.length === 0) break;
    const ordered = options.prefer === "first" ? candidates : [...candidates].reverse();
    let chosen = ordered[0];
    for (const move of ordered) {
      const trial = placePiece(state, move.handId, move, now + 1);
      if (trial.events.some((event) => event.type === "linesCleared")) {
        chosen = move;
        break;
      }
    }
    const result = placePiece(state, chosen.handId, chosen, ++now);
    state = result.state;
    events.push(...result.events);
    moves.push(chosen);
    if (result.events.some((event) => event.type === "handRefilled")) {
      dealt.set(state.handRefills - 1, state.hand);
    }
  }
  return { state, events, dealt, moves };
}
