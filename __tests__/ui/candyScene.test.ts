import type { GameEvent } from "../../src/domain/events";
import type { ActiveTimedPiece, GridCell } from "../../src/domain/gameTypes";
import type { CellPosition } from "../../src/domain/placement";
import {
  ACTOR_STRIDE,
  buildCandyScene,
  encodeScene,
  MAX_SCENE_ACTORS,
  type CandyInput,
  type CandyScene,
} from "../../src/ui/effects/candy";
import { CANDY_SPRITES } from "../../src/ui/effects/candy/sprites";

const eight = [0, 1, 2, 3, 4, 5, 6, 7];
const empty = (): GridCell[][] => eight.map(() => eight.map(() => ({ kind: "empty" })));
const row = (index: number): CellPosition[] => eight.map((column) => ({ row: index, column }));

function filled(cells: CellPosition[], cell: GridCell): GridCell[][] {
  const grid = empty();
  cells.forEach(({ row: r, column }) => (grid[r][column] = cell));
  return grid;
}

const placed = (cells: CellPosition[]): GameEvent => ({
  type: "piecePlaced",
  handId: "h",
  pieceId: "new",
  cells,
});

function input(patch: Partial<CandyInput>): CandyInput {
  return {
    id: "s1:t1",
    session: 1,
    events: [],
    previousGrid: empty(),
    grid: empty(),
    previousTimers: {},
    placedColorId: "pink",
    combo: 1,
    goal: null,
    ...patch,
  };
}

/** Rows 0..count-1 complete when the last column is placed. */
function clearing(count: number, patch: Partial<CandyInput> = {}): CandyInput {
  const rows = eight.slice(0, count);
  const before = rows.flatMap((r) => row(r).slice(0, 7));
  return input({
    previousGrid: filled(before, { kind: "normal", colorId: "green" }),
    events: [
      placed(rows.map((r) => ({ row: r, column: 7 }))),
      { type: "linesCleared", rows, columns: [] },
      { type: "scoreChanged", delta: 100 * count, score: 100 * count },
    ],
    ...patch,
  });
}

const timer = (patch: Partial<ActiveTimedPiece>): Record<string, ActiveTimedPiece> => ({
  fuse: {
    id: "fuse",
    shapeId: "x",
    remainingTurns: 1,
    placedOnTurn: 0,
    colorId: "green",
    core: { row: 0, column: 2 },
    ...patch,
  },
});

/** A row whose first three cells are a fuse piece stopped with turns left. */
function stopping(remainingTurns: number, patch: Partial<CandyInput> = {}): CandyInput {
  const base = clearing(1);
  const grid = base.previousGrid.map((cells) => [...cells]);
  for (const column of [0, 1, 2]) {
    grid[0][column] = { kind: "timed", pieceInstanceId: "fuse", colorId: "green" };
  }
  return {
    ...base,
    previousGrid: grid,
    previousTimers: timer({ remainingTurns }),
    events: [...base.events, { type: "pieceDefused", pieceId: "fuse", bonus: 35, remainingTurns }],
    ...patch,
  };
}

const blast: CellPosition[] = [
  { row: 4, column: 4 },
  { row: 4, column: 5 },
];
const blastRubble = [...blast, { row: 3, column: 4 }];
function exploding(patch: Partial<CandyInput> = {}): CandyInput {
  return input({
    previousGrid: filled(blast, { kind: "timed", pieceInstanceId: "fuse", colorId: "cyan" }),
    previousTimers: timer({ core: blast[1] }),
    grid: filled(blastRubble, { kind: "rubble", explosionId: "e" }),
    events: [
      placed([{ row: 7, column: 0 }]),
      { type: "explosionStarted", explosionId: "e", pieceId: "fuse", sourceCells: blast },
      { type: "rubbleCreated", explosionId: "e", cells: blastRubble },
      { type: "scoreChanged", delta: -49, score: 10 },
    ],
    ...patch,
  });
}

function scene(value: CandyInput): CandyScene {
  const built = buildCandyScene(value);
  if (!built) {
    throw new Error("no scene");
  }
  return built;
}
const named = (value: CandyScene, name: string) =>
  value.actors.filter((actor) => actor.sprite === name);
const said = (value: CandyScene) =>
  value.words.map((word) => word.lines.map((line) => line.text).join(" "));

