# V2 Stage 2: Look and Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make BlastDown stop feeling flat: a warm, juicy look, clears that break blocks apart, better sounds, and a score target in every run.

**Architecture:** Rules, scoring and timers do not change. Targets are pure functions over the score. Effects extend the existing pure `buildEffectPlan`. Blocks become small pre-made pictures drawn by React Native `Image`, and the same pictures are used in the mockups, so the owner approves what ships.

**Tech Stack:** Expo 57, React Native 0.86 `Animated`, TypeScript strict, expo-audio, Jest. Offline art and sound tools: Python 3.12 with Pillow and NumPy, ffmpeg.

**Spec:** the owner-approved product vision of 2026-12-17, stage 2, summarised in `docs/PRD.md` under "V2 Scope". Execution: inline in one session, one fresh reviewer at the end, as in stage 1.

## Global Constraints

- No new or upgraded app dependency. No ad, consent, analytics provider or release setting change. No spending.
- No change to rules, score values, timers, piece shapes or deal order.
- The owner chooses the look from mockups and the sounds by listening. Neither goes into the app before that choice.
- The look changes as a whole screen: background, board, empty cell, block, rubble, fuse number, tray, HUD, menus. Never the block alone. Two block-only redesigns were rejected in October 2026 for being bulky and cartoonish.
- Red means one thing: a fuse at 1. No block uses red.
- Every effect is gated by reduced motion. No flashing. At most 40 particles on the board.
- Nothing blocks input. Effects and the score count-up play over a board that already accepts the next move.
- Every sound and picture has a licence record before it enters `assets/`. Only CC0 or project-made files.
- No rounded, clipped view inside an animated parent (Android draws it black, `docs/DECISIONS.md` 2026-07-22).
- The optional Skia renderer stays off and does not get the new look.

## Review Focus

1. The player places the next piece while the score is still counting: the number must land on the exact score. (Task 4)
2. An explosion takes the score back below a star, then it is passed again: the star is celebrated once per run. (Task 3)
3. A saved run is reopened above a star or with old block colours: it opens normally and celebrates nothing. (Tasks 3, 7)
4. A run from the old rules is finished: no stars, because scores are not comparable. The target is Classic best. (Task 3)
5. A 360x640 phone with 130% text: the target row fits and the board neither shrinks nor moves when a combo starts. (Task 4)

---

## Part A: choices and work that needs no choice

Tasks 1 to 6 run without stopping. Then the work stops once for the owner's two choices.

### Task 1: Three looks and the choice page

**Files:** Create `art/blocks/bake_blocks.py`, `art/blocks/looks.json`; choice page source in `.local/tmp/v2s2/choice/` (not committed).

**Interfaces, produced:** `python art/blocks/bake_blocks.py --look <id> --out <dir>` writes `cyan.png`, `purple.png`, `amber.png`, `green.png`, `pink.png`, `rubble.png`, each 168x168 RGBA. `looks.json` holds, per look: five block colours, corner radius, background, board, empty cell, HUD, text and accent colours.

| Look                  | Idea                                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `warm`                | Today's flat bright blocks, soft corners, warm dark plum background. Closest to the blocks restored in October |
| `gloss` (recommended) | Smooth bright blocks with one soft top highlight and a darker lower edge. No thick bevel, no texture           |
| `candy`               | Jelly-like blocks with inner shine, closest to Royal Match, and closest to what was rejected in October        |

- [ ] Write the bake script. All looks share starting colours blue `#2FA8FF`, purple `#A45CFF`, amber `#FFB21F`, green `#35CC6B`, pink `#FF6FB1`, background `#1A1014` to `#2A1620`.
- [ ] Check in the script that every file is 168x168, under 40 KB, and has an opaque centre; it exits non-zero otherwise.
- [ ] Build one private page that shows each look as a full game screen in the same moment: fused, plain and rubble cells, a fuse at 1, a held piece, the tray, the target row, then a line clear, a triple clear and a last-second save that replay on tap. Include a home screen for each look.
- [ ] Check the page at 360 and 412 px width and commit the script and `looks.json`.

### Task 2: Sound candidates on the same page

**Files:** Create `art/audio/build_sounds.py`, `art/audio/sources/` (only the CC0 files used) and `art/audio/README.md`.

**Interfaces, produced:** `python art/audio/build_sounds.py --set <a|b> --out <dir>` writes the 18 existing effect names plus `star.wav`: 16-bit PCM, 44.1 kHz.

