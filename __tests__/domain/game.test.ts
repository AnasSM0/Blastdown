import {
  applyRevive,
  createInitialGameState,
  GAME_STATE_VERSION,
  placePiece,
} from "../../src/domain/game";
import type { DailyDate } from "../../src/domain/daily/dailyDate";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { CONTINUE_NOW, endedRunWithFuses } from "../fixtures/continueBoards";
import { getShapeById } from "../../src/domain/shapes";
import type { GameEvent } from "../../src/domain/events";

const NOW = 1_752_800_000_000;

function eventTypes(events: GameEvent[]): string[] {
  return events.map((event) => event.type);
}

/** Build a state whose hand and grid we control precisely. */
function craftState(
  overrides: Partial<GameState>,
  base: GameState = createInitialGameState("craft-seed", NOW),
): GameState {
  return { ...base, ...overrides };
}

function makeEmptyGrid(size: number): GridCell[][] {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, (): GridCell => ({ kind: "empty" })),
  );
}

describe("createInitialGameState", () => {
  it("creates an 8x8 empty grid, a 3-piece hand, and playing status", () => {
    const state = createInitialGameState("seed-1", NOW);
    expect(state.grid).toHaveLength(8);
    expect(state.grid.every((row) => row.every((cell) => cell.kind === "empty"))).toBe(true);
    expect(state.hand).toHaveLength(3);
    expect(state.status).toBe("playing");
    expect(state.version).toBe(GAME_STATE_VERSION);
    expect(state.placementsSinceClear).toBe(0);
    expect(state.seed).toBe("seed-1");
    expect(state.turn).toBe(0);
    expect(state.score).toBe(0);
    expect(state.combo).toBe(0);
    expect(state.startedAt).toBe(NOW);
    expect(state.lastUpdatedAt).toBe(NOW);
  });

  it("is fully deterministic for the same seed", () => {
    expect(createInitialGameState("same-seed", NOW)).toEqual(
      createInitialGameState("same-seed", NOW),
    );
  });

  it("produces different hands for different seeds", () => {
    const a = createInitialGameState("seed-a", NOW);
    const b = createInitialGameState("seed-b", NOW);
    expect(a.rngState).not.toBe(b.rngState);
  });
});

describe("placePiece — rejection", () => {
  it("rejects an unknown handId without changing state", () => {
    const state = createInitialGameState("seed-1", NOW);
    const result = placePiece(state, "no-such-id", { row: 0, column: 0 }, NOW);
    expect(result.ok).toBe(false);
    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });

  it("rejects an invalid placement without consuming the turn or the rng", () => {
    const base = createInitialGameState("seed-1", NOW);
    const state = craftState({
      hand: [{ handId: "h1", shapeId: "square2x2", colorId: "cyan", live: true }],
    });
    const result = placePiece(state, "h1", { row: 7, column: 7 }, NOW);
    expect(result.ok).toBe(false);
    expect(result.state).toBe(state);
    expect(result.state.turn).toBe(base.turn);
    expect(result.state.rngState).toBe(state.rngState);
    expect(result.events).toEqual([]);
  });
});

