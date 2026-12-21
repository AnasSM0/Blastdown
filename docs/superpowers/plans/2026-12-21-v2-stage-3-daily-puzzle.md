# V2 Stage 3a: Daily Puzzle and Streak — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Daily Puzzle that is the same for everyone on a date, a streak that one rewarded advertisement can restore, a guarded date, and an optional reminder, without changing normal runs.

**Architecture:** The Daily is a mode of the existing engine. A pure `src/domain/daily/` package builds each date's puzzle (starting board, fixed deal, rubble seed) and holds the streak and date-guard rules. `GameState` gains an optional `daily` field; in that mode the engine deals from the fixed list and `rngState` is used only for rubble. The game keeps its single controller and swaps it between two saved slots (normal run, Daily try). A new `DailyProvider` owns the Daily record, the guarded date and the streak.

**Tech Stack:** TypeScript strict, React Native 0.86 (Fabric), Expo 57, Jest 29 (jest-expo), AsyncStorage through `StorageService`, the existing `AdService`, the local Expo module `modules/candy-stage` (Kotlin), `expo-notifications` (new, approved by the owner on 2026-12-21).

**Spec:** `docs/superpowers/specs/2026-12-21-v2-stage-3-daily-puzzle-design.md` (approved by the owner on 2026-12-21). Rules of the normal game: `docs/GAME_RULES.md`.

**Branch:** cut `feat/v2-stage-3-daily-puzzle` from the tip of `feat/v2-stage-2-look-and-feel`. Do not merge, do not push to `master`.

## Global Constraints

- `AGENTS.md` applies in full: no `any`; a test for every behaviour change; every balance or timing value in `src/config/`; commits `type(scope): summary`; stage named files only, never `git add -A`; nothing under `docs/proposals/` is committed.
- Normal runs must play exactly as before. Existing tests under `__tests__/domain/` are not edited to make them pass; a normal-run test that fails is a defect in this work.
- Saved data from stage 2 must open: `ACTIVE_RUN_SCHEMA_VERSION` 4, `PROFILE_SCHEMA_VERSION` 3, `SETTINGS_SCHEMA_VERSION` 1. The profile and settings formats do not change.
- A Daily never writes to the profile: not `bestScore`, not the lifetime totals, not `lastSettledRunId`, and it never emits `run_start` or `run_end`.
- No advertisement button inside a Daily try. The only advertisement in the Daily is the streak restore on the Home card and the Daily results.
- Test advertisements only. No production advertisement unit is added.
- The time check sends nothing about the player: no query string, no custom header, no body. It fails silently.
- The privacy policy (`docs/PRIVACY_POLICY.md`, `docs/privacy-policy.html`, `app/privacy.tsx`) is not edited in this plan. The planner drafts that text for the owner.
- Fabric rule: a view with a native-driven `transform` is remounted, never restyled, when reduced motion changes (`key={motionKey(reducedMotion)}`); `__tests__/integration/fabricPropStability.test.tsx` must stay green.
- Font rule: every style asks a loaded face for `fontWeight` 400.
- The copy in this plan is exact. Sentence case, no exclamation marks except where shown.
- Tasks 9 and 10 draw screens whose look the owner approves on a mock page. Do not start them until `docs/superpowers/specs/2026-12-21-v2-stage-3-daily-look.md` exists. Tasks 1 to 8 do not depend on it.

## Review Focus

Inputs the spec implies and a player will meet. Each has a test in the task named.

1. The app is killed after the last piece of a scored try lands and before the result is written. The result is recorded once at next launch, and the streak moves once. (Task 6)
2. A normal run and a Daily try are both in progress and the player switches between them several times. Neither slot ever receives the other's run. (Task 6)
3. Undo on the first piece of a new hand in a Daily brings back the previous hand, and replaying deals the same next hand. (Task 3)
4. Midnight passes while a Daily try is open. The try keeps its date; finishing before 03:00 counts for that date; the Home card then offers the new date's puzzle. (Task 6)
5. The restore button is pressed twice, or the reward arrives after the offer's last day ended while the advertisement was showing. The streak is restored exactly once, and an offer that was open when the advertisement started is honoured. (Task 7)

---

### Task 1: Daily dates, settings, starting board and fixed deal

**Files:**

- Create: `src/config/daily.ts`, `src/domain/daily/dailyDate.ts`, `src/domain/daily/dailyPattern.ts`, `src/domain/daily/dailyDeal.ts`
- Test: `__tests__/domain/daily/dailyDate.test.ts`, `dailyPattern.test.ts`, `dailyDeal.test.ts`

**Interfaces — produces:**

