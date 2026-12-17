# V2 Stage 2: Candy Effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the effects the owner approved on the private page on 2026-12-18 into the app, looking and timed the same.

**Architecture:** A pure TypeScript planner turns one committed turn into a `CandyScene`: pictures that move, words, and nudges for real board cells. A small Android view of our own, the candy stage, plays a scene on one canvas and moves the board and its cells in the same frame. Where the stage is not available (iOS, web, tests) or motion is reduced, the existing layers keep drawing.

**Tech Stack:** Expo 57 local module (Kotlin, `android.graphics.Canvas`), React Native 0.86, TypeScript strict, Jest. Offline art tool: Python 3.12 with Pillow and NumPy.

**Spec:** the approved page, whose engine is the reference for every number in this plan, and `docs/superpowers/plans/2026-12-17-v2-stage-2-look-and-feel.md`, which this plan extends between its Tasks 8 and 9.

## Why not React Native views

A triple clear shows up to about 180 pictures at once. As React Native views, each needs its own view and several animation nodes, all made on the JavaScript thread in the frame the player lands a piece. One canvas needs one message. The earlier Skia board was dropped because it redrew all 64 cells and added a large library; the stage draws only effects, is idle between them, and adds no library.

## Global Constraints

Those of the stage 2 plan stay in force, with one change: "At most 40 particles on the board" becomes **at most 320 pictures in one scene**, and only on the candy stage. The fallback layers keep their limit of 40.

- No new or upgraded app dependency. The stage is project code under `modules/`.
- No change to rules, score values, timers, piece shapes or deal order. The stage never blocks or delays input.
- Every candy effect is off under reduced motion; the existing calm layers and words play instead.
- No flashing: no picture goes from dark to bright more than once.
- Red means one thing: a fuse at 1.
- Every picture and font has a licence record before it enters the app.
- The spoken score label is always the final score.

## Review Focus

1. A second piece lands while a clear is still playing: both scenes finish, and the board ends exactly in place. (Tasks 3, 6)
2. The player restarts or goes Home during an explosion: no cell stays hidden, moved or scaled. (Tasks 3, 6)
3. An explosion turns cells to rubble that the stage hides until they fall: after the scene, every rubble cell shows. (Tasks 2, 3)
4. A build or device without the stage plays the existing effects, not none. (Task 4)
5. The app goes to the background during an effect and returns: nothing is left on screen. (Task 6)

---

### Task 1: Pictures and letters

**Files:** Create `art/effects/{build_effects.py,README.md}`, `modules/candy-stage/android/src/main/assets/candy/*`, `src/ui/effects/candy/sprites.ts`; Modify `assets/licenses/ART_LICENSES.md`; Test `__tests__/ui/candySprites.test.ts`.

**Interfaces, produced:** `CANDY_SPRITES: readonly string[]`, whose index is the sprite number sent to the stage; `spriteIndex(name: string): number`; `CANDY_PIECES: readonly { x: number; y: number; w: number; h: number }[]` (six pieces, as shares of a block).

- [x] Tests: every name in `CANDY_SPRITES` has a PNG in the stage's assets and every PNG has a name; the font file and its licence text are there; the licence page names Lilita One with the SIL Open Font License.
- [x] Run; fails. Move the approved page's picture tool in, write the files, add the licence rows. Run; passes. Commit.

### Task 2: The planner

**Files:** Create `src/ui/effects/candy/{types,tiers,encode,buildCandyScene}.ts`; Test `__tests__/ui/candyScene.test.ts`.

**Interfaces, produced:**

- `Track = readonly (readonly [number, number])[]`: time from 0 to 1 against value.
- `Actor = { sprite, tint?, layer, start, life, x, y, w, h?, turn?, spin?, vx?, vy?, gravity?, shake?, size?, tall?, alpha?, anchor?, toAnchor?, bendX?, bendY? }`. Places and sizes are in page units: the board is 320 wide with its corner at 0, 0. Layers 0 and 1 move with the board, 2 and 3 do not.
- `Nudge = { row, column, start, kind: "land" | "hop" | "drop" | "hide", dx?, dy?, power? }`, `Kick = { start, life, amount, zoom, down }`.
- `Words = { lines: { text, size, paint }[], y, start, hold }`, `Label = { text, x, y, size, color, start }`.
- `CandyScene = { id, session, actors, nudges, kicks, words, labels, badges, dim, countFrom: number, countFor: number, soundAt: number }`. `countFrom` and `countFor` say when the score starts to count and for how long; `soundAt` is when the turn's sound belongs.
- `buildCandyScene(input: { id, session, events, previousGrid, grid, placedColorId, combo, goal }): CandyScene | null`.
- `encodeScene(scene): { id, session, numbers: number[], tracks: number[], text: string }`.

Timings per 1, 2, 3 and 4 or more lines, from the page:

| Lines | Wait | Gap | Swell | Shards per cell | Shard life | Board push | Word hold |
| ----- | ---- | --- | ----- | --------------- | ---------- | ---------- | --------- |
| 1     | 0    | 20  | 100   | 6               | 400        | 3          | 640       |
| 2     | 30   | 24  | 115   | 5               | 560        | 6          | 860       |
| 3     | 90   | 27  | 130   | 4               | 800        | 10         | 1060      |
| 4+    | 110  | 27  | 130   | 4               | 840        | 12         | 1100      |

