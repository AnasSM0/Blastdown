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

## F2. A wrong environment name shipped free rewards

- **Cause.** `app.config.ts` turned a missing `EXPO_PUBLIC_APP_ENV` into
  `development` and accepted any other value; `createDefaultAdService` gave
  every name except `production` and `preview` the stand-in service, which
  answers `earned` with nothing shown.
- **Tests.** `adMobProductionConfig.test.ts` "the environment name": `""`,
  `prod`, `Production`, `production ` (trailing space), `staging`, `dev` are
  refused; `development`, `preview` and unset are accepted.
  `defaultAdService.test.ts` "a release bundle": with `__DEV__` false on
  Android, an empty `extra`, `""`, `development`, `prod`, `Production`,
  `production ` and `staging` all answer `unavailable` for all five rewards and
  the advertisement between runs, and Google is not started. 18 tests failed on
  the unfixed code (F2 and F3 together).
- **Fix.** `app.config.ts` throws on any value other than the three (unset is
  still `development`). `createDefaultAdService`: production and preview as
  before; then the stand-in only when `__DEV__` is true or the platform is not
  Android/iOS; otherwise the unavailable service.
- **Existing test changed.** `testUpdatesConfig.test.ts` listed `staging` as an
  environment with updates off; a `staging` config now cannot be made at all, so
  that row was removed (the refusal is tested in `adMobProductionConfig`).
- **Rulings.** (1) An empty `EXPO_PUBLIC_APP_ENV=""` is refused, not read as
  unset. If wrong: a build environment that exports the variable empty stops at
  config instead of building a development app; the fix is to unset it.
  (2) A production bundle on a platform other than Android/iOS keeps the
  unavailable service (stricter than "mock when not native"), as before.
  (3) A development _release_ bundle on a phone (`__DEV__` false, env
  `development`) now shows no advertisements and grants nothing; nothing in
  the project makes one today (the local test build script uses `preview`).
- **Not verified.** A real release bundle was not built; `__DEV__` is set to
  false in the test instead.

## F3. Paid Undo and streak restore had no production unit

- **Cause.** `app.config.ts` never read a unit for `rewarded_undo` or
  `rewarded_streak_restore`, so `extra.adMobRewardedUnitIds` never held one and
  both were always `unavailable` in production.
- **Tests.** `adMobProductionConfig.test.ts`: "reads the Undo and streak
  restore units when they are set" (Android and iOS names; a Google sample unit
  is refused) and "warns once, naming every advertisement without a production
  unit" (one `console.warn` naming exactly the missing variables, none when all
  six are set, none for a test build). Both failed before the fix.
- **Fix.** `ADMOB_{ANDROID,IOS}_REWARDED_UNDO_UNIT_ID` and
  `ADMOB_{ANDROID,IOS}_REWARDED_STREAK_RESTORE_UNIT_ID` are read like the
  continue's, stay optional, and go into `extra`. `readUnitIds` in
  `defaultAdService.ts` already read every placement from `extra`, so only its
  comment changed. A production config prints one warning on stderr
  (`console.warn`, so tools reading the config from stdout are not disturbed)
  listing every missing unit variable, the advertisement between runs included.
  `docs/MONETIZATION.md`, the checklist row and `.env.example` updated; the row
  stays OPEN because the owner still has to create the units.
- **Rulings.** A warning, not a failure, as the task asked (the report
  suggested failing the build). If wrong: a production build without the new
  units still ships, with those two advertisements unavailable, as today.
- **Pre-existing, not changed.** With `BLASTDOWN_BUILD_PLATFORM` unset, the
  production branch reads the Android units and then overwrites them with the
  iOS ones. Builds set the platform, so this does not reach a build; noted only.

## F4, F5, F14. The Google adapter (`GoogleMobileAdsService.ts`)

- **Causes.** F4: a tap joined a pending preload (which never shows the consent
  form) and, when it ended with nothing, answered `error`; the CONTINUE button
  is then gone. F5: the reward show had no safety net if Google never reported
  closing, and consent information, SDK start and the consent form were waited
  for without limit, so PLAY AGAIN and the reward buttons could stay locked.
  F14: a preloaded advertisement was kept for ever, however old.
- **Tests** (`googleMobileAdsService.test.ts`, "playtest fixes" block; 11
  failed on the unfixed code): the F4 tap during a preload that needs the form
  now shows the form once and the one fresh advertisement, `earned`; F5 a show
  that never closes answers `closed` exactly `INTERSTITIAL_RETURN_GRACE_MS`
  after the game is back in front, an `earned` before that is honoured, a late
  `earned` after the answer changes nothing, an advertisement that never opens
  while the game stays in front answers `error`, a consent request or SDK start
  that never answers lets the tap come back with `error`, and leaving a run
  comes back from a form that never answers; F14 a reward advertisement loaded
  five hours earlier, or loaded "after" the clock was set back, is loaded again
  and the new one shown, and an old advertisement between runs answers
  `unavailable` and a new one loads, while one 50 minutes old is still shown.
- **Fix.** Each pending load remembers whether it may ask the form; a tap that
  joined a preload which ended empty, or got an advertisement too old, starts
  one fresh load that may ask the form. Map entries are removed only if they
  are still the same load. A loaded advertisement carries the time it loaded;
  older than `LOADED_AD_MAX_AGE_MS` (55 minutes) or with a negative age (clock
  set back) it is thrown away, for reward advertisements and the one between
  runs alike. The reward show now has the between-runs safety net: once the
  game has left the front and come back, no close within
  `INTERSTITIAL_RETURN_GRACE_MS` answers `earned` if the reward was earned,
  otherwise `closed`; plus an opening watchdog (`REWARDED_OPEN_LIMIT_MS`, 15 s)
  that answers `error` if the advertisement neither reports opening nor takes
  the game out of the front; a throw from `show()` answers `error`. Consent
  information and SDK start are limited to 15 s each and the consent form to
  120 s; a limit that runs out is not remembered (the next request asks again),
  and an answer that arrives later is still kept for the session.
- **Rulings and their cost if wrong.** (1) The watchdog relies on Google's
  `opened` event or the app leaving the front. If a device gives neither while
  the advertisement is really showing, the player watches it and gets no
  reward after 15 s (`error`). Not verified on a phone. (2) The form limit is
  120 s: a player still reading the form after that gets no advertisement this
  time (their answer is kept for the next). (3) Reuse of the between-runs grace
  (3 s) for the reward show: a close that Google reports more than 3 s after
  the game is back in front would be answered as the safety net's answer
  instead; the reward is still given if it was earned.
- **Side effects on out-of-scope notes.** N3 (closing a reward advertisement
  early resets the two-minute gap) is unchanged: the safety net answers as a
  close does.
- **Not verified.** Real Google advertisements, consent forms and their timing;
  whether Google ever fails to report a close.

## F6. Daily expiry from the raw phone clock

- **Cause.** `tryExpired` in `DailyProvider.tsx` read `reading.netMs ?? reading.wallMs`,
  so without fresh internet time the raw phone clock decided whether a try was
  past 03:00 of the next day, going round the date guard.
- **Tests.** `__tests__/integration/dailyTrustedExpiry.test.tsx`: online at
  10:00 with the phone 17, 24 or 48 hours ahead, then a refresh offline a
  minute later keeps today's try open (was closed, `done`); offline in the same
  switch-on 30 hours later with the clock set back, the try is closed as not
  finished and no streak (was kept open); after a restart with the clock behind
  a guarded date two days later, the try is closed (was kept open). All five
  failed on the unfixed code.
- **Fix.** `resolveDailyDate` now also returns `timeMs`, the time the guard
  counts from (internet time, anchor plus time since switched on, or the clock
  it accepted; null in doubt). The pure `isTryPastGrace` in `dateGuard.ts`
  works out expiry from it, taking the start of the guarded day where the
  guard kept a later date than that time reads. In doubt nothing is closed, as
  before.
- **Rulings.** After a restart (rule 3) the guard accepts the phone clock as
  before, within its limits; a clock set back there reads as the start of the
  guarded day. If wrong: a player who restarts and sets the clock back on the
  day after a try can still finish it until the guarded date moves on, which
  is the design's existing honest limit for rule 3.
- **Side effects on out-of-scope notes.** F7 (a missed day played late) is not
  changed: it is about which date is today, not about expiry.

## F8. A failed save lost the result

- **Cause.** "See results" (`handleResults` in `app/game.tsx`) and the results
  screen's mount called `settleCurrentRun()` and then `clearActiveRun()` at
  once, without waiting for the profile write. `DailyProvider`'s `commit`
  swallowed a failed write, so the session cleared the Daily slot after
  `recordScoredTry` whatever happened, and the refresh path did the same.