```ts
// dailyDate.ts
export type DailyDate = string; // "YYYY-MM-DD"
export function isDailyDate(value: unknown): value is DailyDate;
export function toDailyDate(epochMs: number, utcOffsetMinutes: number): DailyDate;
export function addDays(date: DailyDate, days: number): DailyDate;
export function daysBetween(from: DailyDate, to: DailyDate): number; // to minus from

// config/daily.ts
export type DailyVersion = {
  id: number;
  fromDate: DailyDate;
  handCount: number; // 11
  handSize: number; // 3
  fuses: number; // 1
  extraFuseChance: number; // 0.35
  starScores: readonly [number, number, number];
  pattern: { minBlocks: number; maxBlocks: number; maxLineFill: number }; // 10, 16, 5
  candidateLimit: number; // 12
};
export const DAILY_VERSIONS: readonly DailyVersion[]; // ascending fromDate; one entry, id 1, fromDate "2026-12-01"
export function dailyVersionFor(date: DailyDate): DailyVersion; // latest fromDate <= date; the first entry for earlier dates
export const DAILY_FREE_KIT = { freeze: 1, defuse: 1, undo: 1 } as const;

// dailyPattern.ts
export function buildStartingBoard(rngState: number, version: DailyVersion): GridCell[][];

// dailyDeal.ts
export function buildDailyDeal(rngState: number, version: DailyVersion): HandPiece[][]; // handCount hands of handSize
```

- [ ] **Step 1: Write the failing tests.**
  - `dailyDate`: `toDailyDate(Date.UTC(2026,11,22,23,30), 60)` is `"2026-12-23"`; with offset `-600` it is `"2026-12-22"`; `addDays("2026-12-31", 1)` is `"2027-01-01"`; `daysBetween("2026-12-22","2026-12-25")` is `3`; `addDays("2028-02-28", 1)` is `"2028-02-29"`; `isDailyDate("2026-2-3")` is false.
  - `dailyVersionFor("2020-01-01").id` is `1`.
  - `dailyPattern`, over 500 seeds: block count is between 10 and 16; every cell is empty or `{ kind: "normal" }` with a colour from `PIECE_COLOR_IDS`; no row and no column has more than 5 filled cells; the same seed gives a deep-equal board; at least 3 visibly different families appear (assert on a family tag the function also returns for tests, or on symmetry properties).
  - `dailyDeal`, over 500 seeds: 11 hands of 3; `handId` is `hand-<handIndex>-<slot>`; every hand has 1 or 2 pieces with `live: true`; over the 500 seeds the share of hands with 2 is between 0.28 and 0.42; no live piece has fewer than `FUSE_MIN_CELLS` cells; the same seed gives a deep-equal deal; no two pieces in a hand share a shape (as normal hands).
- [ ] **Step 2: Run them.** `npx jest __tests__/domain/daily` — Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** The deal uses every shape category from the first hand (no gentle opening) and the weights in `HAND_CATEGORY_WEIGHTS`; it never reads a board. Reuse the weighted pick in `handGeneration.ts` by exporting what is needed; do not change what `generateHand` returns for any seed. Pattern families are yours to design (the spec suggests mirrored shapes, corner clusters, a staircase); at least 4.
- [ ] **Step 4: Run them.** Expected: PASS. Then `npx jest __tests__/domain` — Expected: PASS, nothing else changed.
- [ ] **Step 5: Commit.** `feat(daily): dates, settings, starting board and fixed deal`

### Task 2: The date's puzzle, the test player and the star targets

**Files:**

- Create: `src/domain/daily/dailyPuzzle.ts`, `src/domain/daily/dailySolver.ts`, `scripts/daily-simulation.ts`
- Modify: `src/config/daily.ts` (star targets)
- Test: `__tests__/domain/daily/dailyPuzzle.test.ts`, `dailySolver.test.ts`, `__tests__/domain/daily/dailyGolden.test.ts`

**Interfaces — consumes:** Task 1; Task 3's `createDailyGameState` and `placePiece` (write Task 3 first if you prefer; the order of Tasks 2 and 3 is yours).

**Produces:**

```ts
export type DailyPuzzle = {
  date: DailyDate;
  versionId: number;
  candidate: number;
  board: GridCell[][];
  hands: HandPiece[][];
  rubbleSeed: number;
  /** False only when no candidate passed and the last one was used. */
  verified: boolean;
};
export function buildDailyCandidate(
  date: DailyDate,
  version: DailyVersion,
  candidate: number,
): Omit<DailyPuzzle, "verified">;
export function dailyPuzzleFor(date: DailyDate): DailyPuzzle; // first candidate the test player finishes; memoised by date
export function dailyStars(score: number, version: DailyVersion): 0 | 1 | 2 | 3;
// dailySolver.ts
export function playDailyPuzzle(puzzle: Omit<DailyPuzzle, "verified">): {
  allPlaced: boolean;
  score: number;
};
```

Seeds: `createInitialRngState("daily:v<versionId>:<date>:c<candidate>:board")`, and the same with `:deal` and `:rubble`. Three separate streams.

- [ ] **Step 1: Write the failing tests.**
  - `dailyPuzzleFor("2026-12-22")` called twice is deep-equal; two different dates differ in board or hands.
  - The test player uses no power-up and is deterministic.
  - For every date from `"2026-12-01"` for 400 days: `dailyPuzzleFor(date).verified` is true. (If this fails, tune the pattern or raise `candidateLimit`; do not weaken the test.)
  - `dailyStars` at each boundary: target minus 1 and the target itself.
  - Golden: for `"2026-12-22"`, `"2027-01-01"`, `"2027-02-28"`, `"2027-06-15"`, `"2027-12-31"`, the candidate number, the board as a string and the 33 `shapeId:colorId:live` entries equal a snapshot stored in the test file. A comment says: this test changing means players on two versions see different puzzles; add a new `DAILY_VERSIONS` entry with a future `fromDate` instead.
  - Version freeze: with a second version `{ id: 2, fromDate: "2027-03-01", handCount: 12, ... }` passed in a test-only way, `"2027-02-28"` is unchanged and `"2027-03-01"` has 12 hands.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the candidate builder, a greedy test player (prefer placements that clear lines, then ones that leave the most placements open for the rest of the hand), and `dailyPuzzleFor`.