- Set A: the soft mallet set prepared on 22 October, from Kenney CC0 recordings and generated notes.
- Set B: new and punchier. Layered CC0 recordings with generated tones: pop for pickup, solid knock for placing, glass-like break plus a rising chord for clears, distinct rising chime for a save, deep soft boom for explosions.
- Music: "Cozy Puzzle In-Game 1" by MintoDog (CC0), chosen by the owner on 22 October 2026, next to the current loop.

- [ ] Write the script. It fails if a clip peaks above -1 dBFS, starts with more than 10 ms of silence, or is longer than 1.6 s.
- [ ] Add to the page: current, A and B side by side for seven groups (pick up and place, clears from one to four lines with rising combo, save, explosion, warnings, star and best and game over, music), and a short "typical minute" for each set.
- [ ] State on the page that the sounds were checked by measurement only. Claude cannot hear them, so the owner's ears decide.
- [ ] Commit the script, the used sources and their licence text.

### Task 3: Star targets

**Files:** Modify `src/config/balance.ts`, `src/ui/praise.ts`, `src/hooks/usePraiseCelebration.ts`, `src/services/feedback/{types,catalog,turnFeedback}.ts`, `src/hooks/useGameFeedback.ts`, `src/services/audio/{types,sfxAssets}.ts`, `src/config/audioManifest.ts`, `app/game.tsx`; Create `src/ui/runGoal.ts`, `src/hooks/useRunGoal.ts`; Test `__tests__/ui/runGoal.test.ts`, `__tests__/components/useRunGoal.test.tsx`, `__tests__/ui/{praise,semanticFeedback}.test.ts`.

**Interfaces, produced:**

- `STAR_SCORES = [1_000, 3_000, 7_000] as const`.
- `starsFor(score: number): 0 | 1 | 2 | 3`.
- `resolveRunGoal({ score, best, classic }): RunGoal`, where `RunGoal = { kind: "star" | "best" | "done"; target: number; from: number; stars: 0 | 1 | 2 | 3 }`.
- `type GoalMoment = { kind: "star"; stars: 1 | 2 | 3 } | { kind: "best" }`.
- `useRunGoal({ score, best, classic, sessionGeneration, turn }): { goal: RunGoal; moment: GoalMoment | null }`. The moment is available in the same render as its turn.
- Optional `goal: GoalMoment | null` input on `resolveTurnFeedback` and `resolvePraiseForTurn`; new cues `starReached` (asset `star`, priority 86) and `bestPassed` (asset `newBest`, priority 87).

Where the numbers come from: 1,000 simulated runs per test player on the shipped rules. A simple line-clearing player passes 1,000 in 77% of runs, 3,000 in 38% and 7,000 in 9%. A careful player passes them in 85%, 54% and 26%. Random legal moves pass them in 35%, 5% and 0%. These players are programs, not people, so the values are provisional and stay in one place.

- [ ] Write the failing tests:

```ts
expect([999, 1_000, 2_999, 3_000, 7_000].map(starsFor)).toEqual([0, 1, 1, 2, 3]);
expect(resolveRunGoal({ score: 1_200, best: 500, classic: false })).toEqual({
  kind: "star",
  target: 3_000,
  from: 1_000,
  stars: 1,
});
expect(resolveRunGoal({ score: 7_500, best: 9_000, classic: false })).toEqual({
  kind: "best",
  target: 9_000,
  from: 7_000,
  stars: 3,
});
expect(resolveRunGoal({ score: 9_100, best: 9_000, classic: false }).kind).toBe("done");
expect(resolveRunGoal({ score: 1_200, best: 2_864, classic: true })).toEqual({
  kind: "best",
  target: 2_864,
  from: 0,
  stars: 0,
});
```

- [ ] Hook tests: 980 to 1,040 gives one star moment; 1,040 to 990 to 1,060 gives no second one; 900 to 3,100 in one turn gives only `stars: 2`; mounting at 3,500 gives none; a new `sessionGeneration` starts again; passing a best of 0 gives no "best" moment.
- [ ] Priority tests: a save at fuse 1 beats a star in both sound and praise; a star beats a line clear; an explosion beats everything. Praise text is `1 STAR!`, `2 STARS!`, `3 STARS!`, `NEW BEST!`.
- [ ] Run them; they fail. Implement. `star.wav` is a copy of the current `newBest.wav`, with its licence row, until the owner chooses sounds. Run them; they pass. Commit.

### Task 4: Target row, steady board, score count-up

**Files:** Create `src/components/GoalRow/{GoalRow.tsx,index.ts}`, `src/hooks/useCountUp.ts`; Modify `src/components/ScoreHeader/ScoreHeader.tsx`, `src/components/ComboIndicator/ComboIndicator.tsx`, `src/components/ResultsScreen/ResultsView.tsx`, `app/game.tsx`, `app/results.tsx`; Test `__tests__/components/{GoalRow,useCountUp,ScoreHeader,ResultsView,responsiveA11y}.test.tsx`.