describe("placePiece — classic resolution", () => {
  it("places the piece cells as blocks with the hand piece's color", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "line3h", colorId: "purple", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 2, column: 1 }, NOW);
    expect(result.ok).toBe(true);
    expect(result.state.grid[2][1].kind).not.toBe("empty");
    expect(result.state.grid[2][2].kind).not.toBe("empty");
    expect(result.state.grid[2][3].kind).not.toBe("empty");
  });

  it("consumes the placed piece from the hand", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(result.state.hand.map((piece) => piece.handId)).toEqual(["h2"]);
  });

  it("increments turn and piecesPlaced, and awards placement score", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "line3h", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(result.state.turn).toBe(state.turn + 1);
    expect(result.state.piecesPlaced).toBe(state.piecesPlaced + 1);
    expect(result.state.score).toBe(state.score + 3);
  });

  it("emits piecePlaced and scoreChanged events", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 4, column: 5 }, NOW);
    expect(eventTypes(result.events)).toContain("piecePlaced");
    expect(eventTypes(result.events)).toContain("scoreChanged");
    const placed = result.events.find((event) => event.type === "piecePlaced");
    if (placed?.type === "piecePlaced") {
      expect(placed.cells).toEqual([{ row: 4, column: 5 }]);
    }
  });

  it("refills the hand with 3 new unique pieces when the last hand piece is used", () => {
    const state = craftState({
      hand: [{ handId: "h-last", shapeId: "single", colorId: "cyan", live: true }],
    });
    const result = placePiece(state, "h-last", { row: 0, column: 0 }, NOW);
    expect(result.state.hand).toHaveLength(3);
    expect(eventTypes(result.events)).toContain("handRefilled");
    expect(result.state.rngState).not.toBe(state.rngState);
    const oldIds = new Set(["h-last"]);
    for (const piece of result.state.hand) {
      expect(oldIds.has(piece.handId)).toBe(false);
    }
  });

  it("does not refill the hand while pieces remain", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(result.state.hand).toHaveLength(1);
    expect(eventTypes(result.events)).not.toContain("handRefilled");
    expect(result.state.rngState).toBe(state.rngState);
  });

  it("clears a completed row, scores it, and starts a combo", () => {
    const grid = makeEmptyGrid(8);
    for (let column = 0; column < 7; column++) {
      grid[0][column] = { kind: "normal", colorId: "cyan" };
    }
    const state = craftState({
      grid,
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 7 }, NOW);

    for (let column = 0; column < 8; column++) {
      expect(result.state.grid[0][column]).toEqual({ kind: "empty" });
    }
    expect(result.state.linesCleared).toBe(1);
    expect(result.state.combo).toBe(1);
    expect(result.state.bestCombo).toBe(1);
    // placement 1 + line 100 * 1 (single line) * 1.25 (combo 1) = 126,
    // + the placed single defusing itself in the clear (25 + 10 * 7) = 95.
    expect(result.state.score).toBe(221);
    expect(eventTypes(result.events)).toContain("linesCleared");
    expect(eventTypes(result.events)).toContain("comboChanged");
  });

  it("resets the combo on the third placement without a clear and emits comboChanged", () => {
    const state = craftState({
      combo: 3,
      bestCombo: 3,
      placementsSinceClear: 2,
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(result.state.combo).toBe(0);
    expect(result.state.bestCombo).toBe(3);
    expect(eventTypes(result.events)).toContain("comboChanged");
  });

  it("does not emit comboChanged when the combo stays at 0", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(eventTypes(result.events)).not.toContain("comboChanged");
  });

  it("detects game over when no remaining hand piece fits", () => {
    // Every row and column has exactly two empty holes at (r, r) and
    // (r, (r+1) % 8), so nothing is complete before or after placing a
    // single at (0,0): row 0 keeps (0,1) empty, column 0 keeps (7,0) empty.
    // The remaining diagonal holes never form a 2x2 empty region, so the
    // square in hand cannot fit anywhere.
    const grid = makeEmptyGrid(8);
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        grid[row][column] = { kind: "normal", colorId: "cyan" };
      }
    }
    for (let row = 0; row < 8; row++) {
      grid[row][row] = { kind: "empty" };
      grid[row][(row + 1) % 8] = { kind: "empty" };
    }
    const state = craftState({
      grid,
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "square2x2", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(eventTypes(result.events)).not.toContain("linesCleared");
    expect(result.state.status).toBe("gameOver");
    expect(eventTypes(result.events)).toContain("gameOver");
  });

  it("keeps playing when at least one hand piece still fits", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(result.state.status).toBe("playing");
    expect(eventTypes(result.events)).not.toContain("gameOver");
  });

  it("updates lastUpdatedAt to the provided timestamp", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const later = NOW + 60_000;
    const result = placePiece(state, "h1", { row: 0, column: 0 }, later);
    expect(result.state.lastUpdatedAt).toBe(later);
    expect(result.state.startedAt).toBe(state.startedAt);
  });

  it("does not mutate the input state", () => {
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "line3h", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const before = JSON.parse(JSON.stringify(state));
    placePiece(state, "h1", { row: 0, column: 0 }, NOW);
    expect(state).toEqual(before);
  });

  it("uses the shape catalog for placement geometry", () => {
    const tShape = getShapeById("tShape")!;
    const state = craftState({
      hand: [
        { handId: "h1", shapeId: "tShape", colorId: "cyan", live: true },
        { handId: "h2", shapeId: "single", colorId: "cyan", live: true },
      ],
    });
    const result = placePiece(state, "h1", { row: 3, column: 2 }, NOW);
    for (const cell of tShape.cells) {
      expect(result.state.grid[3 + cell.row][2 + cell.column].kind).not.toBe("empty");
    }
  });
});