- [ ] **Step 4: Set the star targets.** `scripts/daily-simulation.ts` prints, for 400 dates, the test player's score at the 40th, 75th and 95th percentile. Put those, rounded to the nearest 50, in version 1's `starScores`. Record the three numbers and the full-clear rate in the ledger. They are provisional until the owner has played several days.
- [ ] **Step 5: Run.** `npx jest __tests__/domain/daily` — Expected: PASS. The 400-day test must finish in under 20 seconds; if not, report it and reduce what the test player explores, not the day count.
- [ ] **Step 6: Commit.** `feat(daily): pick each date's puzzle with a test player`

### Task 3: Daily mode in the rules engine

**Files:**

- Modify: `src/domain/gameTypes.ts`, `src/domain/game.ts`, `src/domain/events.ts`, `src/domain/selectors.ts`, `src/services/storage/schemas.ts`
- Test: `__tests__/domain/daily/dailyRun.test.ts`, `__tests__/services/storage/` (the existing active-run schema test file)

**Produces:**

```ts
// gameTypes.ts
export type DailyRun = { date: DailyDate; versionId: number; candidate: number; practice: boolean };
// on GameState:  daily?: DailyRun;

// game.ts
export function createDailyGameState(puzzle: DailyPuzzle, practice: boolean, now: number): GameState;
// grid = puzzle.board, hand = puzzle.hands[0], handRefills = 1, rngState = puzzle.rubbleSeed,
// seed = `daily:v<versionId>:<date>:c<candidate>`

// events.ts
| { type: "dailyFinished"; allPlaced: boolean }

// selectors.ts
export function isDaily(state: GameState): boolean;
export function dailyPiecesLeft(state: GameState): number; // 33 down to 0
export function powerUpsAreFree(state: GameState): boolean; // true in a Daily
```

Rules in Daily mode:

- A refill takes `dailyPuzzleFor(date).hands[handRefills]`; it never calls `generateHand` and never changes `rngState`. `rngState` changes only in `resolveExpirations`.
- When the last piece of the last hand is placed, there is no refill; `status` becomes `"gameOver"` and the event is `dailyFinished` with `allPlaced: true`. When no piece in the hand fits, the event is `dailyFinished` with `allPlaced: false`. A Daily never emits `gameOver`.
- Limits come from `DAILY_FREE_KIT`: `activateFreeze`, `applyRewardedDefuse` and `undoLastMove` each allow 1 use. `getFreezesLeft`, `getDefusesLeft`, `undosLeft`, `nextUndoIsFree` answer for the Daily. `canRevive` is false and `applyRevive` is rejected.
- `ACTIVE_RUN_SCHEMA_VERSION` becomes 5. A version 4 payload migrates unchanged. `isValidGameState` accepts a missing `daily` and rejects a malformed one (bad date, non-integer version, missing `practice`).

- [ ] **Step 1: Write the failing tests.**
  - Two tries of the same date: one places pieces so that fuses explode and uses Freeze, Defuse and Undo; the other clears every fuse. After each hand, both have the same three `shapeId`, `colorId`, `live` values, for all 11 hands.
  - The same moves on the same date give a deep-equal grid, rubble included, in a scored try and a practice try.
  - Placing the 33rd piece: `status` `"gameOver"`, last event `{ type: "dailyFinished", allPlaced: true }`, no `gameOver` event, no `handRefilled` event.
  - A board where no hand piece fits: `dailyFinished` with `allPlaced: false`.
  - Second Freeze, second Defuse, second Undo are each rejected; `powerUpsAreFree` is true; `applyRevive` is rejected.
  - Review Focus 3: place the last piece of hand 1 (hand 2 is dealt), undo: the hand is hand 1's last piece again; place it again: hand 2 is deep-equal to before.
  - A normal run's state has no `daily` key, and `createInitialGameState("seed", 0)` is deep-equal to a snapshot taken before this task.
  - Schema: a version 4 fixture opens; a Daily state round-trips; a state with `daily: { date: "tomorrow" }` is rejected.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the normal path's order of random draws untouched.
- [ ] **Step 4: Run.** `npx jest` — Expected: PASS, whole suite.
- [ ] **Step 5: Commit.** `feat(daily): play a fixed deal with a free kit in the rules engine`

### Task 4: Streak rules and the Daily record

**Files:**

- Create: `src/domain/daily/streak.ts`, `src/services/storage/dailyStorage.ts`
- Modify: `src/services/storage/keys.ts`, `src/services/storage/schemas.ts`, `src/config/daily.ts`
- Test: `__tests__/domain/daily/streak.test.ts`, `__tests__/services/storage/dailyStorage.test.ts`

**Produces:**