describe("buildCandyScene: clears", () => {
  it("swells one copy of every cleared block in its own colour, the new one included", () => {
    const one = scene(clearing(1));
    expect(named(one, "green")).toHaveLength(7);
    expect(named(one, "pink")).toHaveLength(1);
  });

  it("breaks blocks outward from the placed piece", () => {
    const one = scene(clearing(1));
    const ends = [...named(one, "green"), ...named(one, "pink")]
      .sort((a, b) => b.x - a.x)
      .map((actor) => actor.start + actor.life);
    expect(ends).toEqual([...ends].sort((a, b) => a - b));
    expect(ends[0]).toBe(100);
  });

  it.each([
    [1, 6, 0.64],
    [2, 5, 0.86],
    [3, 4, 1.06],
  ])("gives %i line(s) %i shards a cell and the approved word time", (lines, shards, seconds) => {
    const built = scene(clearing(lines));
    const pieces = built.actors.filter((actor) => /^(green|pink)-\d$/.test(actor.sprite));
    const crumbs = lines === 3 ? 1 : 2;
    expect(pieces).toHaveLength(lines * 8 * (shards + crumbs));
    expect(built.words[0].hold).toBe(seconds * 1000);
  });

  it("is the same scene for the same turn", () => {
    expect(scene(clearing(2))).toEqual(scene(clearing(2)));
  });

  it("never draws more pictures than one scene may hold", () => {
    const built = scene(clearing(8, { combo: 9, goal: { kind: "star", stars: 2 } }));
    expect(built.actors.length).toBeLessThanOrEqual(MAX_SCENE_ACTORS);
    // What tells the story stays: every block still swells and breaks.
    expect(named(built, "green")).toHaveLength(56);
  });

  it("starts the number when the first star arrives and sounds as the blocks pop", () => {
    const built = scene(clearing(2));
    const stars = named(built, "star");
    expect(stars.length).toBeGreaterThan(5);
    expect(stars.every((star) => star.toAnchor === "score")).toBe(true);
    expect(built.countFrom).toBe(Math.min(...stars.map((star) => star.start + star.life)));
    expect(built.countFrom + built.countFor).toBe(
      Math.max(...stars.map((star) => star.start + star.life)),
    );
    expect(built.clearAt).toBe(85);
  });

  it.each([
    [1, 1, "NICE"],
    [1, 2, "GREAT COMBO x2"],
    [1, 3, "SUPER COMBO x3"],
    [1, 4, "AMAZING COMBO x4"],
    [1, 7, "UNREAL COMBO x7"],
    [2, 1, "DOUBLE!"],
    [3, 1, "TRIPLE BLAST!"],
    [4, 2, "OVER LOAD! COMBO x2"],
  ])("says the approved words for %i line(s) at combo %i", (lines, combo, words) => {
    expect(said(scene(clearing(lines, { combo })))).toEqual([words]);
  });

  it("shows the points won, without the cost of a blast in the same turn", () => {
    const both = scene(
      clearing(1, {
        events: [
          ...clearing(1).events.slice(0, 2),
          { type: "explosionStarted", explosionId: "e", pieceId: "fuse", sourceCells: blast },
          { type: "rubbleCreated", explosionId: "e", cells: blast },
          { type: "scoreChanged", delta: 51, score: 900 },
        ],
      }),
    );
    expect(both.labels.map((label) => label.text)).toEqual(["+101", "-50"]);
    // The burning block is never without a number: 1 while the clear plays, then 0.
    const [before, after] = both.badges;
    expect([before.text, before.start, after.text]).toEqual(["1", 0, "0"]);
    expect(before.life).toBe(after.start);
    expect(after.start + after.life).toBe(both.blastAt);
  });
});

describe("buildCandyScene: fuses", () => {
  it("holds its breath before a last-second save", () => {
    const saved = scene(stopping(1));
    expect(said(saved)).toEqual(["CLUTCH!"]);
    expect(named(saved, "dot")).toHaveLength(1);
    expect(Math.min(...named(saved, "pink").map((actor) => actor.start + actor.life))).toBe(350);
    expect(saved.badges).toEqual([expect.objectContaining({ text: "1", hot: true, life: 250 })]);
  });

  it("names an early stop and a close one, and never dims for them", () => {
    expect(said(scene(stopping(4)))).toEqual(["DEFUSED"]);
    expect(said(scene(stopping(2)))).toEqual(["CLOSE ONE"]);
    expect(named(scene(stopping(2)), "dot")).toHaveLength(0);
  });

  it("hides new rubble, then drops every piece of it", () => {
    const built = scene(exploding());
    for (const cell of blastRubble) {
      const drops = built.nudges.filter(
        (nudge) => nudge.kind === "drop" && nudge.row === cell.row && nudge.column === cell.column,
      );
      expect(drops).toHaveLength(1);
      expect(drops[0].start).toBeGreaterThan(430);
    }
    expect(named(built, "well")).toHaveLength(blastRubble.length);
    // The empty cell goes behind blocks, so its own place must count as empty.
    expect(built.solid).toEqual([]);
    expect(named(built, "cyan")).toHaveLength(blast.length);
    expect(said(built)).toEqual(["BOOM!"]);
    expect(built.blastAt).toBe(430);
    expect(built.countFrom).toBe(630);
  });
});