describe("the continue (applyRevive)", () => {
  function continued(state: GameState = endedRunWithFuses()) {
    return applyRevive(state, CONTINUE_NOW + 60_000);
  }

  it("continue keeps score, combo, turn, hand and rngState and awards nothing", () => {
    const before = endedRunWithFuses();
    const { ok, state } = continued(before);

    expect(ok).toBe(true);
    expect(state.score).toBe(before.score);
    expect(state.combo).toBe(before.combo);
    expect(state.bestCombo).toBe(before.bestCombo);
    expect(state.placementsSinceClear).toBe(before.placementsSinceClear);
    expect(state.turn).toBe(before.turn);
    expect(state.piecesPlaced).toBe(before.piecesPlaced);
    expect(state.hand).toEqual(before.hand);
    expect(state.rngState).toBe(before.rngState);
    expect(state.handRefills).toBe(before.handRefills);
    expect(state.freezeTurnsRemaining).toBe(before.freezeTurnsRemaining);
    expect(state.linesCleared).toBe(before.linesCleared);
    expect(state.piecesDefused).toBe(before.piecesDefused);
    expect(state.rubbleCleared).toBe(before.rubbleCleared);
    expect(state.explosions).toBe(before.explosions);
  });

  it("continue sets reviveUsed, clears undo and returns to playing", () => {
    const before = { ...endedRunWithFuses(), undo: endedRunWithFuses() };
    const { state } = continued(before);

    expect(state.reviveUsed).toBe(true);
    expect(state.undo).toBeNull();
    expect(state.status).toBe("playing");
    expect(state.lastUpdatedAt).toBe(CONTINUE_NOW + 60_000);
  });

  it("a second continue in the same run is refused", () => {
    const once = continued().state;
    const ended = { ...once, status: "gameOver" as const };

    const again = applyRevive(ended, CONTINUE_NOW + 70_000);

    expect(again.ok).toBe(false);
    expect(again.state).toBe(ended);
  });

  it("a Daily run refuses the continue", () => {
    const daily = {
      ...endedRunWithFuses(),
      daily: { date: "2026-12-27" as DailyDate, versionId: 1, candidate: 0, practice: false },
    };

    expect(continued(daily).ok).toBe(false);
  });

  it("a fuse whose numbered cell is blasted is removed without points and its other cells become plain blocks", () => {
    const before = endedRunWithFuses();
    const { state } = continued(before);

    expect(state.activeTimers.fA).toBeUndefined();
    expect(state.grid[0][4]).toEqual({ kind: "empty" });
    expect(state.grid[1][4]).toEqual({ kind: "normal", colorId: "purple" });
    expect(state.score).toBe(before.score);
    expect(state.piecesDefused).toBe(before.piecesDefused);
  });

  it("a fuse whose numbered cell survives keeps its timer and count", () => {
    const before = endedRunWithFuses();
    const { state } = continued(before);

    expect(state.activeTimers.fB).toEqual(before.activeTimers.fB);
    expect(state.grid[5][1]).toEqual({ kind: "timed", pieceInstanceId: "fB", colorId: "green" });
    expect(state.grid[5][2]).toEqual({ kind: "empty" });
  });

  it("emits only reviveApplied with the rows and columns", () => {
    const { events } = continued();

    expect(events).toEqual([{ type: "reviveApplied", rows: [0, 2], columns: [0, 2] }]);
  });

  it("clears exactly the chosen rows and columns and nothing else", () => {
    const before = endedRunWithFuses();
    const { state } = continued(before);

    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        const blasted = row === 0 || row === 2 || column === 0 || column === 2;
        if (blasted) {
          expect(state.grid[row][column]).toEqual({ kind: "empty" });
        } else if (!(row === 1 && column === 4)) {
          expect(state.grid[row][column]).toEqual(before.grid[row][column]);
        }
      }
    }
  });
});