A save waits 250 ms. An explosion goes off at 430 ms.

- [x] Tests: each cleared cell has one swelling copy in its own colour, the block just placed included; cells break outward from the placed piece; counts follow the table; the same turn gives the same scene; no scene has more than 320 pictures, eight rows at once included; a save says CLUTCH!, dims the board and starts 250 ms later; every rubble cell made by an explosion is hidden and then dropped; a plain placement lands its own cells and nudges neighbours; words follow the page (NICE, GREAT, SUPER, AMAZING, UNREAL by combo; DOUBLE!; TRIPLE BLAST!; OVERLOAD!; DEFUSED; CLOSE ONE; DOUBLE DEFUSE; a star wins unless there was a save); a run event with no placement gives null; encoding keeps every field and shares equal tracks.
- [x] Run; fails. Implement. Run; passes. Commit.

### Task 3: The stage

**Files:** Create `modules/candy-stage/{expo-module.config.json,index.ts}`, `modules/candy-stage/android/{build.gradle,src/main/AndroidManifest.xml}`, `modules/candy-stage/android/src/main/java/com/blastdown/candystage/{CandyStageModule,CandyStageView,Scene,Letters,Pictures}.kt`; Test `__tests__/ui/candyStageModule.test.ts`.

**Interfaces:** Consumes `encodeScene`. Produces `CandyStageNative`, the native view or `null`, with props `scene`, `session`. The stage finds views by `nativeID`: `candy-board`, `candy-cell-R-C`, `candy-badge-R-C`, `candy-score`, `candy-star-N`.

Rules: the clock starts on the first frame after the scene arrives; cell, badge and board views are moved in the same pre-draw step as the canvas; when the last scene ends, the session changes, or the view detaches, every touched view goes back to its own place, size and visibility; no work at all between scenes; touches pass through.

- [x] Test: without the native module `CandyStageNative` is `null` and importing it does not throw.
- [x] Run; fails. Implement; build the test app; `BUILD SUCCESSFUL`. Run; passes. Commit.

### Task 4: Into the game

**Files:** Create `src/hooks/useCandyScene.ts`, `src/components/effects/CandyStage.tsx`; Modify `app/game.tsx`, `src/components/{GameBoard/GameBoard,ScoreHeader/ScoreHeader,GoalRow/GoalRow}.tsx`, `src/hooks/{useCountUp,useGameFeedback}.ts`; Test `__tests__/components/{candyStage,useCountUp,ScoreHeader}.test.tsx`, `__tests__/integration/candyGame.test.tsx`.

**Interfaces, produced:** `useCandyScene(args): CandyScene | null`, ready in the same render as its turn; `useCountUp(value, { reducedMotion, startFrom, delayMs, durationMs })`; `useGameFeedback({ ..., soundDelayMs })`.

- [x] Tests with the stage present: a clear gives the stage one scene and mounts no shards, no floating text and no praise words; the rewarded defuse and the revive still use the existing layers; the number waits for `countFrom` and lands on the exact score even when a new score arrives during the wait; the sound plays `soundAt` after the turn, and is dropped if the run is left first. Without the stage, or with reduced motion: today's layers and praise, and no delay.
- [x] Run; fails. Implement. Run; passes. Commit.

### Task 5: The piece in the hand and the combo glow

**Files:** Create `src/components/ComboHeat/{ComboHeat.tsx,index.ts}`; Modify `src/components/DragGhost/DragGhost.tsx`, `src/components/PieceTray/PieceTray.tsx`, `src/ui/pieceInteraction.ts`, `app/game.tsx`; Test `__tests__/components/{DragGhost,PieceTray,ComboHeat}.test.tsx`.

- [x] Tests: a lifted piece pops to full size and casts a soft shadow; it leans with sideways movement and never past 0.2 radians; a refused piece glides back to its slot and shakes once there; new pieces pop in one after another; the glow appears from combo 2, changes colour by combo and is gone when the combo ends; none of it runs under reduced motion.
- [x] Run; fails. Implement with `Animated` and the native driver. Run; passes. Commit.

### Task 6: Seen on a device

- [x] `npx tsc --noEmit`, `npx eslint`, `npx prettier --check` on changed files, full Jest; all pass. Build with the local script; `BUILD SUCCESSFUL`.
- [x] On the emulator record and look at, frame by frame: placing, one to three lines, a combo, an early fuse clear, a save, an explosion, a star; then a piece placed during a clear, Home during an explosion, app to background and back, reduced motion, 360x640. Keep the recordings in `qa-evidence/V2-STAGE-2/`.
- [x] Compare with the page. Fix what differs. Record the stage in `docs/DECISIONS.md` and `docs/ANIMATION_SPEC.md`. Push.
- [x] Emulator timing says nothing about phones. Report smoothness as not measured until a real phone is connected.

## Not in this plan

Sounds (Task 9 of the stage 2 plan), spoken voice, and an iOS stage: iOS keeps the existing effects until a build for it is planned.