```ts
// config/daily.ts
export const STREAK_RESTORE_MAX_MISSED_DAYS = 2;
export const STREAK_MILESTONES = [7, 30, 100] as const;
export const DAILY_RESULT_KEEP_DAYS = 60;

// streak.ts
export type StreakState = {
  count: number;
  lastFinishedDate: DailyDate | null;
  longest: number;
  /** Missed days up to this date were bridged by a restore made before playing. */
  bridgedThrough: DailyDate | null;
  /** A broken streak set aside when the player finished a Daily without restoring. */
  held: { count: number; lastFinishedDate: DailyDate } | null;
};
export const EMPTY_STREAK: StreakState;
export type StreakView = {
  current: number;
  longest: number;
  /** Open restore offer: the streak it would bring back, and its last day. */
  restore: { count: number; lastDay: DailyDate } | null;
};
export function streakView(streak: StreakState, today: DailyDate): StreakView;
export function streakAfterFinish(
  streak: StreakState,
  date: DailyDate,
): {
  streak: StreakState;
  milestone: number | null;
  broke: { count: number; missedDays: number } | null;
};
export function streakAfterRestore(streak: StreakState, today: DailyDate): StreakState; // unchanged when no offer is open
export function streakAfterRemoval(
  streak: StreakState,
  removedFinished: readonly DailyDate[],
  latestRemaining: DailyDate | null,
): StreakState;

// schemas.ts
export type DailyResult = {
  score: number;
  stars: 0 | 1 | 2 | 3;
  finished: boolean;
  allPlaced: boolean;
};
export type PersistedDaily = {
  schemaVersion: 1;
  results: Record<DailyDate, DailyResult>;
  streak: StreakState;
  guard: GuardState; // Task 5; until then an opaque object defaulting to EMPTY_GUARD
  reminder: "unasked" | "on" | "off";
};
export function defaultDaily(): PersistedDaily;
export function parseDaily(raw: string | null): PersistedDaily;
// keys.ts: daily: "blastdown/daily/v1", dailyRun: "blastdown/daily-run/v1"
```

Streak rules, with `D` the last finished date and `today` the guarded date:

- The gap is `daysBetween(D, today) - 1` missed days, always from `D`.
- `streakView`: when `today` is `D` or `D+1`, or every missed day is at or before `bridgedThrough`, `current` is `count` and there is no offer. Otherwise `current` is 0, and the offer `{ count, lastDay: D+3 }` is open while the gap is 1 or 2. After a finish without restoring, `current` is the new count and the offer is `held`, open while `today <= held.lastFinishedDate + 3`.
- `streakAfterRestore` before playing sets `bridgedThrough` to `today - 1`. After a finish without restoring it sets `count` to `held.count + count` and clears `held`.
- `streakAfterFinish`: same or earlier date, no change. Next day, or gap fully bridged: `count + 1`. Gap of 1 or 2 not bridged: `held` becomes the old streak, `count` 1. Gap of 3 or more: `held` null, `count` 1. `longest` follows. `milestone` is set when the new count is exactly 7, 30 or 100.

- [ ] **Step 1: Write the failing tests**, one per row, `D = "2026-12-10"`, starting from `{ count: 12, lastFinishedDate: D }` unless said:

| Case                | Steps                                        | Expected                                                     |
| ------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| First day           | empty, finish `D`                            | count 1, longest 1                                           |
| Days in a row       | empty, finish `D`, `D+1`, `D+2`              | count 3                                                      |
| Same date twice     | finish `D` again                             | count 12                                                     |
| Earlier date        | finish `D-1`                                 | count 12                                                     |
| Next morning        | view `D+1`                                   | current 12, no offer                                         |
| One missed          | view `D+2`                                   | current 0, offer `{ 12, D+3 }`                               |
| Two missed          | view `D+3`                                   | current 0, offer `{ 12, D+3 }`                               |
| Three missed        | view `D+4`                                   | current 0, no offer                                          |
| Restore then play   | restore at `D+2`, finish `D+2`               | count 13                                                     |
| Restore, no play    | restore at `D+2`; view `D+3`                 | current 0, offer `{ 12, D+3 }`                               |
| Restore twice, play | restore `D+2`, restore `D+3`, finish `D+3`   | count 13                                                     |
| Restore, never play | restore `D+3`; view `D+4`                    | current 0, no offer                                          |
| Play, no restore    | finish `D+2`                                 | count 1, held `{ 12, D }`, broke `{ 12, 1 }`                 |
| Play, restore later | finish `D+2`, finish `D+3`, restore at `D+3` | count 14, held null                                          |
| Offer runs out      | finish `D+2`; view `D+4`                     | current 0 (missed `D+3`), offer `{ 1, D+5 }`, the 12 is gone |
| Long gap            | finish `D+4`                                 | count 1, held null, broke `{ 12, 3 }`                        |
| Milestone           | count 6, finish next day                     | milestone 7                                                  |
| Longest kept        | count 12 broken, new count 1                 | longest 12                                                   |
| Removal             | count 5, `streakAfterRemoval` of 2 dates     | count 3, `lastFinishedDate` the latest remaining             |

