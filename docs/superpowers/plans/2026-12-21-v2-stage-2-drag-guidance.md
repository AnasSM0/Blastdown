# V2 Stage 2 Drag Guidance Implementation Plan

> **For agentic workers:** one task. Test first, see each test fail, whole suite
> green before each commit, rulings in the ledger
> (`.superpowers/sdd/2026-12-21-drag-guidance/progress.md`, git-ignored).

**Goal:** make a dragged block easy to aim: it stops tilting over the grid, the
grid shows where it will land, and the phone ticks when the landing spot locks.

**Why:** the owner played build 26 on 2026-12-21: "game plays well", but "it
becomes harder to place the block on the grid because it is constantly waving
around and doesnt lock on to the grid. There should be some sort of haptic and
a guidance that comes when hovering the block over the grid".

## What the owner chose (2026-12-21)

| Question     | Choice                                                                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waving       | Upright over board: the block may still lean while travelling from the shelf, and stands straight the moment it is over the grid.                                           |
| Grid guide   | Shadow + clear glow: a see-through copy of the block in the exact cells it will land in; rows and columns that would clear light up. No shadow on a spot that does not fit. |
| Block motion | Smooth, shadow snaps: the held block follows the finger smoothly; only the shadow on the grid jumps cell to cell (as in Block Blast).                                       |
| Haptic       | One light tick each time the shadow locks onto a new spot where the block fits. Nothing on spots that do not fit.                                                           |

## How it works today

- `src/hooks/usePieceDrag.ts` `handleDragMove`: over the board the ghost is
  moved to `snappedPoint` (the cell-snapped point), so the held block itself
  jumps cell to cell. `dragOrigin` changes only when the mapped cell changes.
- `src/components/DragGhost/DragGhost.tsx`: `moveTo(x, y, fingerX)` adds finger
  speed to a lean of up to `LEAN_LIMIT` (0.2 rad) at all times, over the board
  too. This is the waving.
- `app/game.tsx` ~line 407: during a drag the board gets
  `{ ...dragPreview, cells: [], conflictCells: [] }`, so no landing cells are
  drawn. The comment there says the ghost was meant to be the only silhouette.
  The board can already draw landing cells (`GameBoard` `previewMap`,
  `GridCell` `previewState` `"valid"` tinted with `previewColorId`) and the
  lanes that would clear (`GameBoard` ~lines 275-298, and the stage's `ready`
  tremble). The tap-then-place path uses them.
- No haptic fires while hovering. `piecePickup` (pick-up) and `validPlacement`
  (drop) do.
- The tutorial (`TutorialView`) uses the same hook, ghost and board.

## Global constraints

- No rule change: where a block may land, and which cell a finger position
  maps to (`stableDragOriginFromFinger` and its stickiness), stay as they are.
  The drop lands exactly where the shadow shows.
- The ghost's position stays a native-driven value set through the ref: no
  per-frame React state. The board re-renders only when the landing cell or
  its validity changes, as now.
- Fabric trap: do not add or remove a native-driven `transform` on a live view.
  Standing upright is the lean value going to 0, not the rotate leaving the
  style.
- Reduced motion: no lean at all (as now); the shadow, the clear glow and the
  tick still work, since none of them is motion.
- The tick obeys the Haptics switch and makes no sound.
- Timing and strength values go in `src/config/`.
- Nothing is installed or downloaded.

## Task 1: Drag guidance

**Files:** `src/hooks/usePieceDrag.ts`, `src/components/DragGhost/DragGhost.tsx`,
`src/ui/pieceInteraction.ts`, `app/game.tsx`,
`src/components/Tutorial/TutorialView.tsx`, `src/services/feedback/*` (a
haptic-only way to tick), `src/config/`, tests beside each.

**Interfaces (builder may rename, ledger it):**

- `DragGhostHandle.moveTo(x, y, fingerX?, overBoard?: boolean)`: when
  `overBoard` is true the lean target is 0 and incoming finger speed is not
  added, so the block settles upright through the existing `nextLean` easing
  and stays upright while it is over the grid.
- `usePieceDrag` gains `onLock?: (origin: CellPosition) => void`, called when
  the landing cell changes to a spot where the piece fits (including the first
  one). The hook already knows the cell changed; fitting is asked of the
  controller's own preview, not re-implemented.
- A haptic-only tick (pattern `"selection"`), not closer together than
  `HOVER_TICK_MIN_GAP_MS` (start at 45).

- [ ] **Step 1, failing tests.**
  - `usePieceDrag`: over the board the ghost is moved to the finger point, not
    the snapped point; `dragOrigin` still reports the snapped cell.
  - `DragGhost` / `pieceInteraction`: with `overBoard` true, finger movement
    adds no lean and an existing lean decays to 0; off the board it leans as
    before; reduced motion never leans.
  - Game screen: while dragging over a fitting spot the board gets that spot's
    cells as a valid preview in the piece's colour; over a spot that does not
    fit it gets no cells; the lanes that would clear are still passed.
  - Game screen: one tick per change to a new fitting spot; none for a spot
    that does not fit; none when the cell did not change; none with Haptics
    off; two changes inside the minimum gap give one tick; no sound is asked
    for.
  - Tutorial: the same shadow shows while its block is dragged.
- [ ] **Step 2.** Run them, see each fail for the right reason.
- [ ] **Step 3.** Implement. The held block and the shadow now show together,
      so decide on the emulator whether the block needs to be a little more
      see-through over the grid for the shadow to read (today
      `DRAG_GHOST_OPACITY` 0.85); if changed, put the value in config and
      ledger it. A spot that does not fit keeps today's signal on the held
      block (fade and dashed edge) and shows no shadow.
- [ ] **Step 4.** Whole suite, type check, lint, prettier. Commit
      `feat(drag): landing shadow, upright over the board, tick on lock`.
- [ ] **Step 5.** Test build (versionCode 27), copied over
      `qa-evidence/V2-STAGE-2/BlastDown-V2-play-fixes-test.apk` (keep build 26
      as `…-build26-test.apk`). Emulator, screenshots from 90 up in
      `qa-evidence/V2-STAGE-2/play-fixes/`:
  - a slow drag across the grid, several frames: block smooth and upright,
    shadow in whole cells, in the piece's colour, readable on Bright dusk;
  - a spot that would clear a row: the lane glow shows together with the
    shadow, and is easy to see;
  - a spot that does not fit: no shadow, held block faded;
  - a piece with a fuse: its badge reads on the held block;
  - letting go: the block lands exactly in the shadow's cells;
  - Reduced motion on: shadow still shows;
  - the tutorial drag;
  - 360x640 at font scale 1.3.
    The tick cannot be felt on an emulator: say so, and check by log or counter
    that it fires once per new fitting spot.

**Done means:** suite green, build 27 made, screenshots taken, and a report
that says plainly what was seen, what was not checked (the feel of the tick,
a real phone), every ruling, and anything that did not fit.

## Review focus

1. Fast drags: many cell changes a second must not queue ticks or re-render
   the board more than once per cell change.
2. A drag that leaves the grid and comes back: shadow goes, block may lean
   again, first fitting spot on return ticks.
3. A drag cancelled by the system (call, notification shade): shadow and tick
   state are cleared.
4. Dropping on the same frame the cell changes: lands where the shadow last
   showed.
5. Board edge and corners: shadow never draws outside the grid.