- **Tests** (`__tests__/integration/failedSaveKeepsResult.test.tsx`, with a new
  real-provider screen harness `__tests__/fixtures/screenHarness.tsx`): see
  results with the profile write failing keeps the run, and the next launch
  saves best 8,888 and counts it once (`totalRuns` 3 to 4); the results screen
  keeps the run the same way; see results still clears the run when the write
  works; a Daily try whose record write fails stays in its slot and the next
  launch records it once (one result, finished, streak 1, slot cleared). The
  three failure cases failed on the unfixed code.
- **Fix.** `settleCurrentRun` now resolves to whether the profile was saved,
  and a repeat call for the same run returns the same answer. A new session
  call `settleAndClearRun` clears the normal slot only after that answer is
  yes, and only if no new run has started since (session generation) and the
  normal run is still held, so a slow write can never clear a new run's save.
  Both the game screen and the results screen use it. In `DailyProvider`,
  `commit` resolves to whether its write saved and remembers a failed one;
  `recordScoredTry` and `closeExpiredTry` resolve to whether the record holding
  the result is saved, and rewrite the whole record when the result is already
  held but its write had failed. The session and the refresh clear the Daily
  slot only on yes.
- **Existing tests changed.** `resultsScreen.test.tsx` and
  `gameResultsNavigation.test.tsx` mock the session; they now expect
  `settleAndClearRun` once instead of `settleCurrentRun` then `clearActiveRun`.
- **Rulings.** (1) Statistics are unchanged: `run_end` and `daily_finish` are
  still sent when the run is counted, so after a failed write and a relaunch
  the same run can be sent twice. If wrong: a rare double count in the
  statistics, never in the player's totals. (2) In the same session a failed
  profile write is kept in memory and saved by the next profile write that
  works (the profile is written whole), so a new run started after a failure
  does not lose the earlier best; the slot is then the new run's.
- **Side effects on out-of-scope notes.** None.

## F9. One failed read kept the Daily on "loading"

- **Cause.** `loadRecord` kept its promise even when the read failed, so every
  later call got the same rejection without reading.
- **Test.** `failedSaveKeepsResult.test.tsx` "is read again at the next
  refresh": the first read of the record fails; after one more refresh the
  record has been read twice, the status is no longer `loading`, and no
  rejection went unhandled. It failed on the unfixed code (`reads: 1`).
- **Fix.** A failed read is forgotten, so the next call reads again.
  `runRefresh` catches the failed read, reports it and ends that refresh, and
  never works on a default record in its place. The session's
  `recordScoredTry(...)` chain also catches a rejection.

## F10 and two deferred minors of stage 4a-1: leaving a finished run

- **Causes.** `useLeaveFinishedRun` asked for the advertisement between runs
  after the consent wait without checking that the player was still leaving
  (report: requested at `playing/turn1` of the next run). The results screen had
  no mounted guard, so closing it during the wait still started a new run and
  opened the game (4a-1 ledger, deferred). Pause could open during the wait
  after PLAY AGAIN, and Restart from there could start a second run (4a-1
  ledger, deferred).
- **Tests** (`__tests__/integration/leaveFinishedRunGuards.test.tsx`): the game
  screen closed during the wait and a new run started asks for no
  advertisement; waiting on the panel still gets it (a guard that passed
  before); the results screen closed during the wait starts no run, does not
  navigate and asks for nothing; Pause pressed during the wait does not open,
  and opens again once the new run has begun. Three failed on the unfixed code.
- **Fix.** `useLeaveFinishedRun` takes a `stillLeaving` check, asked just
  before sound is suspended and the advertisement requested. The game screen
  passes "mounted, the held run is still this ended run, still at game over"
  (the held run read from a ref, not the press-time render). The results screen
  has a mounted guard for the check and for its `next` steps. GameView sets a
  leaving mark on PLAY AGAIN, cleared when the ended run's end key changes, and
  `handlePause` refuses while it is set.
- **Rulings.** (1) Pause is refused, not hidden: the button is still drawn
  during the wait but does nothing. If wrong: a player may tap it once to no
  effect while the consent form or advertisement is on the way. (2) Because
  Pause is now refused during that wait, a consent form that never answers would
  leave the player with no way out; this is why F5 gives the form a limit
  (120 s). That reverses the stage 4a-1 ruling "the consent form ... is not
  given a time limit". Cost if wrong: on a very slow connection the form's web
  view could appear after the limit, over the new run; the player answers it
  there. The planner may want to put this to the owner.

## F11. Links into the game and results routes

- **Cause.** The Android manifest accepts `blastdown://` links. `app/results.tsx`
  settled and cleared whatever run the session held on mount, and `app/game.tsx`
  played whatever the controller held, saved or not.
- **Tests** (`__tests__/integration/routeLinks.test.tsx`, the report's four
  cases plus a control): `/results` over a live run goes Home, keeps the save,
  `canContinue` stays true, nothing is counted and no `run_end` is sent;
  `/results` at a fresh launch goes Home and counts nothing; `/game` at a fresh
  launch goes Home and saves nothing; `/game` for an ended run already counted
  at Home during its ending beat goes Home, so it cannot be continued and
  played on uncounted; the normal ways in (a started run, an ended normal run)
  still open both screens. The four cases failed on the unfixed code.
- **Fix.** Each screen decides once whether the session holds a run for it:
  `/results` when it opens (the held run is a normal run at game over;
  `hasActiveRun` is deliberately not required, since see results may already
  have cleared it), `/game` when the saved run is known (a Daily or practice try,
  or a started normal run not already counted at game over; new session query
  `isRunCounted`). Otherwise the screen draws nothing, does nothing and goes
  Home. Deciding once keeps the guard from fighting normal play (a run that
  ends on the game screen is counted there, and PLAY AGAIN starts the next run
  while the results screen is still up).