- `parseDaily`: `null` and unreadable text give `defaultDaily()`; a record with a damaged `streak` keeps its `results` and gets `EMPTY_STREAK`; a damaged single result is dropped alone; results older than 60 days before the newest are dropped on write; `count` and `longest` are never negative or fractional.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `dailyStorage.ts` follows `progressStorage.ts` (`loadDaily`, `saveDaily`).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(daily): streak rules and the saved Daily record`

### Task 5: The guarded date

**Files:**

- Create: `src/domain/daily/dateGuard.ts`, `src/services/clock/ClockService.ts`, `src/services/clock/deviceClock.ts`, `src/services/clock/internetTime.ts`, `src/services/clock/index.ts`
- Modify: `modules/candy-stage/index.ts` and its Kotlin module (one function), `src/config/daily.ts`, `src/services/storage/schemas.ts`
- Test: `__tests__/domain/daily/dateGuard.test.ts`, `__tests__/services/clock/internetTime.test.ts`

**Produces:**

```ts
// config/daily.ts
export const DAILY_CLOCK_TOLERANCE_MS = 10 * 60_000;
export const DAILY_TIME_CHECK_TIMEOUT_MS = 4_000;

// dateGuard.ts
export type GuardState = {
  latestDate: DailyDate | null;
  lastWallMs: number | null;
  lastUptimeMs: number | null;
  confirmed: { netMs: number; uptimeMs: number } | null;
};
export const EMPTY_GUARD: GuardState;
export type ClockReading = {
  wallMs: number;
  uptimeMs: number | null;
  utcOffsetMinutes: number;
  netMs: number | null;
};
export type GuardResult = {
  /** Null when the date is in doubt. */
  today: DailyDate | null;
  guard: GuardState;
  /** Results dated after this are removed. Null when nothing is proven. */
  removeResultsAfter: DailyDate | null;
};
export function resolveDailyDate(guard: GuardState, reading: ClockReading): GuardResult;

// ClockService.ts
export interface ClockService {
  read(): Promise<ClockReading>;
} // netMs null when offline, timed out or failed
```

Rules:

- Trusted time is `netMs`, or, with no `netMs`, `confirmed.netMs + (uptimeMs - confirmed.uptimeMs)` when `uptimeMs` is known and not below `confirmed.uptimeMs`.
- With trusted time `t`: `ceiling = toDailyDate(t, 14 * 60)` is the latest date anywhere on Earth. `removeResultsAfter` is `ceiling`. If `latestDate > ceiling`, `latestDate` becomes the local date of `t`. `today` is the later of `latestDate` and the local date of `t`. No doubt.
- With no trusted time: the phone's date at or before `latestDate` gives `today = latestDate`. A later date is accepted when the phone was not restarted (`uptimeMs >= lastUptimeMs`) and the wall clock moved ahead of the uptime counter by no more than `DAILY_CLOCK_TOLERANCE_MS`; or when it was restarted, or `uptimeMs` is null, and the date moved on by at most 1 day. Otherwise `today` is null and `guard` keeps `latestDate`. `removeResultsAfter` is null.
- Every call records `lastWallMs` and `lastUptimeMs`; a call with `netMs` records `confirmed`.

- [ ] **Step 1: Write the failing tests**, offset 0, first reading `wall = 2026-12-22T10:00Z`, `uptime = 1 h`:

| Case                           | Reading after the first                                                     | Expected `today`                                            |
| ------------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------- |
| First ever, offline            | —                                                                           | `2026-12-22`                                                |
| Clock set back a day           | wall −24 h, uptime +1 min                                                   | `2026-12-22`                                                |
| Honest next day                | wall +24 h, uptime +24 h                                                    | `2026-12-23`                                                |
| Forward 5 days, phone left on  | wall +120 h, uptime +1 min                                                  | null; `latestDate` unchanged; `removeResultsAfter` null     |
| Restart, next day              | uptime 5 min, wall +24 h                                                    | `2026-12-23`                                                |
| Restart, 3 days on             | uptime 5 min, wall +72 h                                                    | null                                                        |
| No uptime counter, next day    | `uptimeMs` null, wall +24 h                                                 | `2026-12-23`                                                |
| Online, phone 5 days ahead     | wall +120 h, `netMs` = first wall                                           | `2026-12-22`; `removeResultsAfter` `2026-12-23`             |
| Poisoned latest date           | guard `latestDate` `2026-12-27`, `netMs` = first wall                       | `2026-12-22`; `latestDate` `2026-12-22`                     |
| Flew west                      | guard `latestDate` `2026-12-22`, offset −600, `netMs` = `2026-12-22T05:00Z` | `2026-12-22`; `removeResultsAfter` at or after `2026-12-22` |
| Confirmed, then offline tamper | first reading had `netMs`; then wall +120 h, uptime +2 h, no `netMs`        | `2026-12-22`                                                |
| Doubt cleared                  | doubt, then a reading with `netMs`                                          | the net date                                                |
| A week offline, honest         | 7 readings, each wall +24 h and uptime +24 h                                | each next date, never null                                  |

- `internetTime`: with a fake `fetch`, a response `Date: Tue, 22 Dec 2026 10:00:00 GMT` gives that instant; a rejected fetch, a missing header, an unparseable header and a response slower than `DAILY_TIME_CHECK_TIMEOUT_MS` each give null and throw nothing; the request has method `HEAD`, no body, and no headers set by the game; the URL has no query string.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `deviceClock.ts` reads the time since the phone was switched on from one new function in the `candy-stage` module (`SystemClock.elapsedRealtime()`), and returns null where the module is absent (Jest, web). The time source is one HTTPS URL of a large, stable public host, a constant in `src/config/daily.ts`; record the choice and why in the ledger as a ruling.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(daily): guard the Daily's date against a changed clock`

