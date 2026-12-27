import { EXPLOSION_SCORE_PENALTY } from "../../../config/balance";
import type { GameEvent } from "../../../domain/events";
import type { ActiveTimedPiece, GridCell } from "../../../domain/gameTypes";
import type { CellPosition } from "../../../domain/placement";
import type { GoalMoment } from "../../runGoal";
import { cellsOfPiece } from "../eventEffects";
import { burst, landing, type BrokenCell } from "./clears";
import { explode, stopFuse, type StoppedFuse } from "./fuses";
import { celebrateBest, earnStar } from "./goals";
import { SceneKit } from "./kit";
import { CANDY_TIERS, DEFUSE_AT_MS, SAVE_HOLD_MS } from "./tiers";
import type { CandyScene } from "./types";
import { sayClear } from "./words";

/** Pictures in one scene. A normal triple clear needs about 280. */
export const MAX_SCENE_ACTORS = 320;

type Grid = readonly (readonly GridCell[])[];
type EventOf<Type extends GameEvent["type"]> = Extract<GameEvent, { type: Type }>;

export type CandyInput = {
  id: string;
  session: number;
  events: readonly GameEvent[];
  /** The board, fuses and piece as they were before the turn. */
  previousGrid: Grid;
  previousTimers: Readonly<Record<string, ActiveTimedPiece>>;
  placedColorId: string | undefined;
  /** The board after the turn, which the real cells already show. */
  grid: Grid;
  combo: number;
  goal: GoalMoment | null;
};

function blockName(cell: GridCell | undefined, placedColorId: string | undefined): string {
  if (cell === undefined || cell.kind === "empty") {
    return placedColorId ?? "amber";
  }
  return cell.kind === "rubble" ? "rubble" : cell.colorId;
}

function standingCells(grid: Grid): CellPosition[] {
  return grid.flatMap((cells, row) =>
    cells.flatMap((cell, column) => (cell.kind === "empty" ? [] : [{ row, column }])),
  );
}

/** What one committed turn looks like. Pure, and it never works out a rule: it
 *  only dresses what the engine already decided. Null when the change was not a
 *  placement. */