- **Existing tests changed.** `gameNavigation`, `betweenRunsAds` and
  `runEnding` mounted the game screen before any run existed and started one
  afterwards, which is now the link case. They now open it as the buttons do:
  `PlayFromHome` (starts a run, like Home's PLAY) or `OnceRunHeld` (shows the
  screen once the test has started its run), both in
  `__tests__/fixtures/screenHarness.tsx`. The session generation test in
  `gameNavigation` now counts from 1 (PLAY's run) instead of 0. The mocked
  sessions of `gameResultsNavigation` and `resultsScreen` gained the fields the
  guards read.
- **Rulings.** (1) A link to `/results` over the ended normal run that see
  results already opened shows those results again; it is not live, and
  settling it again does nothing. (2) The game route decides from
  `hasActiveRun` when the saved run is known; every button that opens it starts
  or holds a run first, in the same update as the navigation. If wrong (a
  button path that navigates before its run is held): that path would land on
  Home instead of the game. Not checked on a phone.
- **Not verified.** That a link actually opens these routes on a phone.

## F12. A Daily record that stopped the app opening

- **Cause.** The Daily parsers accepted any real calendar date and any finite
  time. `held.lastFinishedDate: "9999-12-31"` passed, and the streak's offer
  (`addDays`) then made "10000-01-03", which `daysBetween` refuses, so Home
  threw on every launch. `anchor.timeMs: 1e300` passed too, and the guard's
  date from it was "NaN-NaN-NaN", leaving the Daily on "loading".
  `streak.ts` itself has no parser; it only does the date arithmetic.
- **Tests** (`__tests__/domain/daily/dailyRecordFuzz.test.ts`): the report's
  two records are cut down (the held streak and the anchor are dropped), and a
  seeded fuzz of 3,000 damaged records (dates from 0001 to 9999 and an
  impossible 30 February; times of 0, -1, 1e300, the largest Date and beyond;
  damaged uptime and boot counts) times four readings (online; same
  switch-on offline; a restart with the clock back a day at UTC-12; no uptime
  at UTC+14) runs everything Home and the Daily do with a record (guard,
  streak view, finish, restore, removal, week row, day counts, try expiry,
  pruning) without a throw. Both failed on the unfixed code ("Not a daily
  date: 0NaN-NaN-NaN").
- **Fix.** `isDailyDate` (used only by the parsers) now also requires a date
  from 1900-01-01 to 2999-12-31, so every saved date is covered: streak,
  held, bridged, the guard's latest date, result keys, a saved Daily try's
  date and the statistics' first-open date. A new `isDailyTime` bounds the
  anchor's `timeMs` and `wallMs` to the same dates; `uptimeMs` and `bootCount`
  must be null or non-negative within that bound. A value outside is damage
  and falls back field by field, as before.
- **Rulings.** The range starts in 1900, not 1970, so that no value a phone
  clock can produce (a dead clock reads 1970, and a time zone west of UTC then
  gives 31 December 1969) is refused: that would be a new fault of the F1
  kind. It ends in 2999 so that the days the game adds to a date keep four-digit
  years. If wrong: a player whose phone clock reads after 2999 loses the
  affected saved field; no phone clock does that.

## F13. Two Defuse confirms before a redraw gave the second free

- **Cause.** `handleDefuseConfirm` decided "free" from `state`, the last drawn
  run. Two presses before a redraw both saw the first defuse as free, and the
  rules allow two uses, so both were applied without an advertisement.
- **Tests** (`__tests__/integration/doublePowerUpTaps.test.tsx`): Defuse's
  confirm pressed twice in one tick gives one defuse and asks for no
  advertisement (failed on the unfixed code with two defuses); Freeze and Undo
  pressed twice give one free use and ask for no advertisement (passed before,
  as the report says, and kept as guards).
- **Fix.** The controller gains `readState()`, the run as it is now (its
  synchronous copy). Defuse's confirm, Freeze and Undo decide both "may I" and
  "is it free" from it. Defuse's confirm also acts once per opening of the
  dialog. Using the live run for "free" alone would have sent the second press
  into the advertisement path; the live "may I" check and the one-confirm latch
  stop that, so the result is one use and no advertisement.
- **Existing tests changed.** Two hand-written controller stubs
  (`gameResultsNavigation`, `persistenceLifecycle`) gained `readState`.

# Device playtest items (planner items D1 to D10)

Faults from the emulator playtest of build 35
(`qa-evidence/V2-PLAYTEST/device/REPORT.md`), sent by the planner after the
code findings above. The device report's findings 3 and 4 are F1 above and its
findings 5 and 6 are F11. Same rules: test first, nothing checked on a phone.

## D10. The reminder answer asked twice (device finding 15)

- **Cause.** `DailyProvider.setReminder("on")` asked Android's permission
  question on every call, so a double tap on YES could ask it twice.
- **Test.** `__tests__/state/reminderSingleFlight.test.tsx`: two quick YES
  calls ask once, store `on` and log one `reminder_answer` (failed on the
  unfixed code: asked twice); a later answer after the first finished is still
  made.
- **Fix.** The answer is single-flight: while one is being made, another call
  returns the same promise and asks nothing.
- **Ruling.** A second answer during the first (YES then NO quickly) is ignored,
  not queued. If wrong: the player's second choice is lost; the card offers the
  choice again only where it already did.

## D5 and D6. Back on a question (device findings 8 and 9)

- **Causes.** The game screen's Back handler knew Pause and the restart
  question but not the Defuse card, so Back opened Pause over the card. Home had
  no Back handler for its new-game question, so Android left the app.
- **Tests** (`__tests__/integration/backOnQuestions.test.tsx`, pressing Back
  through every registered handler, newest first, as Android does): Back on the
  Defuse card closes it, opens no Pause and spends nothing; Back on Home's
  new-game question closes it and the saved run is still offered. Both failed
  on the unfixed code.
- **Fix.** The game screen's Back closes an open Defuse card first (as its
  CANCEL does). Home registers a Back handler while the new-game question is
  open, which closes it.

## Review of the F fixes (fresh reviewer, Fable 5.2, read-only)

Over `3f6d592..84c16e8` with the report, this ledger and `AGENTS.md`. Verdict
"ready with fixes": no Critical, one Important, five Minor. It also computed
Expo's fingerprint under the test-build environment read-only: 0 changed parts
against build 35.

- **Minor 2, fixed.** A Daily result could still be lost: "already recorded"
  answered saved while the write holding it was still on its way, so a refresh
  running at that moment cleared the slot and the write then failed.
  `failedSaveKeepsResult.test.tsx` "a refresh that finds the ended try while its
  record write is pending keeps the slot when that write fails" failed on that
  code. `recordScoredTry` and `closeExpiredTry` now wait for the write chain
  before reading whether the record is saved, and work on the newest record.

## D1 to D4 and the review's Important 1: one design for advertisements

The planner asked for D1 to D4 as one coherent design with F4, F5 and F14, not
time limits fighting each other. They touch the same files
(`GoogleMobileAdsService.ts`, `useRewardedAction.ts`, `app/game.tsx`), so they
are one commit; each item below names its own tests.

**The design.** `AdService.showRewarded(placement, options)` takes
`onEarned` (called once, at Google's earned event, never without it) and
`stillWanted` (asked just before showing; false keeps the advertisement for the
next tap and answers `unavailable`). `showInterstitial(options)` takes
`onOpened`. In the Google adapter each tap has one wait,
`REWARDED_TAP_WAIT_MS` (6 s), from the tap until the advertisement is asked to
show; joining a preload, the F4 fresh load, consent information and SDK start
all fall inside it, and it stops while the consent form is up. Past it the tap
answers `error` at once; a load that finishes later is kept for the next tap
and never shown. A load still hanging from before the wait is not joined
again. Once asked to show, a full-screen advertisement that does not open
within `FULL_SCREEN_AD_OPEN_LIMIT_MS` (8 s, down from F5's 15 s) while the game
stays in front answers `error`; the F5 return grace is unchanged. The consent
form's native call is now remembered until it settles, so a second request
never opens a second form; waiters still stop after `CONSENT_FORM_LIMIT_MS`.
`useRewardedAction` now takes `{ apply, present, stillWanted }`: `apply`
changes and saves the state that owns the reward, once, at the earned event (or
when the result is `earned`, for a service that does not report the event),
whether or not the asking screen is still there; `present` plays the cue after
the close, only while the screen is there. One request at a time is now
app-wide (a gate in `AdServiceProvider`), and `pending` is app-wide too.

### D1. CONTINUE held the panel when no advertisement came (device finding 1)

- **Tests.** `googleMobileAdsService.test.ts` "device playtest items": a tap
  answers `error` exactly at `REWARDED_TAP_WAIT_MS` when consent information
  never comes; an advertisement that loads after the wait is not shown, and the
  next tap shows that one at once without a new load; the wait stops while the
  consent form is up (60 s on the form, then the advertisement is shown); a tap
  the caller no longer wants is not shown and the advertisement is kept.
  `rewardsKeptAndLocked.test.tsx` "D1": CONTINUE shows "Getting the ad ready…"
  while its request is out, then "No ad is ready." on a TRY AGAIN button that
  makes a fresh request and can earn the continue; the exits work once the
  advertisement has given up. The adapter and panel tests failed on the old
  code (the exits test is a guard that passed before).
- **Fix.** The tap wait above; CONTINUE's `stillWanted` is "this view is on
  screen, PLAY AGAIN has not been pressed, and the same ended run is held", so
  an advertisement that arrives after the player left is neither shown nor
  granted. The panel shows a loading line on CONTINUE while pending and, after
  a failure, the same button as TRY AGAIN with the line "No ad is ready.". One
  continue per run is still the domain's rule (`applyRevive`).
- **Player text added** (D1 asked for it): "Getting the ad ready…", "No ad is
  ready." and "TRY AGAIN" on the run-end panel. The streak restore's "No ad is
  ready. Try again later." is unchanged.
- **Rulings.** 6 s for the tap wait and 8 s for opening. If wrong: on a slow
  connection more taps end in "No ad is ready" (the load goes on and TRY AGAIN
  usually shows it at once); an advertisement that takes over 8 s to open after
  being asked is answered as failed and, if it then opens, gives nothing (the
  review's Minor 5 names the same risk for 15 s).
- **Not verified.** Real Google timings on a phone.

### D2. RESTORE STREAK, then PLAY: the reward was dropped (device finding 2)

- **Cause.** `useRewardedAction` ran `onEarned` only while the asking screen
  was mounted, and Home did not lock its other buttons while the restore's
  request was out.
- **Tests** (`rewardsKeptAndLocked.test.tsx` "D2"): Home ignores PLAY and HOW
  TO PLAY while the restore's advertisement is being asked for, and the
  restore then lands; an earned restore is kept even when Home has gone. Both
  failed on the unfixed code.
- **Fix.** Every reward's `apply` is called whatever the screen, and checks for
  itself that the reward still fits: the game's four rewards apply only to the
  same run (`runId`) they were asked for, and the domain still refuses an
  action that is no longer allowed; the restore honours the offer seen at the
  tap, as before. Home (every button, the Daily card and the footer links) and
  the Daily results screen (Home, Practice, Back) do nothing while the app-wide
  request is out. The game screen already locked its input on `pending`.

### D3. The app dying between "Reward granted" and the close (device finding 7)

- **Cause.** The reward was applied only when `showRewarded` resolved, at the
  close.
- **Tests** (`rewardsKeptAndLocked.test.tsx` "D3"): CONTINUE earned and then
  the app dies before the close: the saved run already holds the blast
  (`reviveUsed`, playing) and a relaunch offers Continue; paid Undo the same
  (saved `undoUses` 2, the move undone); the earned event twice and then the
  close grant once; a result of `earned` without the event still grants once.
  The first two failed on the unfixed code; the last two are guards.
- **Fix.** `apply` runs at the earned event and saves at once:
  `flushActiveRun` now saves `controller.readState()`, the live run, instead of
  the last drawn one, so the save needs no render. The restore commits the
  Daily record at the event. Sound and the success cue still come after the
  close (`present`). `apply` is latched once per request.
- **Ruling.** The pace update for reward advertisements (`afterRewardedAd` on
  `earned` or `closed`) still happens at the close: whether a reward
  advertisement closed early should start the two-minute wait is waiting on
  the owner, so its timing was not touched.

### D4. An advertisement between runs killed on screen was forgotten (device finding 13)

- **Test.** `rewardsKeptAndLocked.test.tsx` "D4": the advertisement opens and
  the game dies before it closes; the saved profile already has the pace moved
  on (`nextAdAtRun` 6) and the gap started. Failed on the unfixed code
  (`nextAdAtRun` 2).
- **Fix.** `useLeaveFinishedRun` counts the advertisement (pace, gap start,
  `between_runs_ad`) when Google reports it opened; the close then only moves
  the gap's start to the close, so the two minutes still run from the end of
  the advertisement. A service that does not report opening is counted at the
  close, as before.

### Review Important 1. PLAY AGAIN could lock on a between-runs advertisement that never opened

- **Test.** `googleMobileAdsService.test.ts` "answers error when it never opens
  and the game stays in front" (failed on the old adapter).
- **Fix.** The advertisement between runs has the same opening watchdog as the
  reward one (`FULL_SCREEN_AD_OPEN_LIMIT_MS`), so the leave goes on.

### Review Minor 3 (consent form limit) and the planner

The form's limit stays (120 s, its waiters only; the native call is now never
repeated while it is open, which answers the review's cost b). Cost a (a reward
tap after a slow form answer) is answered by D1's TRY AGAIN. The reversal of the
stage 4a-1 ruling still needs the owner's yes; it is in the report to the
planner. Not recorded in `docs/DECISIONS.md`, which this task may not touch.

### Review Minors 4, 5 and 6

- **4** (the game route guard rests on React batching the run and the
  navigation together): the reviewer checked it by reading React 19.2.3 and
  expo-router; added nothing here. It needs one pass on a phone (Results then
  PLAY AGAIN, Home PLAY right after a Daily, the tutorial's end).
- **5** (the reward safety net rests on AppState behaviour not seen on a
  phone): unchanged; it never grants without the earned event.
- **6** (F6 residue: after a restart, offline, with the clock exactly one day
  ahead, rule 3 accepts the next day and today's try can close): this is the
  design's existing rule 3 limit on the forward side; not changed.

## D7. Home's Daily card grew under the finger (device finding 10)

- **Cause.** While the Daily loads the card has no button; when it arrives the
  card grows and PLAY below it moves down.
- **Test.** `DailyCard.test.tsx` "D7": a loading card draws an empty space with
  the button's own style (the same `minHeight`) and nothing to tap. Failed on
  the unfixed code (no such space).
- **Fix.** While `status` is `loading` the card holds an empty view styled as
  its button. No other look change.
- **Ruling and limit.** The restore offer row cannot be held: whether there is
  an offer is only known once the record is read, and it appears at that read,
  which comes before the date check that ends `loading`. Reserving it for every
  player would make the card shrink instead for most of them. If wrong: a
  player with a restore offer on a very slow start can still see the card grow
  by the offer row. Not checked on a phone.

## D8. Links to nowhere and to the developer screen (device finding 11)

- **Cause.** The app had no not-found route of its own, so expo-router drew its
  "Unmatched Route" page with a link to its built-in sitemap, which lists every
  route. `app/dev-effects.tsx` drew an empty screen outside a development
  build; only the Settings row to it was gated.
- **Tests** (`__tests__/integration/unknownLinks.test.tsx`): an unknown path,
  the sitemap and the developer screen with `__DEV__` false each go Home and
  draw nothing. They failed on the unfixed code (no such routes).
  `effectHarness.test.tsx` "renders nothing from the route when the build is
  not a development one" now also expects the route to go Home.
- **Fix.** A small `GoHome` component (goes Home, draws nothing) behind new
  `app/+not-found.tsx` and `app/_sitemap.tsx` (expo-router uses a project's own
  files in place of its built-in ones, checked in
  `node_modules/expo-router/build/getRoutesCore.js`), and behind
  `app/dev-effects.tsx` when the harness resolves to nothing. Nothing in
  `app.config.ts` changed (turning the sitemap off there would change the
  fingerprinted configuration and stop pushes to build 35).
- **Not verified.** Opening these links on a phone.

## D9. Fast switch taps on Pause (device finding 16): not reproduced

- **What was tried.** `__tests__/state/fastSettingToggles.test.tsx` "five fast
  rounds over the four switches": the real `SettingsProvider` and
  `useSettingToggle`, four switches tapped in turn for five rounds in one tick,
  each tap carrying the flipped value a native switch would send. All four
  ended flipped, in memory and in storage, on the code as it was. Different
  settings do not overwrite each other: each change merges into the newest
  copy. So the symptom (three switches ending where they began) was not
  reproduced in Jest. The likely cause is below the app: the native `Switch`
  is controlled, and on a slow emulator a tap that lands before the re-render
  is reset to the old value; this cannot be run in Jest and was not checked on
  a phone.
- **Found on the way, fixed.** Settings writes were not ordered: each change
  started its own write, so a storage that finished them out of order could
  keep an older copy. "the last change is the one saved even when storage
  finishes writes out of order" failed on the code as it was (music saved as
  on). Writes now run one after another from the newest copy. Android's
  AsyncStorage runs its writes in order, so this does not explain the symptom
  on the emulator; it is fixed because it is cheap and certain.

**Review Minor 4, follow-up.** `routeLinks.test.tsx` "a run started in the same
update as the game screen opens it" starts the run and puts the game screen up
in one update, as the buttons do; the game opens. A guard test (it passed);
the on-phone pass the reviewer asked for is still not done.

## Second review (fresh reviewer, Fable 5.2, read-only, over `84c16e8..9f2788f`)

Verdict "ready with fixes": no Critical, five Important, seven Minor. Fixed:

- **I1.** CONTINUE's blast (and a paid Undo's board) happened under the
  advertisement, at the earned event, so the player came back to a board
  already blasted, in silence. Now only the save happens at the event: the
  blasted (or undone) run is computed with the pure domain call and written to
  the slot (`saveRunCopy`, new on the session); the controller applies it after
  the close, whether or not the screen is still up, and its sound and effect
  play then. A game that dies before the close reopens with the saved run.
  Freeze and Defuse have no event-driven cue and are unchanged.
  `rewardsKeptAndLocked.test.tsx` "I1" (both failed before: the run was already
  playing under the advertisement, the undo already on screen).
- **I2.** A tap that gave up still ran the F4 second load, could open the
  consent form over the next screen, and could hand on an advertisement that
  another tap then also showed. Loads are now claimed once: a tap that is no
  longer wanted takes nothing and starts nothing, and what arrives is left for
  the next tap. `keepForLater` is gone (also answers M7).
- **I3.** A load still running after the tap wait was replaced, so TRY AGAIN on
  a slow connection could restart it for ever. Loads are now always joined;
  one that never ends is bounded by the load (30 s), consent and start limits.
- **I4.** A consent form call that never settles held every later request 120 s.
  After one wait for it runs out, later requests do not wait for that call again
  (until it settles or the privacy choices are reopened), and the tap wait is
  switched back on. `showPrivacyOptions` resets the form state too.
- **I5.** Tests added: `googleMobileAdsService.test.ts` "second review fixes":
  a tap that gave up starts no second load and never asks the form; two taps on
  one load (the wanted one shows it once, and it is never handed out again);
  TRY AGAIN during a slow load joins it; a form that never answers is waited for
  once. All four failed before.
- **M1.** Back closed the Defuse card while its advertisement was out; it is now
  ignored then, as CANCEL is. `backOnQuestions.test.tsx` "D5 follow-up" (failed
  before).
- **M3.** `flushActiveRun` now depends on the stable `readState`, not the
  controller object.
- **M5.** The Daily recorders now wait until the write chain stops growing, not
  only for the tail seen when they started waiting.

Recorded, not changed:

- **M2.** An advertisement that opens after the 8 s watchdog answered `error`
  plays with no listener: a reward one gives nothing; one between runs is not
  counted for the pace, so another can be due at the next leave. Rare (Google
  would have to open it more than 8 s after being asked); left as a known cost
  of the watchdog.
- **M4.** If Android's permission question never answers, later reminder
  answers in that session are ignored (D10's single flight). Not seen; the
  question is Android's own dialog.
- **M6.** The Daily card can still change height on a first-ever load (no week
  row until a date is known) and when the "done" or "locked" line arrives. D7
  held the button only, as asked ("no look change beyond holding the space").

## Third, focused review (Fable 5.2, read-only, over `9f2788f..85d543d`)

Verdict "ready with fixes": no Critical, two Important, four Minor. Fixed, with
tests that failed first:

- **I-A.** A tap's load that ended with nothing after its tap gave up stayed in
  the map, so the next tap got nothing at once and started no load. Every load
  that ends with nothing is now forgotten. `googleMobileAdsService.test.ts`
  "third review fixes": "a tap's load that fails after the tap gave up does not
  stop the next tap loading".
- **I-B.** The consent form could still open for a tap that gave up, on that
  tap's own first load (consent information arriving after 6 s). Each load now
  knows the taps waiting on it, and the form is asked only while one of them is
  still wanted. "no consent form opens for a tap's own first load once the tap
  gave up".
- **M-b.** An earned reward whose show then ended in `error` was saved but not
  applied on screen (for Undo, the next move would then overwrite it). The apply
  after the close now follows the earned event, not the final result.
  `rewardsKeptAndLocked.test.tsx` "third review, M-b".
- **M-c.** `setFormUp` now does nothing when the value is unchanged, so a late
  settle cannot give a waiting tap a second 6 s.

Recorded, not changed:

- **M-a.** On iOS, an "inactive" flush after the earned event could save the old
  run over the saved copy, and a kill then would lose the reward. Not reachable
  on Android (the advertisement's activity sends "background" before the earn
  and nothing after). iOS release is out of scope (`AGENTS.md`); to fix before
  any iOS build: make the background flush prefer a copy saved after the last
  controller change.
- **M-d.** After a consent form call that never settles, the first request can
  still wait up to 120 s (the form may be up), and later reward taps answer
  "no ad" at once until the privacy choices are reopened or the app restarts.
  This is the I4 trade-off as designed.

# Play closed-test build setup (planner add-on, 2027-01-01)

Set up after the fixes above and their reviews. Configuration and scripts only:
no build, no upload, no push, nothing changed at Expo or Google, the hand-kept
`android/` folder and `src/config/testUpdates.json` untouched. The owner chose
"Yes, own channel" (2027-01-01): the Play test build takes over-the-air fixes
on a channel of its own, so nothing reaches its testers before it is reviewed.

## 1. The closed update track

- **What.** `BLASTDOWN_UPDATE_TRACK=closed`, with `EXPO_PUBLIC_APP_ENV=preview`,
  gives channel `closed`, runtime version `play-36` and the test track's launch
  wait; everything else is a preview build (Google's sample advertisements,
  statistics kind "test"). The values are in `src/config/closedTestUpdates.json`
  beside `testUpdates.json`. Any other value of the variable, the empty string,
  or the variable with `production` or `development`, stops the config.
- **Tests** (`testUpdatesConfig.test.ts` "the closed test's update track"): the
  closed channel and runtime; otherwise equal to a preview config; the four
  refusals; unset leaves the test track as it was. The first and the refusals
  failed before the change.
- **Build 35 is not affected.** With the variable unset the resolved
  configuration is unchanged. A first version imported the new JSON file at
  the top of `app.config.ts`; the read-only push check then refused build 35,
  because Expo's fingerprint counts every file the configuration loads
  ("Phone-level parts differ ... src/config/closedTestUpdates.json"). The file
  is now read only on the closed track, and the same check accepts a `test`
  push for build 35 again (159 parts equal).

## 2. The `closed-test` build profile

- `eas.json` `build.closed-test`: app bundle, `autoIncrement`, EAS environment
  `preview`, channel `closed`, and the env `EXPO_PUBLIC_APP_ENV=preview`,
  `EXPO_PUBLIC_CINEMATIC_BOARD=0`, `BLASTDOWN_BUILD_PLATFORM=android`,
  `BLASTDOWN_UPDATE_TRACK=closed`, `NPM_CONFIG_OMIT=optional`. No `submit`
  entry. Test: `__tests__/tooling/closedTestProfile.test.ts`. `eas.json` is not
  one of the phone-level parts the push guard compares.
- **Ruling.** `channel: "closed"` is set in the profile as well as in the
  configuration's request header, so Expo's build service and dashboard agree
  with what the app asks for. If wrong: none known; both name the same channel.

## 3. A fresh cloud prebuild against the hand-kept `android/`

- **Pre-flight.** `git archive` of `d524005` into `.local/tmp/closed-prebuild`
  (outside the tracked tree, `node_modules` joined by a junction, removed
  afterwards junction first), then `npx expo prebuild --platform android
--no-install --template ./node_modules/expo/template.tgz` (the template in
  the installed `expo` package, so nothing was downloaded) with the
  closed-test environment (`EXPO_PUBLIC_APP_ENV=preview`,
  `EXPO_PUBLIC_CINEMATIC_BOARD=0`, `BLASTDOWN_BUILD_PLATFORM=android`,
  `BLASTDOWN_UPDATE_TRACK=closed`, `CI=1`). Compared with `D:\blastdown\android`
  leaving out build leftovers (`build`, `.gradle`, `.cxx`, `.kotlin`,
  `local.properties`). Logs: `.local/logs/closed-prebuild-{1,2}.log`.
- **Every difference found (35 files), and what was done:**
  - `app/build.gradle` `versionCode` 35 against 1: expected (Expo's counter
    sets it in the cloud).
  - `AndroidManifest.xml`: the update channel header (`test` against
    `closed`) is expected; otherwise the same entries in another order (two
    `tools:node="remove"` permission lines and the runtime version meta-data
    line). Order does not matter to Android's manifest merger. Nothing done.
  - `res/values/strings.xml` `expo_runtime_version` `test-35` against `play-36`:
    expected; the same string otherwise, reordered.
  - `res/values/colors.xml`: the same three colours in another order, including
    the splash colour, so the launch screen colour kept by hand comes out the
    same. Nothing done.
  - `gradle.properties` `MaxMetaspaceSize=1024m` against `512m`: **matters**
    (a build with 512m dies in `:expo-updates:kspReleaseKotlin`). Fixed through
    configuration: `plugins/withGradleMetaspace.js`, a local plugin on
    `expo/config-plugins` (already installed), listed in `app.config.ts` on the
    closed track only, so the test track's configuration is unchanged. A second
    prebuild with it gave an identical `gradle.properties`. Tests:
    `__tests__/tooling/gradleMetaspacePlugin.test.ts` (failed before the plugin
    existed).
  - 30 launcher and notification pictures (`mipmap-*/ic_launcher*.webp`,
    `drawable-*/notification_icon.png`): same sizes, same pictures, drawn from
    the same files under `assets/` that `scripts/make-icons.py` also uses; the
    bytes differ because the two resize differently. Measured: launcher icons
    differ by a mean of 0.6 to 5 of 255 per channel (edge pixels); the
    notification icons' alpha (the only thing Android draws for them) is the
    same shape, and the large colour difference is in fully transparent pixels.
    Nothing done: a player sees the same icons. If the owner wants the
    hand-scaled ones in the Play build too, it would take a plugin that copies
    them, not done here.
- **Nothing was stopped for a download or a hand edit.**
- **Build 35 still accepted.** With the plugin in place the read-only push
  check still accepts a `test` push for build 35 (159 parts equal).
- **Not checked without a real cloud build.** Whether Expo's build machine makes
  the same `android/` (it runs its own prebuild, with the same template and
  plugins); whether the bundle then builds and signs; whether Play accepts
  version 36 over 8; whether the `preview` environment at Expo holds nothing
  that overrides these values.

## 4. Guarded build, record and push commands

- **What.** In `scripts/test-updates.cjs` (the `test` behaviour kept; every
  closed-track branch is behind an explicit track argument that defaults to
  `test`):
  - `closed-build [--run]`: refuses a tree with changes (the same local-only
    list as the push), checks the closed track resolves to `play-36`, prints
    the exact command with the `core.excludesFile` environment, and starts it
    only with `--run`. Dry run at `d5cf3c9` printed:
    `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile
GIT_CONFIG_VALUE_0=D:\blastdown\scripts\local-only-paths.gitignore npx
--yes eas-cli@23.2.0 build --profile closed-test --platform android`, and
    started nothing. It was not run with `--run`.
  - `closed-record --version-code <n> --commit <sha>`: refuses a tree with
    changes or a HEAD that is not that commit, checks the runtime version, and
    writes `scripts/closed-test-build.json` (version code, runtime version,
    commit, parts). The parts are Expo's fingerprint under the closed-test
    environment only; `android/` is not hashed for this track.
  - `push --track closed [--note ...]`: the push with the same guards, against
    that record, to the `closed` channel only, checking afterwards what Expo
    hands out for `play-36`. `push` without `--track` is the `test` push as
    before; `--track test`, `--track=closed`, repeated or other options are
    refused.
- **Tests.** `__tests__/tooling/closedTrackUpdates.test.ts` (track parsing and
  refusals, one channel per export, the closed environment only for the closed
  track, the closed push guard passing and refusing other parts, another
  runtime or no record, the served check for `play-36`, the build command and
  `--run`, the record's arguments and its refusal of another commit or
  runtime). Six failed before the script change. `testUpdatesPush.test.ts`
  "takes a note and nothing else" now also expects `track: "test"`.

## 5. Settings

Settings reads the installed build number from the phone and shows "Build 36",
then "As installed, no update yet" or, for a pushed version, "Updated <date,
time>" and its note. No line says the build was installed by hand, so nothing
changed.

## 6. Docs

`docs/TEST_PLAN.md` ("The Google Play closed-test build and its own update
channel"), `docs/PLAYSTORE_RELEASE_CHECKLIST.md` (the test advertisements row is
DONE, decided 2026-12-27; a new OPEN row for the closed-test build and channel),
`BUILD_SPEC.md` (the build kinds line).

## Commands for the planner (none of them run here)

1. Set Expo's counter so the next build is 36:
   `npx eas-cli@23.2.0 build:version:set --platform android --profile closed-test`
   (enter 35).
2. Before the first `--run` (added after the review of 2027-01-01): make sure
   Expo holds the app's Play upload key for Android. Every earlier build was
   made on this computer from the hand-kept `android/`, so Expo may hold no
   key, or a different one. `--run` starts `eas build` with `CI=1`, so a
   missing key fails the build rather than asking; a key made up by Expo
   would be refused by Play as the wrong upload key. Check it in Expo's
   credentials for the project (by hand, or `eas credentials`, which this
   session did not run) and upload the existing keystore if it is not there.
3. From a clean tree at the commit to build:
   `node scripts/test-updates.cjs closed-build` (check the printed command),
   then `node scripts/test-updates.cjs closed-build --run`. The run itself
   also sets the test-build variables (`CI=1`, `NODE_ENV=production`,
   `EXPO_NO_DOTENV=1`) and drops any `EXPO_PUBLIC_*`, `ADMOB_*` and
   `BLASTDOWN_*` from the shell; the printed line does not show those.
4. When Expo's build has finished, from the same commit:
   `node scripts/test-updates.cjs closed-record --version-code 36 --commit <sha>`,
   then commit `scripts/closed-test-build.json`.
5. Upload the app bundle to the closed test by hand in Play Console.
6. Later, reviewed fixes for the testers:
   `node scripts/test-updates.cjs push --track closed --note "..."`.

## Rulings

- The closed values are read only on the closed track (not imported at the top
  of `app.config.ts`), because Expo's fingerprint counts every file the
  configuration loads. Cost if wrong: none known; a test that checks the test
  track's config is unchanged, and the read-only push check, both pass.
- The Gradle plugin is listed on the closed track only, for the same reason.
- The icon pictures from the cloud prebuild are accepted as they are (same
  pictures, resized by Expo's own tool). Cost if wrong: on some launchers the
  icon edges may look a fraction softer or sharper than on build 35.
- No `submit` profile: the owner uploads by hand, as asked.

## Build 35

After every commit above, the read-only push check (Expo's fingerprint under
`scripts/test-build-env.json` plus the hand-kept `android/`, compared with
`scripts/test-update-build.json`) accepts a `test` push for build 35: runtime
`test-35`, 159 parts equal. `scripts/test-update-build.json` is unchanged.

## Not verified without a real cloud build

Expo's own prebuild and Gradle run; signing with the upload key at Expo; Play
accepting version code 36 over 8; what Expo's `preview` environment holds; the
first over-the-air push to `closed` and a phone taking it. Nothing in this
section was independently reviewed.

# Owner decisions of 2027-01-01

The owner answered the open pace questions (chosen labels, verbatim): "Only
watched ads count (Recommended)", "Count restarted runs (Recommended)", and
for the late Daily by time zone (F7) "Leave for now (Recommended)". F7 stays
as it is.

## P1. Only watched advertisements count

What the owner was shown: only a reward advertisement watched to the end starts
the two-minute wait; one closed early changes nothing, so the advertisement
between runs still shows when due.

- Cause: `useRewardedAction` stamped `lastFullScreenAdAt` on an `earned` or a
  `closed` result (stage 4a-1 Task 6 ruling).
- Test first (`__tests__/components/useRewardedAction.test.tsx`, "the pace of
  advertisements between runs"): "a reward advertisement closed before its
  reward leaves the gap alone" failed (gap stamped), and "a reward earned
  before the show then failed still starts the gap" failed (gap left at 0).
- Fix: the gap is stamped when the reward was earned: an `earned` result, or
  the earned event seen during the show (the third review's case of an earned
  reward whose show then ends in error). Applies to every reward placement,
  the streak restore included.
- The advertisement between runs keeps device item D4: counted when it opens,
  the gap moved to its close.
- Docs: the stage 4a design spec (section 2) and `docs/MONETIZATION.md`;
  comments in `src/config/ads.ts` and `src/domain/adPace.ts`.
  `docs/DECISIONS.md` still records the 2026-12-27 reading ("a reward
  advertisement also starts the two minutes"); it is not mine to change, so
  the planner may want to add the owner's answer there.
- Ruling: an earned reward whose advertisement then reports an error counts as
  watched. Cost if wrong: an advertisement between runs is skipped for two
  minutes after such a reward.

## P2. Restarted runs count

What the owner was shown: a run given up after at least one minute of play
counts as a finished run for the advertisement pace; when one is due it shows
before the next run starts, never during play; the pace stays Standard.

- Before: `settleRun` moved the pace only for a run ended by game over. A run
  replaced by Restart or NEW GAME was settled inside `startNewRun` (Runs
  played, statistics, `run_end`) and counted for nothing, and neither path
  asked for the advertisement between runs.
- Tests first:
  - `__tests__/domain/adPace.test.ts`, "a run given up": 59,999 ms does not
    count, 60,000 ms does; nothing placed, a Daily or practice try, an ended
    run, and a clock set back never count. Failed (no such rule).
  - `__tests__/domain/settlement.test.ts`: "a run given up after a minute's
    play adds one finished run" failed; under a minute, a long run replaced
    without being given up, and "counting a given-up run changes nothing else
    in the profile" hold.
  - `__tests__/integration/givenUpRuns.test.tsx` (real screens and
    providers). Failed before the fix: Pause then Restart as the second
    counted run shows the advertisement over the given-up run before the new
    run (pace 2 and next at 4, Runs played +1, one `between_runs_ad`, one
    `run_end`); the first counted run shows none; within two minutes of the
    last advertisement none shows and one stays due; while it is up the pause
    menu cannot open, Back is kept, and the new run then pauses normally; a
    game dying during the advertisement leaves no run to continue, counted
    once; NEW GAME on Home with a normal run held, and with a Daily try held
    (the normal run is brought back first), shows it before the game opens,
    and no Home link or Back works meanwhile. Held before and after: under a
    minute counts for nothing and starts at once (Restart and NEW GAME); Pause
    then Home keeps the run and counts nothing.
- Fix:
  - `GIVEN_UP_RUN_MIN_PLAY_MS = 60_000` in `src/config/ads.ts`;
    `givenUpRunCounts(state)` in `src/domain/adPace.ts`; `settleRun(...,
{ givenUp })` counts it.
  - `settleCurrentRun` and `settleAndClearRun` take `{ givenUp }`; only the
    first settlement of a run decides, as before.
  - `src/hooks/useGiveUpRun.ts`: a run that counts is settled and its save
    cleared (so a game killed during the advertisement does not bring it back
    under CONTINUE), then left by `useLeaveFinishedRun`, PLAY AGAIN's path
    (consent timing, waits, limits, D4 counting). It refuses the
    advertisement once the given-up run is no longer held or no longer in
    play, or the screen is gone. A run that does not count starts over at
    once, exactly as before.
  - Game screen: a confirmed Restart that waits keeps the board locked, the
    pause menu closed and Back kept until the new run arrives (held per run,
    so the new run is never locked). The new run does not start if the screen
    closed meanwhile; the given-up run's save is already gone, so Home offers
    PLAY.
  - Home: NEW GAME's new run goes through the same hook, in both branches;
    while it waits every Home action is off and Back is kept.
- The counter: `finishedRuns` is read only by the pace (and by the start-up
  preload of the advertisement between runs). My Progress shows `totalRuns`
  ("Runs played"), which is unchanged in meaning: a given-up run with
  something placed was already counted there. So the pace keeps its own
  counter with no new field, and old saves load as before.
- Measuring play (ruling): from the run's `startedAt` to its `lastUpdatedAt`
  (its last move), both saved with the run. It is the least open to clock
  changes the run data allows: since F1 the last move is never stamped before
  the start, so a clock set back gives no time played, and time spent in the
  pause menu or on the question after the last move never counts. What it
  gets wrong: a run left open or closed and resumed later (the next day)
  counts the whole span as play; a clock moved forward during a run counts
  the jump as play. Cost if wrong: such a run counts for the pace after less
  than a minute of real play, so an advertisement between runs can come one
  run sooner.
- Ruling: a run ended by game over and then restarted from the pause menu
  (during its ending beat) is not "in progress": it counts as a finished run
  as before and, as before, shows no advertisement. Cost if wrong: one
  advertisement between runs comes a run later.
- Ruling: the given-up run's `run_end` event, Runs played and statistics are
  written at the confirm, not when the new run starts; nothing in them
  changes. No new event or field.
- Existing tests changed (intended): the Home harnesses of
  `homeNavigation`, `gameNavigation` (its Home part), `tutorialFlow` and
  `homeDaily` gained the advertisement and audio providers, which Home now
  uses as it does under `app/_layout.tsx`.
- Docs: stage 4a design spec section 2 and `docs/MONETIZATION.md`. Not
  changed, for the planner (owner-approved wording): `docs/PRIVACY_POLICY.md`
  says the advertisement between runs shows "After some finished runs, when
  you leave the run's end screen"; it now also shows after confirming Restart
  or NEW GAME on a run played a minute. `docs/PLAYSTORE_LISTING.md` says
  "only after a run has ended", which a given-up run arguably meets.
  `app/privacy.tsx` says "the ads shown between some runs", still accurate. `BUILD_SPEC.md` 11.3 is historical and was left.

## P2 privacy sentence (owner-approved)

On 2027-01-01 the owner approved one changed sentence in
`docs/PRIVACY_POLICY.md`, section "Advertising", for P2; the planner relayed
the exact wording. The old sentence ("After some finished runs, when you leave
the run's end screen, ...") is replaced word for word by the approved one,
which names runs that have ended or been given up and an advertisement before
the next run or when leaving the run's end screen, never while a run is being
played. `docs/privacy-policy.html` was rebuilt with
`node scripts/build-privacy-page.cjs`, and `--check` reports it matches. The
effective date stays January 1, 2027. No test pinned the old sentence; the
tooling tests (202) pass. `app/privacy.tsx`, `docs/PLAYSTORE_LISTING.md` and
the gh-pages branch are untouched; the planner publishes the public page.

## Independent review of the owner decisions and the closed-test setup

One fresh reviewer (Fable 5.2, read-only) over `fb5de50`, `5d4f410` and the
four setup commits `d524005`, `3f25b89`, `d5cf3c9`, `fc8ae2c`. Nothing
Critical; nothing Important in P1 or P2. It checked and found sound: single
counting of a given-up run (also across a death between the profile write and
the save being cleared), the profile read after the settlement, the
generation guard against a late clear, the Restart latch, the Pause and Back
locks and their release on the new run, and `totalRuns` unchanged in meaning.

- Important 1, fixed: nothing stopped a second closed build from keeping
  runtime `play-36` with other phone-level parts; `closed-record` would
  overwrite the record and `push --track closed` would then reach build 36's
  phones with a bundle they cannot run. Test first
  (`__tests__/tooling/closedTrackUpdates.test.ts`, "refuses a second closed
  build that reuses the runtime version with other parts", failed: did not
  throw). Now `closed-build` refuses before starting anything, and
  `closed-record` refuses to write, when the recorded closed build has the
  same runtime version and other parts; the message names
  `src/config/closedTestUpdates.json`. The same parts (a build made again from
  the same commit) still pass.
- Important 2, operational, not code: the cloud build's signing key. Added as
  step 2 of the planner commands above. Not checked here: no `eas` command was
  run.
- Minor 3: the printed build line leaves out the variables the run sets;
  written into step 3 above, code unchanged.
- Minor 4: `closed-record` trusts the typed version code and commit (it only
  checks the tree is at that commit). Recorded; the planner types the version
  code Expo reports.
- Minor 5: `clearActiveRun` leaves the persistence hook's `activeRef` true
  until the next render; a background flush in that gap (the advertisement
  opening at once) would save the given-up run again, and a game killed then
  would offer it under CONTINUE, not counted twice. Recorded, not changed.
- Minor 6: "one minute of play" is measured start to last move, so a short
  run resumed the next day counts (already the P2 ruling above). The planner
  may want to show the owner this reading.
- Minor 7: an advertisement between runs that never answers now holds the
  Restart or NEW GAME wait with Back kept; the existing limits
  (`FULL_SCREEN_AD_OPEN_LIMIT_MS`, `INTERSTITIAL_RETURN_GRACE_MS`) end a show
  that does not open or does not report its close once the game is back in
  front, and the consent form has its 120-second limit; a show that opens and
  never closes while the game stays behind it is not bounded. Recorded.
- Minor 8: a reminder tap during a wait can put Home over a still-mounted
  game screen and the advertisement could then open over Home; PLAY AGAIN has
  the same exposure. Recorded.
- Test gaps it named and left: a failed profile write during a give-up; a
  double tap on the Restart confirm (latched by `restartTransitionRef`); the
  screen unmounting mid-wait.

# Retest leftovers (2027-01-01)

From the emulator retest of build 35 (`qa-evidence/V2-PLAYTEST/retest/REPORT.md`,
"New, looks wrong" and checks 1, 7 and 9). Built on top of `a93918b`. Same rules
as before: test first, one commit per item, no emulator, no build, no push.

## R5. TRY AGAIN and CONTINUE stayed "busy" for screen readers

- Cause, from React Native's Android code
  (`ReactAndroid/.../uimanager/BaseViewManager.java`, `setViewState`): the
  spoken state (the content description, where "busy" lives) is recomputed
  only when the new `accessibilityState` names `busy` (or `expanded`). CONTINUE
  passed `{ disabled, busy: true }` while waiting and `{ disabled }` after, so
  "busy" stayed. TRY AGAIN sits in the same place in the panel as CONTINUE, so
  React reuses the same native view and it kept "busy" too.
- Test (failed first, `busy` was `undefined`): `RunEndPanel` "CONTINUE and TRY
  AGAIN say not busy, in so many words, once the wait is over".
- Fix: both buttons always pass `busy` (`true` only while the continue's
  request is out, `false` otherwise).
- Not checked with a screen reader or on a device.

## R4. A watched reward advertisement cut off by a killed app did not start the gap

- Cause: `useRewardedAction` applied the reward at Google's earned event
  (D3) but started the two-minute gap only once the show answered, at the
  close. A game killed in between kept the reward and lost the gap.
- Test (failed first, the gap was 0): `useRewardedAction` "the gap starts at
  the earned event and is saved then; the close moves it later". It checks
  the saved profile too, not only the one in memory.
- Fix: the earned event starts the gap (through the same profile update the
  advertisement between runs uses at its opening, D4), once per show, then
  applies the reward; the close stamps it again with the close time, as
  before. A failure to save the gap is reported and never stops the reward.
- Spec section 2 gained one sentence saying when the two minutes start. No
  other wording changed.

## R1. The first RESTORE STREAK tap after opening the app often found no advertisement

- Cause, from the code: nothing loaded the streak's advertisement before the
  tap. The tap then had to get Google's consent information, start the
  advertisement system and load one, all inside its 6-second wait
  (`REWARDED_TAP_WAIT_MS`); on the emulator that took about as long. The
  second tap found the system started and took about 2.5 s. Freeze, Defuse and
  paid Undo had the same gap; CONTINUE already had a preload, but only once the
  panel had risen.
- Tests, all failing first (`__tests__/integration/rewardPreloads.test.tsx`):
  - "Home loads it as soon as it offers the restore", "one closed early used
    the advertisement up: the next is loaded for the offer still there", "a
    tap that found none loads no further from the offer" (this last one failed
    first only because nothing was preloaded at all);
  - "loads all three once each free use is spent and uses are left", "loads
    the next paid Undo again after one was used";
  - "is asked for when the run ends, before the panel rises", "one closed
    early is followed by the next load; one that never came is not".
  - Also passing before and after: no preload for an offer that is not there,
    for a use that is still free, or once a run's uses are spent.
  - A guard in the adapter's tests: "a preload begun ahead of the tap covers a
    load longer than the tap's wait" (7-second load, tap at 3 seconds: shown,
    no form). It passed before too; it pins why preloading is the fix.
- Fix:
  - `useStreakRestore` preloads `rewarded_streak_restore` whenever an offer is
    there (Home and the Daily's results both use it).
  - The game preloads Freeze, Defuse and Undo once the next use costs an
    advertisement and the run still has uses of it, keyed on the uses spent,
    so the next paid use loads again. Never in a Daily (its kit is free).
  - CONTINUE's preload now starts when the run ends, not when the panel has
    risen (gains the 0.7 s ending beat). The `continue_offer` event is
    unchanged.
  - `useRewardedAction` preloads the same placement again after a `closed`
    result (the offer still stands and its advertisement was used up). Not
    after `unavailable` or `error`: the adapter's rule that a tap that gave up
    starts no further load is kept, and that tap's own load is left to finish
    for the next tap.
- Unchanged: every preload goes through `preloadRewarded`, which never shows
  the consent form and loads only when the consent answer already allows
  advertisements; the 55-minute age rule; the 6-second tap wait. No number
  changed.
- What preloading cannot cover, from the code: (1) a player who needs the
  consent form: the preload loads nothing, the tap raises the form, and the
  load after the answer gets its own fresh 6 seconds; (2) a tap so soon after
  the button appears on a cold start that starting the system and loading
  take longer than the time on screen plus 6 seconds. Neither is a case for a
  longer wait on its own; recorded, not changed.
- A run in progress may now ask Google for the consent information (never the
  form) when a paid power-up becomes due; CONTINUE's preload already did so at
  the end of a player's first run. No doc names a moment for that request.
- `docs/MONETIZATION.md`: the CONTINUE preload bullet now names all five.

## R3. The first due advertisement between runs missing on 1 of 3 cleared profiles

What happens on a first-ever launch, from the code:

1. At start nothing talks to Google: the start-up warm-up
   (`useWarmBetweenRunsAd`) waits until a run has finished, and the consent
   form is never asked before the first finished run is left.
2. Run 1 ends. CONTINUE's preload asks Google for the consent information (no
   form), then starts the advertisement system and loads a reward
   advertisement. This is the first advertisement request of the profile.
3. PLAY AGAIN on run 1 counts it (`finishedRuns` 1). The start-up warm-up and
   the leave itself then load the advertisement between runs, joining the
   same consent request. The leave waits at most `CONSENT_INFO_WAIT_MS` for
   it and raises the form if one is needed (the approved moment).
4. If the consent information fails or takes longer than
   `CONSENT_INFO_LIMIT_MS` (15 s), or the system does not start within
   `ADS_START_LIMIT_MS`, every one of those attempts ends with nothing, and
   the failure is forgotten so the next request asks again. But nothing asked
   again until run 2 ended: the next requests were CONTINUE's preload on run
   2's panel and the leave of run 2, exactly when the advertisement was due,
   and a leave never waits for a load. So none showed, and the one loaded
   then showed at the next exit.

This matches the device log in the retest: no advertisement request at all
when run 1 ended and was left (12:02), the first at 12:04:50, about when run 2
ended. Had the information merely been slow (between 2 and 15 s), the load
would have gone ahead when it arrived, and a request would show in the log
at 12:02. So one of the three steps in point 4 failed; the log the tester kept
(`.local/tmp/rt`) has no Google lines, so which one is not established. The
profile was cleared with the network off; the tester's script turned it back
on and waited for it a few minutes before run 1 ended, so the network is not
an obvious cause. Inferred, not proven.

- Fault that can be fixed without asking for consent earlier: no retry
  between the failed attempt and the leave at which the advertisement is due.
- Tests (`__tests__/integration/betweenRunsAdRetry.test.tsx`), failing first:
  "is loaded during the next run and shown when that run is left" (Google's
  adapter over a fake SDK whose consent information fails once: before, no
  load until the leave and none shown), and "at the start of a run, once a run
  has finished, and again after a minute of play". Passing before and after:
  "not before any run has finished: none can be due when this one is left".
- Fix: the game screen loads the advertisement between runs at the start of
  each normal run once a run has finished, and once more when the run has
  been played `BETWEEN_RUNS_AD_RETRY_AFTER_PLAY_MS` (one minute, from its start
  to its last move; a new setting). Run start alone can join an attempt that
  is about to run out of time, so the second point comes later. It uses the
  same form-free load as before: nothing is loaded until the consent answer
  allows it, and a load on its way or one already loaded is kept. Never a
  Daily, practice or the tutorial.
- Inherent in the approved timing, unchanged: a player who needs the consent
  form but whose consent information was too slow when run 1 was left gets
  the form only at the next leave, so nothing can load before then, and the
  first due advertisement is missed that time.
- `docs/MONETIZATION.md`: one line on when it is loaded ahead.

## R2. PLAY AGAIN and "see results" ignored taps during CONTINUE's wait

Done the full way: either exit now gives the pending request up and leaves at
once. Not unsafe, because a request that is only waiting has shown nothing and
granted nothing, and the adapter already keeps an advertisement that arrives
for a tap nobody wants any more for the next tap (device item D1).

- Cause: the run-end panel's buttons were all disabled while any reward
  request was out (`disabled={reward.pending}`), and the app-wide reward gate
  stays held until the adapter answers, up to the 6-second tap wait. Only
  setting "no longer wanted" would not do: the gate would still lock the next
  run's board and Pause for those seconds.
- Tests, failing first unless noted:
  - `useRewardedAction` "giving up a request that is still waiting": "releases
    the gate at once, is no longer wanted and answers unavailable", "does
    nothing once the advertisement is being shown", "given up while the run is
    still being saved, it never asks for the advertisement", "a request begun
    after it keeps the gate when the given-up one settles".
  - The adapter: "tells the caller just before it shows; never for a tap no
    longer wanted".
  - `RunEndPanel`: "an exit that did not act leaves both exits open to a later
    tap", "keeps the exits open while only CONTINUE is held".
  - `rewardsKeptAndLocked` "R2": "PLAY AGAIN gives the request up and starts
    the next run, which takes a move" (Pause opens at once; the late answer
    grants nothing), "see results gives the request up and opens the results
    at once", and "once the advertisement is being shown the exits wait; both
    work after it closes" (passed before too: it pins that the exits still
    wait once the advertisement is opening).
- Fix:
  - The adapter tells the caller `onShowing` just before it asks an
    advertisement to show, after the last "still wanted" check (Google's
    adapter and the stand-in). From then on a request cannot be given up: the
    advertisement may already be opening, and its reward must still count.
  - `useRewardedAction` gains `waitingFor` and `giveUp()`. Giving up marks the
    request no longer wanted, runs `afterShow` (the sound comes back before the
    advertisement between runs may pause it again), hands the gate back at
    once and answers `unavailable`. Each request hands the gate back at most
    once, so its late answer never ends a later request's hold. A request
    given up while the run is still being saved never asks for one.
  - The game screen lets the exits through while the request out is
    CONTINUE's and only waiting: each exit first gives it up, then leaves as
    before (PLAY AGAIN's leave path, the between-runs advertisement if due).
    An exit that could not leave (the advertisement had begun to show)
    reports so, and the panel keeps both exits open for a later tap.
  - The panel's CONTINUE stays disabled and busy while waiting; PLAY AGAIN and
    "see results" stay enabled (`exitsDisabled`).
  - A given-up continue does not put "No ad is ready." on the panel being
    left.
- Statistics: a given-up continue is reported as `continue_result` with the
  existing outcome `unavailable`; no new event or field.
- Not covered: the consent form raised by CONTINUE's own load covers the
  screen, so neither exit can be tapped while it is up; a form that never
  answers is still bounded by its 120-second limit.
- Spec section 2 (the continue) gained one sentence saying the exits work
  during the wait.

## Independent review of the retest leftovers

One fresh reviewer (Fable 5.2, read-only) over `a93918b..c538af1`. Nothing
Critical.

- Important 1, fixed: a CONTINUE request given up while the run was still
  being saved (the step before the advertisement) got its sound back at the
  give-up, but the save step then silenced it for the advertisement, and
  nothing restored it: the next run or the results had no sound until the app
  was left and reopened. Test (failed first): `useRewardedAction` "given up
  during the save, what the save step silenced is restored after it". Fix: a
  request given up during the save restores the sound once more when the save
  ends, and asks for nothing.
- Minor 2, not a fault as it stands: CONTINUE tapped again while PLAY AGAIN
  is still leaving would take the gate again. The panel's one-way latch
  (`chosenRef`) already ignores CONTINUE once an exit has been chosen, and
  "see results" leaves the screen. Pinned by a test that passed before too:
  `rewardsKeptAndLocked` "is ignored once PLAY AGAIN has given its request up".
- Minor 3, recorded, left: on a profile that needs the consent form, the form
  raised by CONTINUE's own tap can appear after "see results" has given the
  request up, over the results screen. Nothing is shown or granted wrongly,
  and the player has just left a finished run, the approved moment for the
  form. With PLAY AGAIN the leave joins the same form over the ended board.
- Minor 4, fixed: the R2 test name said the next run "takes a move"; it
  checks that Pause opens at once. Renamed.
- Minor 5, recorded: after a continue, the Freeze, Defuse, Undo and
  between-runs preloads fire once more (their keys go null at the run's end
  and come back); each joins the load already there or loaded. No loop.