**Interfaces:** Consumes `RunGoal`, `starsFor`. Produces `GoalRow({ goal, reducedMotion })`, a 20 px high row with three stars, a progress bar and the target number; `useCountUp(value: number, { reducedMotion, startFrom? }): number`.

- [ ] Count-up tests with fake timers: 100 to 400 shows a value in between, then exactly 400; a change to 520 halfway continues from the shown value and ends at exactly 520; a drop, or reduced motion, shows the new value at once. Duration is 250 ms plus 1 ms per point, at most 600 ms.
- [ ] Header tests: the spoken label is always the final score; the combo slot keeps its height when `combo` is 0, so the header height is the same with and without a combo; the target row speaks "1 star. Next star at 3,000".
- [ ] Results tests: shows the stars for the final score and either `NEW BEST!`, "`N` to your best" or "`N` to the next star"; a classic run shows no stars; Play Again works during the count-up.
- [ ] Layout test at 360x640 with 1.3 text scale: the row fits on one line and the board keeps its current size, or loses at most 8 px.
- [ ] Run them; they fail. Implement. Run them; they pass. Commit.

### Task 5: Clears that break blocks apart

**Files:** Modify `src/ui/effects/eventEffects.ts`, `src/components/effects/{ClearPresentationLayer,EffectsLayer,EffectStack}.tsx`, `src/hooks/useEventAnimator.ts`, `docs/ANIMATION_SPEC.md`; Test `__tests__/ui/lineClearPresentation.test.ts`, `__tests__/components/ClearEffectsLayer.test.tsx`.

**Interfaces, produced:** `ClearShard = { key: string; cell: CellPosition; angle: number; distanceCells: number; sizeRatio: number; delayMs: number; colorId: string | null }` (`null` is rubble); `ClearPresentation.shards: ClearShard[]`; `EffectPlanContext.placedColorId?: string`, needed because the piece just placed is not in the previous grid.

| Lines | Shards | Travel (cells) | Size (of a cell) | Board push     |
| ----- | ------ | -------------- | ---------------- | -------------- |
| 1     | 24     | 0.9            | 0.22             | 1.5 px, 120 ms |
| 2     | 32     | 1.2            | 0.26             | 3 px, 170 ms   |
| 3     | 40     | 1.5            | 0.30             | 5 px, 250 ms   |
| 4+    | 40     | 1.8            | 0.34             | 7 px, 350 ms   |

The strongest clear stays below the weakest explosion (8 px).

- [ ] Plan tests: shard counts match the table; each shard has the colour of the block it came from, including the block just placed; delays follow the direction of the line; the same events give the same shards; reduced motion gives none; shards plus explosion fragments never exceed `MAX_BOARD_PARTICLES`, and explosion fragments are kept first.
- [ ] Layer tests: shards share the single existing `elapsed` value, use the native driver, ignore touches, and are gone by `recoveryEndMs`.
- [ ] Run them; they fail. Implement: shards start as their cell is released, fly out, fall slightly, shrink and fade. Run them; they pass. Update the spec page and commit.

### Task 6: The last-second save

**Files:** Modify `src/ui/effects/eventEffects.ts`, `src/components/effects/EffectsLayer.tsx`, `src/ui/praise.ts`; Create `src/components/effects/SavePresentationLayer.tsx`; Test `__tests__/components/SavePresentationLayer.test.tsx`, `__tests__/ui/{eventEffectsPlan,praise}.test.ts`.

**Interfaces, produced:** `DefuseEffect.remainingTurns: number`; `DefuseEffect.save: boolean`, true only when `remainingTurns === 1`.

- [ ] Tests: a fuse saved at 1 sets `save` and gives the largest praise tier (4) with `CLUTCH!`; at 2 or more it does not; two saves in one turn draw one ring each and one praise; reduced motion shows the text and a still ring only; the rewarded Defuse button never counts as a save.
- [ ] Run them; they fail. Implement: the saved piece glows once, and one ring spreads from it for 500 ms. One rise and one fall, no flashing. Run them; they pass. Commit.

### Owner choice

- [ ] Publish the private page and ask for two choices: the look, and a sound set for each group. Stop here. If no look is right, change the page and ask again; do not build a rejected one.

---

## Part B: put the choices into the app

### Task 7: Blocks and board