export function buildCandyScene(input: CandyInput): CandyScene | null {
  const { id, session, events, previousGrid, previousTimers, grid, placedColorId, goal } = input;
  const all = <Type extends GameEvent["type"]>(type: Type) =>
    events.filter((event): event is EventOf<Type> => event.type === type);
  const placed = all("piecePlaced")[0];
  if (!placed) {
    const blast = all("reviveApplied")[0];
    return blast ? buildContinueScene(input, blast) : null;
  }
  const kit = new SceneKit(id);
  const combo = Math.max(1, input.combo);
  const pivot = placed.cells;
  const standing = standingCells(grid);
  const isStanding = ({ row, column }: CellPosition) => grid[row]?.[column]?.kind !== "empty";

  const blasts = all("explosionStarted");
  const rubble = all("rubbleCreated").flatMap((event) => event.cells);
  const isNewRubble = (cell: CellPosition) =>
    rubble.some((one) => one.row === cell.row && one.column === cell.column);
  const settled = standing.filter((cell) => !isNewRubble(cell));

  pivot.forEach((cell, index) => {
    if (isStanding(cell) && !isNewRubble(cell)) {
      kit.nudges.push({ ...cell, start: index * 14, kind: "land" });
    }
  });

  const cleared = all("linesCleared")[0];
  const lineCount = cleared ? cleared.rows.length + cleared.columns.length : 0;
  const delta = all("scoreChanged")[0]?.delta ?? 0;
  const fuses: StoppedFuse[] = all("pieceDefused").map((event) => ({
    left: event.remainingTurns,
    badge: previousTimers[event.pieceId]?.core ?? pivot[Math.floor(pivot.length / 2)],
    rest: (event.pieceId === placed.pieceId
      ? pivot
      : cellsOfPiece(previousGrid, event.pieceId)
    ).filter(isStanding),
  }));
  const save = fuses.find((fuse) => fuse.left === 1);

  let clearAt = 0;
  let goalAt = 250;
  /** When fuses that kept burning count down. */
  let wait = 0;
  let countFrom = 0;
  let countFor = 0;

  if (cleared && lineCount > 0) {
    const tier = CANDY_TIERS[Math.min(lineCount, 4) - 1];
    const pre = save ? SAVE_HOLD_MS : tier.pre;
    const first = pre + tier.swell;
    const cells: BrokenCell[] = [];
    previousGrid.forEach((line, row) =>
      line.forEach((cell, column) => {
        if (cleared.rows.includes(row) || cleared.columns.includes(column)) {
          cells.push({ row, column, block: blockName(cell, placedColorId) });
        }
      }),
    );
    const points = delta + blasts.length * EXPLOSION_SCORE_PENALTY;
    const arrival = burst(kit, {
      cells,
      rows: cleared.rows,
      columns: cleared.columns,
      pivot,
      combo,
      points,
      pre,
      dimmed: save !== undefined,
      settled,
    });
    fuses.forEach((fuse) => stopFuse(kit, fuse, save ? SAVE_HOLD_MS : DEFUSE_AT_MS));
    if (save || !goal) {
      sayClear(kit, { lineCount, fuses, save, combo, first, pivot });
    }
    clearAt = save ? 100 : Math.max(0, first - 60);
    goalAt = save ? 330 + 1100 : first + 420;
    wait = first + 160;
    countFrom = arrival.first;
    countFor = arrival.last - arrival.first;
  } else {
    landing(kit, pivot, placedColorId ?? "amber", settled);
  }

  const blastAt =
    blasts.length > 0
      ? explode(kit, {
          blasts: blasts.map((event) => ({
            cells: event.sourceCells.map((cell) => ({
              ...cell,
              block: blockName(previousGrid[cell.row]?.[cell.column], placedColorId),
            })),
            badge:
              previousTimers[event.pieceId]?.core ??
              event.sourceCells[Math.floor(event.sourceCells.length / 2)],
          })),
          rubble,
          settled,
          wait,
        })
      : 0;
  if (blasts.length > 0 && lineCount === 0) {
    countFrom = blastAt + 200;
  }

  let starVeil: CandyScene["starVeil"] = null;
  if (goal?.kind === "star") {
    starVeil = earnStar(kit, goal.stars, goalAt);
  } else if (goal) {
    celebrateBest(kit, goalAt);
  }

  return {
    id,
    session,
    actors: kit.actors(MAX_SCENE_ACTORS),
    nudges: kit.nudges,
    kicks: kit.kicks,
    words: kit.words,
    labels: kit.labels,
    badges: kit.badges,
    solid: settled.map(({ row, column }) => row * grid.length + column),
    starVeil,
    countFrom,
    countFor,
    clearAt,
    blastAt,
    warnAt: wait + 60,
    goalAt,
  };
}

/** The continue's blast (stage 4a): the big clear of its rows and columns,
 *  outward from where they cross, with its word but no points, since the
 *  continue scores nothing. Only blocks that stood there break. */
function buildContinueScene(input: CandyInput, blast: EventOf<"reviveApplied">): CandyScene {
  const { id, session, previousGrid, grid } = input;
  const kit = new SceneKit(id);
  const { rows, columns } = blast;
  const lineCount = rows.length + columns.length;
  const settled = standingCells(grid);
  const cells: BrokenCell[] = [];
  previousGrid.forEach((line, row) =>
    line.forEach((cell, column) => {
      if (cell.kind !== "empty" && (rows.includes(row) || columns.includes(column))) {
        cells.push({ row, column, block: blockName(cell, undefined) });
      }
    }),
  );
  const pivot: CellPosition[] = rows.flatMap((row) => columns.map((column) => ({ row, column })));
  const tier = CANDY_TIERS[Math.min(lineCount, 4) - 1];
  const first = tier.pre + tier.swell;
  if (cells.length > 0 && pivot.length > 0) {
    burst(kit, {
      cells,
      rows,
      columns,
      pivot,
      combo: 1,
      points: null,
      pre: tier.pre,
      dimmed: false,
      settled,
    });
    sayClear(kit, { lineCount, fuses: [], save: undefined, combo: 1, first, pivot });
  }
  return {
    id,
    session,
    actors: kit.actors(MAX_SCENE_ACTORS),
    nudges: kit.nudges,
    kicks: kit.kicks,
    words: kit.words,
    labels: kit.labels,
    badges: kit.badges,
    solid: settled.map(({ row, column }) => row * grid.length + column),
    starVeil: null,
    countFrom: 0,
    countFor: 0,
    clearAt: Math.max(0, first - 60),
    blastAt: 0,
    warnAt: first + 220,
    goalAt: first + 420,
  };
}