### Task 6: Two saved slots, the Daily session and its events

**Files:**

- Create: `src/state/DailyProvider.tsx`, `src/hooks/useDailyClock.ts`
- Modify: `src/state/GameSessionProvider.tsx`, `src/hooks/useGamePersistence.ts`, `src/services/storage/activeRunStorage.ts`, `app/_layout.tsx`, `src/services/analytics/types.ts`, `docs/ANALYTICS.md`, `src/config/daily.ts`
- Test: `__tests__/integration/dailySession.test.tsx`, `__tests__/state/DailyProvider.test.tsx`

**Consumes:** Tasks 2 to 5.

**Produces:**

```ts
// config/daily.ts
export const DAILY_TRY_GRACE_HOUR = 3;

// GameSession gains
loaded: "normal" | "daily" | "practice";
openDaily: () => Promise<void>; // loads or starts today's scored try into the controller
openPractice: () => Promise<void>; // today's puzzle, practice: true, never saved
openNormal: () => Promise<void>; // puts the normal slot back
// canContinue keeps meaning "a normal run can be continued", whichever run is loaded

// DailyProvider
export type DailyStatus = "loading" | "locked" | "ready" | "inProgress" | "done";
export type DailyContextValue = {
  status: DailyStatus;
  today: DailyDate | null;
  /** The date of the try in progress; differs from today between midnight and 03:00. */
  tryDate: DailyDate | null;
  todayResult: DailyResult | null;
  streak: StreakView;
  reminder: "unasked" | "on" | "off";
  refresh: () => Promise<void>; // reads the clock, applies the guard
  restoreStreak: () => Promise<void>; // Task 7 calls this after an earned reward
  setReminder: (choice: "on" | "off") => Promise<void>;
};
export function useDaily(): DailyContextValue;
```

Behaviour:

- One controller. Switching flushes the loaded slot, then hydrates the controller from the other slot. Practice has no slot and is dropped on leaving.
- When a scored try reaches `status: "gameOver"`, the provider writes the result (`finished: true`), applies `streakAfterFinish`, clears the Daily slot, in that order, guarded by the try's date so it happens once. A finished scored try found in the slot at launch is recorded the same way.
- `settleCurrentRun` and `run_start` / `run_end` skip any state with `daily`.
- A scored try whose date has passed: before `DAILY_TRY_GRACE_HOUR` on the next day it stays open and counts for its own date; after that it is closed with `finished: false` and its score and stars as they stood, and the streak does not move.
- `refresh` runs at launch, on each return to the foreground, and when the Home screen gains focus. `removeResultsAfter` drops those results and applies `streakAfterRemoval`.
- `status` is `"locked"` when `today` is null. Practice of the last confirmed date stays available.
- Building today's puzzle must not block the first Home frame: run it after interactions and keep `status: "loading"` until it is ready.
- New events (numbers, booleans and fixed choices only): `daily_start { verified }` (false when no candidate passed the test player), `daily_finish { score, stars, allPlaced, freezeUsed, defuseUsed, undoUsed }`, `daily_practice_start`, `daily_try_expired`, `streak_milestone { days }`, `streak_broken { days, missedDays }`, `daily_date_doubt`. Add each to `docs/ANALYTICS.md`.

- [ ] **Step 1: Write the failing tests.**
  - Start a normal run and place 2 pieces; `openDaily`, place 3; `openNormal`: the normal run has 2 pieces placed; `openDaily`: 3. After a simulated restart both slots hold the right run. (Review Focus 2: assert the raw value under each storage key.)
  - Review Focus 1: a finished scored try sits in the Daily slot and no result exists; mount the provider twice: one result, streak count 1.
  - Finishing a scored try: `todayResult` set, `status` `"done"`, `profile` deep-equal to before, no `run_end` tracked, `daily_finish` tracked once.
  - A practice try that ends changes nothing in the record and tracks no `daily_finish`.
  - `openDaily` when today is done does nothing; the scored try cannot be started twice.
  - Review Focus 4: a try for `2026-12-22` is open; the clock reads `2026-12-23T01:00`: `tryDate` is `2026-12-22`, finishing it records under `2026-12-22` and `status` becomes `"ready"` for the 23rd. With the clock at `2026-12-23T03:30` and the try unfinished: recorded `finished: false`, streak unchanged, `daily_try_expired` tracked, `status` `"ready"`.
  - A guard result with `removeResultsAfter` removes later results and lowers the streak.
  - A reading in doubt gives `status: "locked"` and tracks `daily_date_doubt` once per launch.
  - A profile and settings saved by stage 2, with no Daily record: `status` reaches `"ready"`, streak 0, profile unchanged.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** `npx jest` — Expected: PASS, whole suite.
- [ ] **Step 5: Commit.** `feat(daily): keep a Daily try beside a normal run and record its result`

### Task 7: Restoring a streak with a rewarded advertisement

**Files:**

