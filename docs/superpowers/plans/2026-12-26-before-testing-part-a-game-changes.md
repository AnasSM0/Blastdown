# Before-Testing Package, Part A (Game Changes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give a new player a played tutorial, a fair and stated deal, a free
first Freeze and Defuse, a reachable first Daily star, an ending that shows why
the run ended with one-tap replay, and a page that shows what the game already
saves about them.

**Architecture:** Rule changes stay in the pure layer (`src/domain/`,
`src/config/`) and are proven there first; screens only read them. Nothing in
this part touches `app.config.ts`, native code or `android/`, so the whole
part can reach a phone as a test update. No saved field changes meaning; the
one new saved field is optional, so runs saved by build 33 stay valid.

**Tech Stack:** TypeScript strict, React 19, React Native 0.86, expo-router,
Jest 29. No new library.

**Spec:** `docs/superpowers/specs/2026-12-26-before-testing-package-design.md`
(approved by the owner on 2026-12-26), Part A. Read it first; where this plan
and the spec disagree, the spec wins. Part B (icon, store pictures, store and
privacy text) is a separate plan and is not built here.

## Global Constraints

- **Branch:** `feat/v2-before-testing-package`. Check
  `git branch --show-current` before every commit. No merge, no force-push, no
  test update push (`scripts/test-updates.cjs`); the planner pushes the update
  after review.
- **No new dependency, no native change.** Nothing under `android/`, nothing in
  `app.config.ts`. If either seems needed, stop and tell the planner.
- **No new statistics events** and no change to `SENT_EVENT_NAMES` or to any
  existing event's fields. The tutorial keeps its six step ids (1 to 6) and its
  present events.
- **Dealing never learns about the player.** `generateHand` and
  `buildDailyDeal` may receive only what they receive today plus one boolean,
  `firstRun`. Never score, profile, totals, advertisement or purchase state.
- **Saved data keeps working.** A profile, settings, Daily record, active run
  and Daily run saved by build 33 must load unchanged. Do not rename saved
  fields (`rewardedFreezeUses` and `rewardedDefuseUses` keep their names though
  they now count free uses too).
- **Copy is exact.** On-screen words in this plan and in the spec are used
  letter for letter. Numbers are formatted with `toLocaleString("en-US")` as
  elsewhere.
- **Look and motion:** existing theme tokens, Lilita One and Nunito at weight
  400 only, existing `PressableFeedback`, existing sounds. Every new motion
  honours `useEffectiveReducedMotion()`.
- `AGENTS.md` applies: no `any`, a test for every behaviour change, commits as
  `type(scope): summary`, stage named files only (never `git add -A`). Leave
  the untracked folders at the repository root alone. On Windows use
  `git grep`, not `grep`.
- Each task ends with `npx jest --silent`, `npx tsc --noEmit` and
  `npx eslint src app __tests__ scripts` all clean, then a commit.

## Review Focus

1. **A fresh install's first run really is gentle.** The controller builds a
   run at mount, before the profile may have loaded. The run a first-time
   player actually plays must carry `firstRun`. (Test in Task 1.)
2. **A run saved by build 33 with rescues already used.** `rewardedFreezeUses`
   1 means the free Freeze is spent, not that a free one is still owed; a run
   at the old limit (3 and 2) still loads. (Tests in Task 2.)
3. **A Daily try that crosses the version date.** A try started under version
   1 and finished inside the grace hours of the next day is starred by version
   1's rule, from `run.versionId`, never by the date it ends on. (Test in
   Task 3.)
4. **The ending under interruption.** Game over while a reward is pending or
   an effect is still playing; PLAY AGAIN tapped twice; a first-ever run (best
   0); a score that only equals the best. (Tests in Task 5.)
5. **My Progress with nothing saved, and across month edges.** A profile with
   no runs and a Daily record with no results; a month with results only at
   its start; the earliest and latest months cannot be stepped past. (Tests in
   Task 6.)

---

### Task 1: First-run mark and the dealing promise (spec A5 tests, A7)

**Files:**

- Modify: `src/config/balance.ts`, `src/domain/gameTypes.ts`,
  `src/domain/handGeneration.ts`, `src/domain/game.ts`,
  `src/hooks/useGameController.ts`, `src/state/GameSessionProvider.tsx`,
  `src/services/storage/schemas.ts`
