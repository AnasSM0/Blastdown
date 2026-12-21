import { createInitialGameState, placePiece, undoLastMove } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { canUndo } from "../../src/domain/selectors";
import { ACTIVE_RUN_SCHEMA_VERSION, inspectActiveRun } from "../../src/services/storage/schemas";

const NOW = 1_797_500_000_000;

function envelope(schemaVersion: number, state: unknown): string {
  return JSON.stringify({ schemaVersion, seq: 7, savedAt: NOW, state });
}

/** A run after one placement, so it holds a copy to undo. */
function placedRun(): GameState {
  const fresh = createInitialGameState("undo-save", NOW);
  const result = placePiece(fresh, fresh.hand[0].handId, { row: 0, column: 0 }, NOW + 1);
  expect(result.ok).toBe(true);
  return result.state;
}

/** The same run as build 22 (save format 3) wrote it: no undo fields. */
function asVersion3(state: GameState): Record<string, unknown> {
  const { undo: _undo, undoUses: _uses, ...rest } = state;
  return rest;
}

describe("saved runs with undo (format 4)", () => {
  it("is save format 4", () => {
    expect(ACTIVE_RUN_SCHEMA_VERSION).toBe(4);
  });

  it("opens a run saved by build 22 with nothing to undo", () => {
    const result = inspectActiveRun(envelope(3, asVersion3(placedRun())));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.migratedFrom).toBe(3);
    expect(result.value.schemaVersion).toBe(4);
    expect(result.value.state.undo).toBeNull();
    expect(result.value.state.undoUses).toBe(0);
    expect(canUndo(result.value.state)).toBe(false);
  });

  it("opens a build 22 run whose Freeze still holds two moves", () => {
    const state = { ...asVersion3(placedRun()), freezeTurnsRemaining: 2, rewardedFreezeUses: 1 };
    const result = inspectActiveRun(envelope(3, state));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.value.state.freezeTurnsRemaining).toBe(2);
  });

  it("keeps the copy to undo across a save and reopen", () => {
    const state = placedRun();
    const result = inspectActiveRun(envelope(4, state));
    expect(result).toEqual({
      kind: "valid",
      value: { schemaVersion: 4, seq: 7, savedAt: NOW, state },
    });
    if (result.kind !== "valid") return;
    expect(undoLastMove(result.value.state, NOW + 2).state.turn).toBe(0);
  });

  it("keeps the undos already used across a save", () => {
    const undone = undoLastMove(placedRun(), NOW + 2).state;
    const result = inspectActiveRun(envelope(4, undone));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.value.state.undoUses).toBe(1);
  });

  it.each<[string, (state: GameState) => unknown]>([
    ["no undo fields", (state) => asVersion3(state)],
    ["an undo count that is not a whole number", (state) => ({ ...state, undoUses: 0.5 })],
    ["more undos than a run allows", (state) => ({ ...state, undoUses: 4 })],
  ])("rejects a format 4 save with %s", (_name, damage) => {
    expect(inspectActiveRun(envelope(4, damage(placedRun())))).toEqual({
      kind: "invalid",
      reason: "invalid_game_state",
    });
  });

  it.each<[string, (state: GameState) => Record<string, unknown>]>([
    [
      "a copy that holds a copy",
      (state) => ({ ...state, undo: { ...state.undo, undo: state.undo } }),
    ],
    [
      "a copy that is not one move back",
      (state) => ({
        ...state,
        undo: { ...state.undo, turn: 0, piecesPlaced: 0, undo: null },
        turn: 2,
        piecesPlaced: 2,
      }),
    ],
    ["a copy of another run", (state) => ({ ...state, undo: { ...state.undo, seed: "other" } })],
    ["a damaged copy", (state) => ({ ...state, undo: { ...state.undo, grid: "gone" } })],
    [
      "a copy with other undo counts",
      (state) => ({ ...state, undo: { ...state.undo, undoUses: 1 } }),
    ],
  ])("opens a format 4 save with %s, without the copy", (_name, damage) => {
    const damaged = damage(placedRun());
    const result = inspectActiveRun(envelope(4, damaged));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.value.state).toEqual({ ...damaged, undo: null });
  });

  it("keeps the run and drops only an undo copy that fails the check", () => {
    const placed = { ...placedRun(), undoUses: 1 };
    const copy = placed.undo as GameState;
    for (const damaged of [
      { ...copy, turn: copy.turn + 5 },
      { ...copy, seed: "another-run" },
      { ...copy, score: -1 },
      "not a run",
    ]) {
      const result = inspectActiveRun(envelope(4, { ...placed, undo: damaged }));
      expect(result.kind).toBe("valid");
      if (result.kind !== "valid") return;
      expect(result.value.state.undo).toBeNull();
      expect(result.value.state.undoUses).toBe(1);
      expect(result.value.state.score).toBe(placed.score);
      expect(result.value.state.grid).toEqual(placed.grid);
    }
  });

  it("still rejects a damaged run or undo count", () => {
    const placed = placedRun();
    expect(inspectActiveRun(envelope(4, { ...placed, score: -1 })).kind).toBe("invalid");
    expect(inspectActiveRun(envelope(4, { ...placed, undoUses: 99 })).kind).toBe("invalid");
    expect(inspectActiveRun(envelope(4, { ...placed, undoUses: "one" })).kind).toBe("invalid");
  });
});