**Files:** Create `assets/blocks/*.png`, `assets/licenses/ART_LICENSES.md`, `src/ui/blockSprites.ts`; Modify `src/config/balance.ts`, `src/ui/{theme,themes,blockSurface,boardChrome}.ts`, `src/components/{BlockSurface,RubbleSurface,GridCell,PieceTray,DragGhost,FuseMark,TimerBadge}/*.tsx`, `docs/STYLE_GUIDE.md`; Test `__tests__/ui/{blockSprites,themes}.test.ts`, `__tests__/components/{GridCell,PieceTray}.test.tsx`, `__tests__/domain/{handGeneration,storageSchemas}.test.ts`.

**Interfaces:** Consumes `looks.json` and the bake script. Produces `PIECE_COLOR_IDS = ["cyan", "purple", "amber", "green", "pink"]`, `blockSprite(colorId: string): ImageSourcePropType | null`, and `BlockSurface` prop `sprite?: ImageSourcePropType | null`.

Five colours instead of three is part of the look. A colour has no effect on play, and each piece still uses one random draw for it, so the same seed still deals the same shapes.

- [ ] Tests: a fixed seed deals the same shapes, order and fuses as before; a saved run with the three old colours loads unchanged; every colour and rubble has a picture; pictures use `fadeDuration={0}` and keep a solid colour underneath, so a block is never invisible; all other states (critical, selected, disabled, valid and invalid preview) stay distinguishable without colour; the fuse number has at least 4.5:1 contrast with its badge.
- [ ] Run them; they fail. Implement with the approved values. The default theme keeps its stored id `neon-reactor`, so saves stay valid. Run them; they pass. Commit.

### Task 8: Background, menus and words

**Files:** Modify `src/components/ReactorBackground/ReactorBackground.tsx`, `src/components/{HomeScreen,ResultsScreen,SettingsScreen,Tutorial,modals}/*.tsx`, `src/components/{BoardDangerLighting,RewardedActionButton}/*.tsx`, `app.config.ts` (launch screen colour only); Test the matching files in `__tests__/components/`.

- [ ] Tests: no screen shows "NEON REACTOR", "REACTOR 08×08" or "RUN TELEMETRY"; every text and button passes 4.5:1 contrast on the new background; all existing button labels and test ids are unchanged.
- [ ] Run them; they fail. Implement: the approved background replaces the grid and brackets; PLAY and CONTINUE stay, and the words around them become plain ("NEW GAME", "PICK UP WHERE YOU LEFT OFF", "YOUR RUN"); the danger rim around the board keeps its behaviour in the approved colours and must not tint the cells. The app icon and store pictures stay for stage 5.
- [ ] Run them; they pass. Commit.

### Task 9: Sounds and music

**Files:** Replace `assets/audio/*.wav`; Create `assets/audio/music-loop.m4a`; Delete `assets/audio/music-loop.wav`, `scripts/generate-audio-assets.cjs` if nothing it makes is kept; Modify `src/config/audioManifest.ts`, `src/services/audio/sfxAssets.ts`, `assets/licenses/AUDIO_LICENSES.md`; Test `__tests__/services/audioProductionAssets.test.ts`.

- [ ] Tests: every file in `assets/audio/` has exactly one licence row with source, creator and licence; effects keep their format, peak and silence limits; clears get louder from one to four lines; the music file is under 1.7 MB.
- [ ] Run them; they fail. Install exactly the groups the owner chose. Run them; they pass.
- [ ] On the emulator, check that the music loop repeats without a gap and that sound still plays after Home then Continue, where an October recording came out silent. Commit.

### Task 10: Check, review, phone build

- [ ] Run `npx tsc --noEmit`, `npx eslint src app __tests__`, `npx prettier --check` on changed files and the full Jest suite; all pass. Run the simulator parity check (`--parity 200`); 0 mismatches.
- [ ] Give the whole branch to one fresh reviewer on the most capable model, with this plan and its Review Focus. Fix what matters, each fix with a test that failed first.
- [ ] Build the test app with the local script and test ads, version code 8. Confirm `BUILD SUCCESSFUL` in the log.
- [ ] Play it on the emulator: upgrade over stage 1 with a saved run, clears of one to three lines, a save, an explosion, a star, a new best, results, reduced motion, 360x640 with 130% text. Keep screenshots and a recording in `qa-evidence/V2-STAGE-2/`.
- [ ] Emulator timing says nothing about phones. If the owner connects the slowest phone by cable and agrees, record frame times there during clears. Otherwise report smoothness as not measured.
- [ ] Record the look, the sounds, the star values and the accepted stage 1 in `docs/DECISIONS.md`, push the branch, and give the owner the build with one question: does it still feel flat?

## Not in this stage

Daily Puzzle, streak and stats (stage 3); spoken voice lines; levels, coins or extra themes; app icon and store pictures (stage 5); any rule change. Merging to `master` needs a separate yes.
