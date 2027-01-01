# Playtest fixes ledger (2027-01-01)

Fixes for the faults found by the hostile code tester on 2027-01-01
(`qa-evidence/V2-PLAYTEST/code/REPORT.md`, code tested: `642b243`). Finding
numbers are the report's. Branch `feat/v2-stage-4a-money-features`, from
`3f6d592`. Builder: Claude Opus 5.5; the planner session reviews.

Every fix was written test-first: the regression test was run against the
unfixed code and seen to fail for the reason the report gives, then the fix
made it pass. Nothing here was checked on a phone or an emulator (the emulator
belonged to another tester), and no build or over-the-air push was made.

## F1. Clock set back: runs deleted, the Daily's scored try reopened

- **Cause.** `src/domain/game.ts` stamped every change with the raw clock
  (`lastUpdatedAt: now`) in five places (placement, Freeze, Defuse, Undo, the
  continue). The save guard (`isValidRun` in `schemas.ts`) rejects a run whose
  `lastUpdatedAt` is before its `startedAt`, and `loadActiveRun` then deletes
  the slot. A clock set back to before the run began therefore deleted a normal
  run, and deleted the scored Daily try, so the next open started a new scored
  try of the same puzzle.
- **Tests.** `__tests__/domain/clockSetBack.test.ts` (each of the five writes
  with the clock behind the start; a stored save repaired; any other fault
  still rejected), `__tests__/integration/clockSetBack.test.tsx` (the report's
  normal-run case at 1 minute and 24 hours back, and the Daily case: three
  reopenings after setting the clock back now resume the one try, one
  `daily_start`), `__tests__/domain/clockJumpSimulation.test.ts` (seeded: 60
  normal runs and 24 Daily tries, 150 steps each, the clock jumping up to two
  days either way between moves and 15% of the time to before the run began;
  every state must pass the guard and come back unchanged from save and
  reload). All three failed on the unfixed code (the simulation with "guard
  rejected the state").
- **Fix.** The domain stamps `Math.max(state.startedAt, now)` (`updatedAt` in
  `game.ts`). `inspectActiveRun` first mends a run, and its copy for Undo,
  whose only fault is `lastUpdatedAt < startedAt` (both non-negative integers)
  by moving `lastUpdatedAt` up to `startedAt`; the full guard still runs after,
  so any other fault still rejects. The guard itself is unchanged.
- **Existing test changed.** `storageSchemas.test.ts` "rejects ... backwards
  timestamp" expected a deletion, which is the fault; it now checks the repair,
  and a backwards timestamp together with another fault is still rejected.
- **Other stored values a clock change alone could make invalid.** Checked by
  reading: the profile (`createdAt`, `updatedAt`, `lastFullScreenAdAt` are only
  checked as numbers), the envelope's `savedAt`, the Daily guard anchor (only
  checked as finite), the statistics queue (`at` finite, `dayN` any integer,
  `lastRecordedDay` is clamped at 0 by `dayNumber`). None is compared with
  another time, so none can be made invalid by the clock alone. F12 below adds
  ranges to Daily dates and times; they were chosen wide enough (1970 to 2999)
  that no phone clock can produce a value outside them.
- **Rulings.** (1) `lastUpdatedAt` now means "last change, never before the
  start"; it feeds only `run_end`'s `durationMs`, which was already clamped at 0. If wrong: durations on a clock set back read as 0 instead of negative,
  which is what they read before. (2) The repair is in the loader, not the
  guard, so `isValidGameState` stays strict for every other caller.
- **Side effects on out-of-scope notes.** None.