- Create: `src/hooks/useStreakRestore.ts`
- Modify: `src/services/ads/types.ts`, `src/services/ads/placements.ts`, `src/services/ads/GoogleMobileAdsService.ts`, `src/services/ads/MockAdService.ts`, `src/services/analytics/types.ts`, `docs/ANALYTICS.md`, `docs/MONETIZATION.md`
- Test: `__tests__/hooks/useStreakRestore.test.tsx`, the existing ad service tests

**Produces:**

```ts
// types.ts: RewardedPlacement gains "rewarded_streak_restore"
// placements.ts: REWARD_PLACEMENTS.streakRestore
export type StreakRestore = {
  offer: { count: number; lastDay: DailyDate } | null;
  pending: boolean;
  /** "unavailable" and "error" leave the offer open. */
  lastOutcome: RewardedResult | null;
  restore: () => void;
};
export function useStreakRestore(): StreakRestore;
```

- The placement uses Google's test rewarded unit, as the other three do. No production unit.
- The reward contract in `docs/MONETIZATION.md` holds: nothing on close, unavailable, error or interruption; once per earned reward.
- The offer shown when `restore` was pressed is the one honoured when the reward arrives.
- Events: `streak_restore_offer` (once per offer per launch), `streak_restore_result { outcome }`.
- `docs/MONETIZATION.md`: add the placement to the approved list with the date and "owner, 2026-12-21", and note that the file's V1 wording predates Undo and this placement. Change nothing else in it.

- [ ] **Step 1: Write the failing tests** with `MockAdService`: earned gives the streak of the "Restore then play" row and tracks `earned`; closed, unavailable and error leave the record byte-equal and keep `offer`; Review Focus 5: two presses while pending show one advertisement and restore once; a reward that arrives after the guarded date moved past `lastDay` still restores; no offer, `restore` does nothing and shows no advertisement.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** on `useRewardedAction`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(daily): restore a broken streak after a rewarded advertisement`

### Task 8: The reminder

**Files:**

- Create: `src/services/reminder/ReminderService.ts`, `src/services/reminder/ExpoReminderService.ts`, `src/services/reminder/NoopReminderService.ts`, `src/services/reminder/planReminders.ts`, `src/services/reminder/index.ts`
- Modify: `package.json` (via `npx expo install expo-notifications`), `app.config.ts`, `src/state/DailyProvider.tsx`, `src/config/daily.ts`, `src/services/analytics/types.ts`, `docs/ANALYTICS.md`
- Test: `__tests__/services/reminder/planReminders.test.ts`, `__tests__/state/DailyProvider.test.tsx`

**Produces:**

```ts
export const REMINDER_HOUR = 19;
export const REMINDER_DAYS_AHEAD = 3;
export const REMINDER_TITLE = "Today's puzzle is ready";
export const REMINDER_BODY = "A new BlastDown Daily is waiting.";

export interface ReminderService {
  requestPermission(): Promise<boolean>;
  replaceAll(atEpochMs: readonly number[]): Promise<void>; // cancels every earlier one first
}
export function planReminders(
  nowMs: number,
  utcOffsetMinutes: number,
  doneToday: boolean,
): number[];
```

- `planReminders` gives 19:00 local for the next 3 calendar days that still need one: today is included only when not done and it is before 19:00.
- `setReminder("on")` asks permission; a refusal stores `"off"`. `replaceAll` runs after every `refresh` and every finished scored try while the choice is `"on"`; `"off"` calls `replaceAll([])`.
- Android channel name: `Daily reminder`. Tapping the notification opens the app at Home.
- Event: `reminder_answer { answer: "on" | "off" | "denied" }`.

- [ ] **Step 1: Write the failing tests.** Now 10:00, not done: three times, today, tomorrow, the day after, each at 19:00 local. Now 20:00, not done: three times starting tomorrow. Now 10:00, done: three times starting tomorrow. Offset `-300` shifts them by 5 hours. Provider: choice `"off"` schedules nothing; permission refused stores `"off"` and tracks `denied`; finishing today's try replaces the list without today.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Record the installed `expo-notifications` version in the ledger.
- [ ] **Step 4: Run.** `npx jest`, `npx tsc --noEmit`, `npx eslint src app __tests__` — Expected: all clean.
- [ ] **Step 5: Commit.** `feat(daily): optional reminder for the day's puzzle`

### Task 9: Home card (after the look is approved)

**Files:**

- Create: `src/components/DailyCard/DailyCard.tsx`, `src/ui/dailyCopy.ts`
- Modify: `src/components/HomeScreen/` (the Home view), `app/index.tsx`
- Test: `__tests__/components/DailyCard.test.tsx`, `__tests__/integration/homeDaily.test.tsx`

Layout, colours and sizes: `docs/superpowers/specs/2026-12-21-v2-stage-3-daily-look.md`. Behaviour and copy:

| State                          | Shows                                                                                                 | Button (testID)                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| loading                        | date, streak                                                                                          | none                                                |
| ready                          | date, streak                                                                                          | `PLAY` (`daily-play`)                               |
| inProgress                     | date, streak, pieces left                                                                             | `CONTINUE` (`daily-continue`)                       |
| done                           | date, streak, today's stars and score, "Next puzzle in 5 h 12 min"                                    | `PRACTICE` (`daily-practice`)                       |
| locked                         | "Connect to the internet once to confirm today's date."                                               | `PRACTICE` when a confirmed puzzle exists           |
| offer open                     | adds "Your 12-day streak ended. Watch an ad to bring it back. Offer ends today." (or "ends tomorrow") | `RESTORE STREAK` with the AD mark (`daily-restore`) |
| after `unavailable` or `error` | adds "No ad is ready. Try again later."                                                               | `RESTORE STREAK` stays                              |