describe("buildCandyScene: placing and stars", () => {
  it("lands a plain piece and makes its neighbours hop away", () => {
    const built = scene(
      input({
        grid: filled([...row(5), { row: 4, column: 3 }], { kind: "normal", colorId: "green" }),
        events: [placed([{ row: 4, column: 3 }]), { type: "scoreChanged", delta: 1, score: 1 }],
      }),
    );
    const at = (kind: string) => built.nudges.filter((nudge) => nudge.kind === kind);
    expect(at("land")).toEqual([expect.objectContaining({ row: 4, column: 3 })]);
    expect(at("hop")).toContainEqual(expect.objectContaining({ row: 5, column: 3, dx: 0, dy: 1 }));
    expect(built.words).toEqual([]);
    expect(built.countFrom).toBe(0);
    expect(built.solid).toEqual([35, 40, 41, 42, 43, 44, 45, 46, 47]);
  });

  it("lets a star win the words and lands it in its slot", () => {
    const built = scene(clearing(1, { goal: { kind: "star", stars: 2 } }));
    expect(said(built)).toEqual(["2 STARS!"]);
    expect(built.starVeil).toEqual({ index: 1, until: built.goalAt + 1350 });
    expect(named(built, "star").some((star) => star.toAnchor === "star1")).toBe(true);
  });

  it("keeps CLUTCH! when a save also earns a star", () => {
    const built = scene(stopping(1, { goal: { kind: "star", stars: 1 } }));
    expect(said(built)).toEqual(["CLUTCH!", "1 STAR!"]);
  });

  it("celebrates a new best without a star", () => {
    const built = scene(clearing(1, { goal: { kind: "best" } }));
    expect(said(built)).toEqual(["NEW BEST!"]);
    expect(built.starVeil).toBeNull();
  });

  it("makes nothing for a change that was not a placement", () => {
    expect(buildCandyScene(input({ events: [{ type: "moveUndone" }] }))).toBeNull();
  });
});

describe("buildCandyScene: the continue (stage 4a)", () => {
  /** A full green board but for one hole in row 2, blasted at rows 0 and 2 and
   *  columns 0 and 2. */
  function continuing(): CandyInput {
    const previousGrid = eight.map(() =>
      eight.map((): GridCell => ({ kind: "normal", colorId: "green" })),
    );
    previousGrid[2][4] = { kind: "empty" };
    return input({
      id: "s1:t9:continue",
      previousGrid,
      events: [{ type: "reviveApplied", rows: [0, 2], columns: [0, 2] }],
    });
  }

  it("breaks every block of the blasted rows and columns, and nothing where there was none", () => {
    const built = scene(continuing());
    // 8 + 8 + 6 + 6 cells, one of them empty.
    expect(named(built, "green")).toHaveLength(27);
    expect(named(built, "pink")).toHaveLength(0);
    expect(built.id).toBe("s1:t9:continue");
  });

  it("says the big clear word and gives no points", () => {
    const built = scene(continuing());
    expect(said(built).length).toBeGreaterThan(0);
    expect(built.labels.filter((label) => label.text.startsWith("+"))).toEqual([]);
    expect(built.countFor).toBe(0);
  });
});

describe("encodeScene", () => {
  it("keeps every picture and stores each shared curve once", () => {
    const built = scene(clearing(3));
    const sent = encodeScene(built);
    expect(sent.id).toBe("s1:t1");
    expect(sent.numbers).toHaveLength(built.actors.length * ACTOR_STRIDE);
    expect(sent.numbers.every(Number.isFinite)).toBe(true);
    expect(sent.numbers[0]).toBe(CANDY_SPRITES.indexOf(built.actors[0].sprite));
    expect(sent.tracks.length).toBeLessThan(sent.numbers.length / 4);
    expect(JSON.parse(sent.text)).toMatchObject({
      words: built.words,
      nudges: built.nudges,
      kicks: built.kicks,
    });
  });
});