- Test: `__tests__/domain/fairDealing.test.ts` (new),
  `__tests__/domain/handGeneration.test.ts`,
  `__tests__/domain/storageSchemas.test.ts`,
  `__tests__/integration/firstRun.test.tsx` (new)

**Interfaces:**

- Produces:
  - `FIRST_RUN_FUSE_FREE_HANDS = 2` in `src/config/balance.ts`.
  - `GameState.firstRun?: true` (present only on a player's first run).
  - `HandGenerationOptions.firstRun?: boolean`.
  - `createInitialGameState(seed: string, now: number, options?: { firstRun?: boolean }): GameState`.
  - `useGameController` option `isFirstRun?: () => boolean` (default
    `() => false`), read each time a new normal run is created.

- [ ] **Step 1: Write the failing dealing tests** in
      `__tests__/domain/fairDealing.test.ts`:
  - `"a first run's first two hands carry no fuse"`: for 50 seeds,
    `generateHand(rng, { refillIndex: 0, turn: 1, firstRun: true })` and
    `refillIndex: 1` give hands where every piece has `live === false`.
  - `"a first run's third hand follows the normal schedule"`: over 200 seeds
    with `refillIndex: 2, turn: 7, firstRun: true`, at least one hand has a
    `live` piece.
  - `"without the mark, hands are exactly as before"`: for 50 seeds,
    `generateHand(rng, opts)` deep-equals
    `generateHand(rng, { ...opts, firstRun: false })` at `refillIndex` 0, 1, 5.
  - `"the next hand does not depend on score, totals or rescue use"`: build two
    `GameState`s from the same seed that differ in `score`, `combo`,
    `bestCombo`, `linesCleared`, `piecesPlaced`, `piecesDefused`, `explosions`,
    `rubbleCleared`, `rewardedFreezeUses`, `rewardedDefuseUses`, `undoUses`
    and `startedAt`; place the same last hand piece at the same cell in both
    with `placePiece`; `expect(a.state.hand).toEqual(b.state.hand)`.
  - `"dealing is told one thing about the player"`:

    ```ts
    const told: Record<keyof HandGenerationOptions, true> = {
      handSize: true,
      refillIndex: true,
      turn: true,
      grid: true,
      categories: true,
      firstRun: true,
    };
    expect(Object.keys(told).sort()).toEqual([
      "categories",
      "firstRun",
      "grid",
      "handSize",
      "refillIndex",
      "turn",
    ]);
    ```

  - `"dealing code imports nothing about the player"`: read
    `src/domain/handGeneration.ts` and `src/domain/daily/dailyDeal.ts` as text;
    every `from "..."` path matches `^\.\.?/` and none contains `state`,
    `services`, `profile`, `ads`, `hooks` or `components`.

- [ ] **Step 2: Run** `npx jest __tests__/domain/fairDealing.test.ts`.
      Expected: FAIL (`firstRun` is not a known option; the fuse tests fail).

- [ ] **Step 3: Implement.** In `generateHand`, when
      `options.firstRun === true && refillIndex < FIRST_RUN_FUSE_FREE_HANDS`, skip
      `drawFuseSlots` and return no fuse with `nextRngState: drawn.nextState`.
      `createInitialGameState` passes the option on and sets `firstRun: true` on
      the state only when it is true. Both later `generateHand` calls in
      `src/domain/game.ts` pass `firstRun: state.firstRun === true`.
      `createDailyGameState` is not touched.

- [ ] **Step 4: Saved-run test, then schema.** In
      `__tests__/domain/storageSchemas.test.ts` add: a valid active run with
      `firstRun: true` passes validation and comes back with `firstRun: true`; one
      with `firstRun: false` or `"yes"` is rejected; one without the field stays
      valid (the build 33 shape). Run it, watch it fail, then accept the optional
      field in `src/services/storage/schemas.ts` without changing the run save
      version.

- [ ] **Step 5: Wire the mark.** `useGameController` reads `isFirstRun()` at
      both places it calls `createInitialGameState`. `GameSessionProvider` passes
      `() => profile loaded and profile.totalRuns === 0`; an unloaded profile
      answers `false`. Then make sure the run a first-time player actually plays
      is created after the profile is known (Review Focus 1); if the mount-time run
      can be the one played, re-create it once the profile loads and nothing has
      been placed.

- [ ] **Step 6: Integration test** `__tests__/integration/firstRun.test.tsx`:
      with a default profile (`totalRuns` 0), the run on the game screen has
      `state.firstRun === true` and no `live` piece in its first hand; with
      `totalRuns` 3, `state.firstRun` is `undefined`. Run, expect PASS.

- [ ] **Step 7: Run the three checks. Expected: all clean;**
      `dealUnchangedByColours.test.ts` and `livelyStart.test.ts` unchanged and
      passing.

- [ ] **Step 8: Commit** `feat(domain): no fuse in a first run's first two hands, and tests that pin fair dealing`.

---

### Task 2: One free Freeze and one free Defuse per run (spec A6)

**Files:**

- Modify: `src/config/balance.ts`, `src/domain/powerUpLimits.ts`,
  `src/domain/selectors.ts`, `app/game.tsx`, and the rescue button component
  under `src/components/RewardedActionButton/` only if it needs a prop it
  lacks
- Test: `__tests__/domain/powerUps.test.ts`,
  `__tests__/domain/rewardSelectors.test.ts`,
  `__tests__/domain/storageSchemas.test.ts`, the game-screen integration test
  that already covers the free Undo

**Interfaces:**

- Produces:
  - `FREE_FREEZES_PER_RUN = 1`, `FREE_DEFUSES_PER_RUN = 1`;
    `MAX_REWARDED_FREEZES_PER_RUN` becomes `2`, `MAX_REWARDED_DEFUSES_PER_RUN`
    becomes `1`.
  - `freezeLimit(state)` = free + rewarded = 3; `defuseLimit(state)` = 2
    (totals unchanged; a Daily still returns its kit).
  - `freeFreezeLimit(state: RunKind): number`,
    `freeDefuseLimit(state: RunKind): number` (the Daily returns its kit, as
    `freeUndoLimit` does).
  - `nextFreezeIsFree(state: GameState): boolean` =
    `state.rewardedFreezeUses < freeFreezeLimit(state)`;
    `nextDefuseIsFree(state: GameState): boolean` likewise.

- [ ] **Step 1: Failing rule tests.** In `rewardSelectors.test.ts`:
      `freezeLimit({})` is 3 and `defuseLimit({})` is 2 (pin the totals);
      `nextFreezeIsFree` is true at 0 uses and false at 1 and 2;
      `nextDefuseIsFree` is true at 0 and false at 1; in a Daily state both follow
      `DAILY_FREE_KIT`. In `storageSchemas.test.ts`: a normal run with
      `rewardedFreezeUses: 3, rewardedDefuseUses: 2` is still valid, and 4 or 3 is
      rejected (Review Focus 2).
- [ ] **Step 2: Run them.** Expected: FAIL (`nextFreezeIsFree` is not defined).
- [ ] **Step 3: Implement** the constants, limits and selectors.
- [ ] **Step 4: Failing screen test.** In the game-screen integration test,
      beside the free-Undo case: with a lit fuse and no uses spent, pressing
      Freeze applies it without calling the advertisement service and
      `rewardedFreezeUses` becomes 1; the second press asks the service. The same
      two cases for Defuse through its confirm step. The buttons carry
      `free: true` then `rewarded: true`, as Undo's does.
- [ ] **Step 5: Implement in `app/game.tsx`**, following `handleUndo` and the
      Undo button's `free` / `rewarded` props exactly. A free use sends no
      advertisement event. A Daily is unchanged (`free` is already true there).
- [ ] **Step 6: Run the three checks. Expected: all clean.**
- [ ] **Step 7: Commit** `feat(game): first Freeze and first Defuse of a run are free`.

---

### Task 3: The first Daily star (spec A2)

**Files:**

- Modify: `src/config/daily.ts`, `src/domain/daily/dailyPuzzle.ts`,
  `src/state/DailyProvider.tsx`, `app/daily-results.tsx`,
  `src/components/DailyResults/DailyResultsView.tsx`
- Create: `__tests__/domain/daily/starReport.test.ts`
- Test: `__tests__/domain/daily/dailyPuzzle.test.ts`,
  `__tests__/domain/daily/dailyGolden.test.ts`,
  `__tests__/components/DailyResultsView.test.tsx`,
  `__tests__/integration/dailyResults.test.tsx`

**Interfaces:**

- Produces:
  - `DailyVersion.allPlacedStar: boolean`. Version 1 gets `false`.
  - A second entry in `DAILY_VERSIONS`:
    `{ ...version 1's values, id: 2, fromDate: "2026-12-29", allPlacedStar: true }`
    written out in full, not spread.
  - `dailyStars(score: number, allPlaced: boolean, version: DailyVersion): 0 | 1 | 2 | 3`.
    Score stars as today; when `version.allPlacedStar && allPlaced`, at least 1.

**The date.** `2026-12-29` assumes the test update is pushed on or before
2026-12-27. If the build finishes later, say so in the hand-back; the planner
moves the date before pushing. Do not pick another date yourself.

- [ ] **Step 1: Failing tests** in `dailyPuzzle.test.ts`:
  - version 1: `dailyStars(2000, true, v1)` is 0 (old rule kept for played
    days).
  - version 2: `dailyStars(1923, true, v2)` is 1; `dailyStars(1923, false, v2)`
    is 0; `dailyStars(2600, false, v2)` is 1; `dailyStars(2900, true, v2)` is
    2; `dailyStars(3300, false, v2)` is 3.
  - `dailyVersionFor("2026-12-28").id` is 1 and
    `dailyVersionFor("2026-12-29").id` is 2.
  - `dailyGolden.test.ts`: every pinned puzzle for a date before 2026-12-29 is
    unchanged (the existing pins must pass untouched).
- [ ] **Step 2: Run.** Expected: FAIL on the new signature and version.
- [ ] **Step 3: Implement** the version and `dailyStars`.
- [ ] **Step 4: Recording.** In `DailyProvider.tsx` the finished result uses
      `dailyStars(state.score, allPlaced, version)` with the `allPlaced` already
      worked out there; the expired-try result passes `false`. Add a provider
      test: a try with `versionId: 1` finished on a date served by version 2 is
      starred by version 1 (Review Focus 3).
- [ ] **Step 5: The results screen.** `app/daily-results.tsx` replaces
      `starsAgainst(state.score, version?.starScores)` with `dailyStars` and the
      same `allPlaced` test the provider uses (`piecesPlaced >= pieceCount`).
      `DailyResultsView` gets `allPlacedStar: boolean` and, when it is true, shows
      the line `All 33 placed` (the number is the version's piece count) under the
      stars. Component tests: the line shows when true and is absent when false;
      the pinned share text is unchanged.
- [ ] **Step 6: The in-try goal is not changed.** The goal shown during a try
      keeps counting toward the score targets. The last piece ends the try, so the
      results screen is where the new star first shows. Confirm by test that a
      finished version 2 try with all pieces placed and 2,000 points shows one
      star on the results screen and saves `stars: 1`.
- [ ] **Step 7: The report.** `starReport.test.ts` runs only when
      `DAILY_STAR_REPORT=1` (otherwise `describe.skip`). For the 60 dates from
      `2026-12-29` it plays each date's puzzle with `playDailyPuzzle`, and writes
      `.local/tmp/daily-star-report.md`: per date the test player's score and
      whether all were placed; then lowest, middle and highest score and how many
      dates reach 2,900 and 3,300. If the test player exposes no score, report
      what it does expose and say so. Run it once and give the path in the
      hand-back. It changes nothing in the game.
- [ ] **Step 8: Run the three checks. Expected: all clean.**
- [ ] **Step 9: Commit** `feat(daily): placing every piece earns the first star, from Daily version 2`.

---

### Task 4: A tutorial the player plays (spec A1)

**Files:**

- Modify: `src/features/tutorial/tutorialContent.ts`,
  `src/components/Tutorial/TutorialView.tsx`, `app/tutorial.tsx`
- Test: the existing tutorial content and view tests under `__tests__/`
  (find them with `git grep -l tutorialSteps -- __tests__`), plus cases added
  there

**Interfaces:**

- Produces, on `TutorialStep`:
  - `interactiveHand?: HandPiece[]` (as today).
  - `activeTimers?: GameState["activeTimers"]` for a played step with a fuse.
  - `targetCells?: CellPosition[]`: the only cells the piece's origin may be
    dropped on in a played step. Absent means anywhere (step 1).
- `TutorialViewProps.finishLabel?: string` (default `"DONE"`).

- [ ] **Step 1: Failing content tests.**
  - Steps are still six, ids 1 to 6, messages unchanged.
  - Steps 1, 2 and 4 have `interactiveHand`; 3, 5 and 6 do not.
  - Step 2: starting from its grid and hand in a `GameState`, placing the hand
    piece at `targetCells[0]` with `placePiece` gives a `lineCleared` event (use
    the event name the engine emits) and no other legal target is listed.
  - Step 4: its fuse badge shows 3; placing its piece at `targetCells[0]`
    clears the row, removes the fuse from `activeTimers`, and
    `praiseFor`-style wording for the turn is `DEFUSED` (not `CLOSE ONE` or
    `CLUTCH!`). If the engine counts the fuse down before the clear, start it
    one higher so the word is still `DEFUSED`, and show that number.
  - Step 4's `accessibilityHint` no longer says "one move left".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Content.** Step 2 keeps row four filled except its last cell
      and gains a one-cell piece. Step 4 keeps its board and gains a one-cell
      piece, `activeTimers` for its fuse piece, and the new count.
- [ ] **Step 4: Failing view tests.**
  - On step 2, NEXT is disabled until the piece is placed on the target; after
    it, NEXT is enabled.
  - A drop (and a tap-to-place) on a cell outside `targetCells` places nothing
    and the piece is back on the shelf.
  - Going BACK to a played step after finishing it shows the step unplayed
    again, and it can be played again.
  - Step 1 still works exactly as before; SKIP appears under the same
    condition as today.
  - `onStepChange` fires with the same ids in the same order as today for a
    straight run through.
- [ ] **Step 5: Implement the view.** Each played step gets its own controller
      state, built from that step's grid, hand and timers, and remade when the
      step is entered (a `key` on a small inner component is the simplest way).
      "Placed" is per step, not view-wide. A played step's clear plays the same
      effect layer, praise word and sounds the game screen uses for that turn;
      reuse the game screen's own pieces for this, do not copy them. If wiring the
      full effect layer in would mean restructuring the game screen, stop and
      report: the planner decides between a smaller effect and the restructure.
- [ ] **Step 6: The last button.** `app/tutorial.tsx` passes
      `finishLabel="PLAY"` and, on completion, starts a new run and replaces the
      route with `/game` when the tutorial was opened for a first-time player
      (`profile.tutorialCompleted` was false on entry). Opened again later, it
      ends as today. `tutorial_complete` and `tutorial_skip` fire as today. Test
      both endings.
- [ ] **Step 7: Run the three checks. Expected: all clean.**
- [ ] **Step 8: Commit** `feat(tutorial): the player clears a row and saves a fuse block by hand`.

---

### Task 5: A better ending (spec A3)

**Files:**

- Create: `src/components/modals/RunEndPanel.tsx`
- Modify: `app/game.tsx`, `src/components/ResultsScreen/ResultsView.tsx`,
  `app/results.tsx`
- Test: `__tests__/components/RunEndPanel.test.tsx` (new), the ResultsView
  test, the game-screen integration test

**Interfaces:**

- Produces:
  - `RunEndPanel` props:
    `{ score: number; previousBest: number; classic: boolean; onPlayAgain: () => void; onResults: () => void; reducedMotion?: boolean }`.
    Test ids: `run-end-panel`, `run-end-play-again`, `run-end-results`,
    `run-end-standing`.
  - `runStanding(score: number, previousBest: number, classic: boolean): string`
    exported from `ResultsView.tsx`'s module (or a small `src/ui/` file both
    import): `"NEW BEST!"` only when `score > previousBest && score > 0`;
    otherwise the existing "N to your best" / "N to the next star" wording;
    `""` when there is nothing to say.
- `GameOverOverlay` stays as it is and is still used for every Daily ending.

- [ ] **Step 1: Failing tests.**
  - `runStanding(500, 500, false)` is not `"NEW BEST!"`;
    `runStanding(501, 500, false)` is; `runStanding(300, 0, false)` (first
    ever run) is `"NEW BEST!"`; `runStanding(0, 0, false)` is not.
  - `RunEndPanel` shows `NO SPACE LEFT`, the score, the standing line,
    `PLAY AGAIN` and `see results`; each button calls its handler once even
    when pressed twice quickly.
  - Results screen: a run that only equals the old best does not read
    `NEW BEST!`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: The old best.** The profile's best is overwritten the moment a
      run ends. Capture the best as it stood when the run began (or just before
      settlement) and carry it to both the panel and the results screen, so both
      compare against the old best. A run reopened from a save uses the best at
      the time it is reopened.
- [ ] **Step 4: The panel in `app/game.tsx`**, for a normal run at
      `status === "gameOver"`:
  - First about 700 ms: no panel; the board is fully visible; the shelf's
    remaining pieces are dimmed and the label `NO SPACE LEFT` shows above the
    shelf. With reduced motion this beat is skipped.
  - Then `RunEndPanel` rises from the bottom over the shelf area. The board
    stays visible above it under a light dim (not the 86% layer). With reduced
    motion it simply appears.
  - `PLAY AGAIN` starts a new run in place through the same path the results
    screen's button uses (`startNewRun`), with the run already settled.
    `see results` does what END RUN does today.
  - Neither button acts while a reward is pending (the guard `handleEndRun`
    already has). The run is settled exactly once whichever button is used.
- [ ] **Step 5: Integration tests** (Review Focus 4): game over with a reward
      pending does not let PLAY AGAIN through; PLAY AGAIN gives a fresh run with
      score 0 and `run_end` then `run_start` each fired once; a Daily ending still
      shows `GameOverOverlay` with its present words.
- [ ] **Step 6: Run the three checks. Expected: all clean.**
- [ ] **Step 7: Commit** `feat(game): the ending shows the board and replays in one tap`.

---

### Task 6: My Progress (spec A4)

**Files:**

- Create: `src/ui/progressCalendar.ts`, `src/components/Progress/ProgressView.tsx`,
  `app/progress.tsx`
- Modify: `src/config/daily.ts` (`DAILY_RESULT_KEEP_DAYS` 60 to 400),
  `app/index.tsx` (the PROGRESS button), `app/_layout.tsx` only if routes are
  listed there
- Test: `__tests__/ui/progressCalendar.test.ts` (new),
  `__tests__/components/ProgressView.test.tsx` (new), the Home screen test,
  the Daily storage test that pins the keep window

**Interfaces:**

- Produces, in `src/ui/progressCalendar.ts`:
  - `type CalendarDay = { date: DailyDate; day: number; state: "stars" | "started" | "empty"; stars: 0 | 1 | 2 | 3; today: boolean }`.
  - `type CalendarMonth = { year: number; month: number; title: string; weeks: (CalendarDay | null)[][] }`
    (weeks start on Monday; `null` pads the first and last week; `title` like
    `December 2026`).
  - `calendarMonths(results: Record<DailyDate, DailyResult>, today: DailyDate): CalendarMonth[]`,
    newest first, from the month of `today` back to the month of the oldest
    kept result; always at least the month of `today`.
- `ProgressView` props: `{ profile: PersistedProfile; daily: PersistedDaily; today: DailyDate; onBack: () => void; reducedMotion?: boolean }`.

- [ ] **Step 1: Failing calendar tests.**
  - No results: one month, the month of `today`, every day `empty`, one day
    `today: true`.
  - A finished result with 2 stars: that day is `stars` with `stars: 2`. A
    finished result with 0 stars is `stars` with `stars: 0`. A result with
    `finished: false` is `started`.
  - Results in October and December, `today` in December: three months,
    December first, November all `empty`.
  - December 2026 starts on a Tuesday: its first week is
    `[null, day 1, ...]`; every week has seven entries.
  - No day is ever given a "missed" state (the type has none).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `calendarMonths` as a pure function.
- [ ] **Step 4: Keep window.** Change the pinned test first: results up to 400
      days before the newest are kept and day 401 is dropped. Then the constant.
- [ ] **Step 5: Failing view tests.**
  - Heading `MY PROGRESS`; `Streak 5 days` and `Longest 12 days` from the
    Daily record (singular `1 day`).
  - The newest month shows first; the older-month control is disabled on the
    oldest month and the newer-month control on the newest (Review Focus 5).
  - A section headed `IN NORMAL RUNS` with exactly: `Runs played`,
    `Pieces placed`, `Lines cleared`, `Fuses defused`, `Best combo` (shown as
    `x6`), `Best score`; values from the profile. No row for explosions or
    rubble.
  - A default profile and an empty Daily record render without error and show
    zeros.
  - Each calendar day has an accessibility label (`22 December, 2 stars`,
    `23 December, started`, `24 December, nothing kept`).
- [ ] **Step 6: Implement the view and the route.** `app/progress.tsx` reads
      the profile and the Daily record from their providers and the guarded
      current date the Daily card already uses. Home gets a `PROGRESS` button
      (test id `home-progress`) that opens it; place it with the existing
      secondary buttons, not above PLAY or the Daily card.
- [ ] **Step 7: Run the three checks. Expected: all clean.**
- [ ] **Step 8: Commit** `feat(progress): a page for streaks, the Daily calendar and lifetime totals`.

---

### Task 7: The fair-play screen and one praise word (spec A5 text, A8)

**Files:**

- Create: `src/ui/fairPlayCopy.ts`, `app/fair-play.tsx`
- Modify: `app/settings.tsx` (a `Fair play` row beside the privacy row),
  `src/ui/praise.ts`
- Test: `__tests__/ui/fairPlayCopy.test.ts` (new), `__tests__/ui/praise.test.ts`,
  the settings screen test

**Interfaces:**

- Produces: `FAIR_PLAY_INTRO: string`, `FAIR_PLAY_RULES_HEADING: string`,
  `fairPlayRules(): string[]`, `FAIR_PLAY_DAILY: string` in
  `src/ui/fairPlayCopy.ts`.

- [ ] **Step 1: Read the dealing code against the spec's text**, line by line
      (`src/domain/handGeneration.ts`, `src/domain/game.ts`,
      `src/config/balance.ts`, `src/domain/daily/dailyDeal.ts`,
      `src/domain/daily/dailyCandidate.ts`). If any line of the text is not
      exactly true, do not change the dealing: stop and report the line and what
      the code does.
- [ ] **Step 2: Failing copy tests** that build the numbers in the rules from
      the constants, so the text cannot drift from the game:
  - the rule about the opening names `GENTLE_OPENING_HANDS` hands ("two");
  - the fuse rule's move numbers equal `FUSE_RAMP`'s `minTurn` values (31 and 81) and its piece size equals `FUSE_MIN_CELLS` (3);
  - the redraw rule's number equals `HAND_FIT_REDRAWS` (20);
  - the first-run rule's number equals `FIRST_RUN_FUSE_FREE_HANDS` (2);
  - with today's constants the full text equals the spec's text, letter for
    letter (paste the spec's text into the test as the expected value).
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement** the copy and the screen: the intro paragraph, the
      heading, the four rules as a list, the Daily paragraph, a BACK button, all
      readable by a screen reader in order. Settings gets a `Fair play` row (test
      id `settings-fair-play`) that opens it.
- [ ] **Step 5: The praise word.** In `praise.test.ts` add: two fuse blocks
      cleared together where one had 1 move left gives `CLUTCH!` from the plain
      (reduced-motion) wording, as the animated wording already does; two cleared
      with neither at 1 still gives `DOUBLE DEFUSE`. Watch it fail, then change
      `src/ui/praise.ts`. Do not change `src/ui/effects/candy/words.ts`.
- [ ] **Step 6: Run the three checks. Expected: all clean.**
- [ ] **Step 7: Commit** `feat(settings): a fair-play page whose numbers come from the rules`.

---

### Task 8: Whole-part check and hand-back

- [ ] **Step 1:** Run `npx jest --silent`, `npx tsc --noEmit`,
      `npx eslint src app __tests__ scripts`. All clean; give the test count.
- [ ] **Step 2:** `git status --short` shows only the untracked folders that
      were there before. `git diff master...HEAD --stat -- android app.config.ts package.json`
      shows no change to those three since this branch's start (compare against
      `feat/v2-stage-3b-statistics` if `master` is far behind).
- [ ] **Step 3:** Confirm by `git grep` that `SENT_EVENT_NAMES` and the event
      type list are unchanged on this branch.
- [ ] **Step 4:** Hand back to the planner, in plain words: what was built per
      task; every ruling you made where the plan or spec was silent or wrong, with
      what it costs if wrong; anything not done; the star report's path; whether
      the Daily version date still holds. Do not push a test update.
