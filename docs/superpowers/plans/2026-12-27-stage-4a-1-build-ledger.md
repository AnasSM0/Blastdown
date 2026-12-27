# Stage 4a-1 build ledger

Plan: `docs/superpowers/plans/2026-12-27-stage-4a-1-continue-and-between-run-ads.md`.
Spec: `docs/superpowers/specs/2026-12-27-stage-4a-money-features-design.md`.
Branch: `feat/v2-stage-4a-money-features`, cut from `feat/v2-before-testing-package` at 0f6f4f7.

## Task 0

- Baseline at 0f6f4f7: `npx jest --silent` 2,091 passed, 1 skipped (2,092); `npx tsc --noEmit` exit 0; `npx eslint src app __tests__ scripts` exit 0.
- Probe: throwaway code (a start-up call in `app/_layout.tsx` and `src/probe/adProbe.ts`) was built into a local `preview` APK with `.local/tools/build-test-apk.ps1` (gradle BUILD SUCCESSFUL, 20 min; `scripts/test-update-build.json` unchanged by the build) and installed over the build on emulator BD2_FIX_001. It called the library directly with `TestIds.INTERSTITIAL` and `TestIds.REWARDED`, `requestNonPersonalizedAdsOnly: true`. The probe code was then removed (`git checkout app/_layout.tsx`, `src/probe/` deleted); it was never committed. Evidence and logcat in `qa-evidence/V2-STAGE-4A/probe/`.
- Probe (a): `AdsConsent.gatherConsent()` resolves under Google's sample app id. With the emulator's own location (outside the EEA): `canRequestAds: true`, status `NOT_REQUIRED`, no form (the first call took about 84 s on the freshly booted emulator, from 16:25:30 to 16:26:54, the second 4 s). With `debugGeography: EEA`: status `REQUIRED`, the form "Publisher Test Ads asks for your consent" appeared (`a-eea-consent-form-sample-app.png`); after "Do not consent" the status was `OBTAINED` and `canRequestAds: true`. One earlier EEA attempt, made while a sample advertisement was still on screen and the emulator was heavily loaded, ended with "Web view timed out."
- Probe (b): a sample rewarded advertisement loaded, showed ("Test Ad", two sample videos), sent `rewarded_earned_reward` and `closed` after "Reward granted" was tapped (`b-sample-rewarded-*.png`).
- Probe (c): a sample interstitial loaded, showed ("This is an interstitial test ad.") and sent `closed` when its close button was tapped (`c-sample-interstitial-showing.png`).
- Probe outcome: sample advertisements and the consent form work in a `preview` build with no phone-level change.
- Task 0: Ruling: the plan's fallback ruling (in `preview` only, a consent error does not block the sample units) does not apply, because the consent request resolved under the sample app id; `preview` uses the same consent rule as `production`, and the optional `consentErrorsBlockAds` parameter is not added — cost if wrong: a test build whose consent request fails (for example a web view time-out on a slow phone) shows no advertisement for that session, exactly as a public build would; the reward placements then report "no ad".

## Task 1 (5b0772c)

- Tests seen failing first: `continueBlast.test.ts` (module missing), five of the eight new `game.test.ts` tests (old revive). Then `npx jest --silent __tests__/domain` 535 passed, 1 skipped; with `blastdownEngine` and `ui/candyScene`: 567 passed, 1 skipped.
- Task 1: Ruling: the old revive expectations lived in `__tests__/domain/powerUps.test.ts`, not `game.test.ts`; the new tests are in `game.test.ts` as the plan names them, the three old-behaviour tests in `powerUps.test.ts` were deleted and its refusal tests kept, and `blastdownEngine.test.ts`'s revive test was rewritten to the blast — cost if wrong: none to behaviour; tests sit in two files.
- Task 1: Ruling: no 3×3 piece exists in `shapes.ts`, so the "third row and column" test uses a `square2x2` on a board where two rows and two columns leave no 2×2 hole; the shared boards are in `__tests__/fixtures/continueBoards.ts` — cost if wrong: none.
- Task 1: Ruling: `REVIVE_TIMER_BONUS` is kept, because `scripts/balance-simulation/variants/engine.ts` reads it for its model of the old revive; `REVIVE_HAND_CATEGORIES` is deleted; `REVIVE_TIMER_CAP` stays for the save guard — cost if wrong: one unused-by-the-game constant.
- Task 1: Finding: `a run saved right after a continue that cut a fuse piece is a valid active run` passed before the change too (the old revive also left a valid save). It is kept as the guard the Review Focus asks for; it now runs against a blast that cuts a fuse (verified by the fixture: `fB` loses one cell, `fA` loses its numbered cell).
- Task 1: Note: `gameTypes.ts` had one `@deprecated` tag on `reviveUsed`, not two; it and the "revive clears undo" comment were updated. `reviveLifecycle.test.tsx` needed no change in this task (it passes; its "no revive button" assertions change in Task 5).

## Task 2

- Tests seen failing first: `adPace.test.ts` (module missing), three new `settlement.test.ts` tests, three new `profileMigration.test.ts` tests. Then `npx jest --silent __tests__/domain`: 550 passed, 1 skipped.
- Task 2: Ruling: the three pace fields are required on `PersistedProfile` (set by `defaultProfile`) and optional in saved data: `parseProfile` reads each one on its own and keeps it only if it is a non-negative safe integer, otherwise that field alone takes its default; they are not added to `numericKeys`, which accepts negative and fractional numbers. `PROFILE_SCHEMA_VERSION` stays 3. `progressStorage.ts` needed no change — cost if wrong: none found; a profile saved by this build and read by build 35's original code keeps the extra fields only until build 35 writes the profile again (it rebuilds from known keys), which would reset the pace to "no ad after the next run".
- Task 2: Note: a first implementation spread the whole profile through `afterFinishedRun` and overwrote the new best score with the old one; the existing `settleRun` tests caught it before commit.
