/**
 * Playtest finding F1 (2027-01-01), widened: a seeded simulation where the
 * phone clock jumps backward and forward at random between moves. Every state
 * a normal run or a Daily try can reach must pass the save guard and come back
 * unchanged from a save and reload.
 */
import {
  activateFreeze,
  applyRevive,
  applyRewardedDefuse,
  createDailyGameState,
  createInitialGameState,
  placePiece,
  undoLastMove,
  type TurnResult,
} from "../../src/domain/game";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import type { GameState } from "../../src/domain/gameTypes";
import { inspectActiveRun, isValidGameState } from "../../src/services/storage/schemas";
import { legalMoves } from "../fixtures/daily/dailyTestPlayer";

const HOUR = 3_600_000;
const START = 1_800_000_000_000;
const STEPS = 150;

/** A small seeded generator (mulberry32), so a failure names its seed. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Failure = { seed: number; step: number; reason: string };

function checkSaved(state: GameState): string | null {
  if (!isValidGameState(state)) return "guard rejected the state";
  const raw = JSON.stringify({ schemaVersion: 4, seq: 1, savedAt: START, state });
  const back = inspectActiveRun(raw);
  if (back.kind !== "valid") return `reload rejected it (${back.kind})`;
  if (JSON.stringify(back.value.state) !== JSON.stringify(state)) return "reload changed it";
  return null;
}

/** One run with the clock jumping up to two days either way between moves,
 *  sometimes to before the run began. */
function play(seed: number, first: (now: number) => GameState): Failure | null {
  const random = seeded(seed);
  let now = START;
  let state = first(now);
  const initial = checkSaved(state);
  if (initial) return { seed, step: 0, reason: initial };
  for (let step = 1; step <= STEPS; step++) {
    const jump = random();
    now =
      jump < 0.15
        ? state.startedAt - Math.floor(random() * 48 * HOUR) - 1
        : Math.max(0, now + Math.floor((random() - 0.5) * 96 * HOUR));
    let result: TurnResult;
    if (state.status === "gameOver") {
      if (state.reviveUsed || state.daily || random() < 0.3) break;
      result = applyRevive(state, now);
    } else {
      const pick = random();
      if (pick < 0.08) result = activateFreeze(state, now);
      else if (pick < 0.16) result = applyRewardedDefuse(state, now);
      else if (pick < 0.26) result = undoLastMove(state, now);
      else {
        const moves = legalMoves(state);
        const move = moves[Math.floor(random() * moves.length)];
        result = placePiece(state, move.handId, move, now);
      }
    }
    if (!result.ok) continue;
    state = result.state;
    const fault = checkSaved(state);
    if (fault) return { seed, step, reason: fault };
  }
  return null;
}

describe("F1: random clock jumps between moves", () => {
  it("every reachable normal-run state passes the guard and survives save and reload", () => {
    const failures: Failure[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const failure = play(seed, (now) =>
        createInitialGameState(`clock-jump-${seed}`, now, { firstRun: seed % 5 === 0 }),
      );
      if (failure) failures.push(failure);
    }
    expect(failures).toEqual([]);
  });

  it("every reachable Daily state passes the guard and survives save and reload", () => {
    const dates = ["2026-12-30", "2027-01-01", "2027-02-14"];
    const puzzles = dates.map((date) => dailyPuzzleFor(date));
    const failures: Failure[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const puzzle = puzzles[seed % puzzles.length];
      const failure = play(1000 + seed, (now) => createDailyGameState(puzzle, seed % 4 === 0, now));
      if (failure) failures.push(failure);
    }
    expect(failures).toEqual([]);
  });
});