- The card sits above NEW GAME. The streak is a flame and a number; 0 shows the flame unlit.
- `daily-play` and `daily-continue` call `openDaily` then `router.replace("/game")`; NEW GAME and CONTINUE call `openNormal` first. The existing double-tap latch covers all of them.
- Screen-reader labels state the same facts in one sentence, for example "Daily puzzle, 22 December. Streak 5 days. Play."

- [ ] **Step 1: Write the failing tests:** one per row of the table (text and testID present, others absent); pressing `daily-play` twice starts one try; NEW GAME while a Daily try is loaded starts a normal run and leaves the Daily slot intact; the restore button calls `useStreakRestore().restore`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** `npx jest` — Expected: PASS.
- [ ] **Step 5: Commit.** `feat(daily): Daily card on Home`

### Task 10: The Daily in play, its results, Settings and Share (after the look is approved)

**Files:**

- Create: `src/components/DailyResults/DailyResultsView.tsx`, `app/daily-results.tsx`
- Modify: `app/game.tsx`, the score header and power-up bar components it uses, `src/hooks/useGameAudio.ts` (or where events map to sounds), `app/settings.tsx` and its view, `src/ui/dailyCopy.ts`
- Test: `__tests__/integration/dailyGameScreen.test.tsx`, `__tests__/components/DailyResultsView.test.tsx`, the existing settings test file

- In a Daily: the header shows "12 LEFT" where a normal run shows its star target, and the star row uses the Daily's targets; the three power-ups show "FREE" or "USED", never the AD mark, and never open an advertisement; a practice try shows "PRACTICE" beside the date.
- `dailyFinished` with `allPlaced: true` plays the existing star-earned sound and the existing big-clear celebration; with `allPlaced: false` it plays the existing game-over sound. No new sound files.
- A finished scored try goes to `/daily-results`; a finished practice try goes there too, marked practice. In a scored try the pause menu has no restart and no End Run: the owner chose that only a try played to its end counts, so the only way out is Home, which leaves the try saved. Practice keeps both.
- Daily results: score, stars, streak line ("Streak 6" or, at 1 after a break, "New streak: 1"), the restore offer as on Home, `PRACTICE`, `SHARE`, `HOME`. A milestone plays the celebration once.
- Share uses React Native's `Share.share` with exactly `BlastDown Daily, 22 Dec: 2 of 3 stars, 4,120. Streak 5.` No link.
- After the first finished scored try, when `reminder` is `"unasked"`, the results show "Remind me tomorrow?" with `YES` and `NO THANKS`. Either answer is stored and the question never returns.
- Settings gains "Daily reminder" (on/off), wired to `setReminder`.

- [ ] **Step 1: Write the failing tests:** no element with the AD mark exists in a Daily game screen at any power-up state; Freeze in a Daily applies without calling `AdService.showRewarded`; the header counts down 33 to 0; finishing routes to `/daily-results`; restart and End Run are absent in a scored try and present in practice; the share text for a fixed result equals the string above; the reminder question shows once; the Settings switch reflects and changes the choice; a normal run's game screen snapshot of power-up labels is unchanged.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** `npx jest`, `npx tsc --noEmit`, `npx eslint src app __tests__`, `npx prettier --check .` on changed files — Expected: all clean.
- [ ] **Step 5: Commit.** `feat(daily): play, results, share and reminder switch`

### Task 11: Test build and emulator checks

- [ ] **Step 1:** Build with `.local/tools/build-test-apk.ps1` at the next version code. Keep it as `qa-evidence/V2-STAGE-3/BlastDown-V2-daily-test.apk`.
- [ ] **Step 2:** On `BD2_FIX_001`, installed over build 28 with a normal run in progress, capture to `qa-evidence/V2-STAGE-3/daily/`:
  - the build-28 run still opens; Home shows the card in ready, inProgress and done;
  - a full Daily: free kit used, no AD mark, pieces-left count, ending, results, practice;
  - the reminder question, the permission prompt, the notification (set the emulator clock to 18:59), the Settings switch;
  - a streak of 2, one day skipped by moving the clock with the network on (internet time must win: note what the card shows), then the same with the network off;
  - clock set back with the network off: yesterday's puzzle does not reopen;
  - clock set forward 5 days with the network off: locked line; network on: unlocked on the true date;
  - a real skipped day reproduced by editing the saved record through the dev tools, then restore with a test advertisement: closed early (nothing), completed (restored);
  - reduced motion on, and 360x640 at font scale 1.3, for Home and results.
- [ ] **Step 3:** Write in the ledger what was seen for each line and what could not be checked. Do not describe a line as checked unless a capture shows it.
- [ ] **Step 4:** Report to the planner session. Do not push; the planner reviews first.

## Not in this plan

Privacy policy text, `docs/GAME_RULES.md` and `docs/DECISIONS.md` (the planner writes them), sending stats (3b), a production advertisement unit, iOS.
