# Stage 4a-1: Continue and Advertisements Between Runs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A player may watch one advertisement, once per run, to continue an ended run with a blast; an advertisement appears between normal runs at the approved pace; hand-installed test builds show Google's sample advertisements through the real advertisement system.

**Architecture:** The blast is a pure domain function that replaces the dormant `applyRevive`. The pace is a pure domain function over three saved profile numbers. The ad seam (`AdService`) gains one reward placement, an interstitial pair and a consent call; `preview` builds get the Google service with the library's `TestIds`. Screens call one new hook when the player leaves a finished run.

**Tech Stack:** Expo 57, React Native 0.86.3, TypeScript strict, Jest 29, `react-native-google-mobile-ads` 16.3.4 (already installed; no new package).

**Spec:** `docs/superpowers/specs/2026-12-27-stage-4a-money-features-design.md` (approved by the owner on 2026-12-27). This plan covers its parts 1, 2, 4, 5 and two of the three statistics events. Remove Ads and the Play build type are stage 4a-2 and are not built here.

## Global Constraints

- `AGENTS.md` applies in full: no `any`; a test for every behaviour change, written first and seen failing; commits `type(scope): summary`; stage named files only, never `git add -A`; nothing under `docs/proposals/`; no budget or revenue figures in tracked files.
- Work on a new branch `feat/v2-stage-4a-money-features`, cut from the tip of `feat/v2-before-testing-package`. Push it to `origin` without force. No merge, no pull request.
- No new package. `package.json` and the lock file do not change. If a step seems to need a download, stop and report.
- No phone-level change: nothing under `android/`, no change to `app.config.ts` that alters the installed app (plugins, permissions, ids, icons, `runtimeVersion`), no version code change, no `expo prebuild`. The result must be able to reach build 35 (runtime `test-35`) as an update over the air. If any step turns out to need a phone-level change, stop and report before making it.
- Do not push a test update (`scripts/test-updates.cjs push`). The planner does that after review.
- Do not edit `docs/PRIVACY_POLICY.md`, `docs/privacy-policy.html`, `app/privacy.tsx`, `src/config/privacyPolicy.ts` or `docs/PLAYSTORE_LISTING.md`. Changed words are drafted in the ledger for the owner's approval (Task 8).
- The Daily Puzzle does not change: no continue, no advertisement between runs, no new saved field in a Daily run.
- Deals never change: `src/domain/handGeneration.ts` and the seeded sequence are untouched; the blast uses no randomness and does not advance `rngState`.
- Saved data stays compatible: every new saved field is optional with a default, and old saves load unchanged. Do not raise `ACTIVE_RUN_SCHEMA_VERSION`, `PROFILE_SCHEMA_VERSION` or `GAME_STATE_VERSION` unless a test proves an old save cannot load otherwise; if so, record a ruling.
- Real advertisement units stay limited to `production`. Google's sample unit ids must never be reachable in a `production` bundle (`metro.config.js` shim and `__tests__/tooling/adMobProductionConfig.test.ts` must still hold).
- Player-facing copy, exact: button `CONTINUE`; line under it `Watch an ad to blast open space`; when no advertisement can be shown, the existing `NO_AD_LINE` (`src/ui/dailyCopy.ts:86`).
- Fonts: Lilita One and Nunito at weight 400 only. No new art, sound or effect files.
- Statistics: exactly the events named in Task 7; no identifier, no amounts.
- Evidence goes under `qa-evidence/V2-STAGE-4A/` (git-ignored); logs under `.local/logs/`; scratch under `.local/tmp/`.
- Keep a build ledger at `docs/superpowers/plans/2026-12-27-stage-4a-1-build-ledger.md`: rulings, what was seen on the test phone, what was not checked. No personal details in it.

## Review Focus

1. A run whose first ending offered the continue and whose player then closes the game: the best score and totals must still be settled at the next start (stage 1 promise "best scores are never lost"). Test in Task 3.
2. A continued run must be counted once: one `run_end`, one `totalRuns` step, final score compared with the best from before the run. Test in Task 3.
3. A fuse piece cut by the blast must leave a save that `isValidGameState` accepts (`src/services/storage/schemas.ts:400,411`). Test in Task 1.
4. The CONTINUE button after the advertisement is closed early or unavailable: PLAY AGAIN and "see results" must still work on the same panel (`RunEndPanel` `chosenRef` lets only one button act once per mount). Test in Task 5.
5. An advertisement between runs that is due but not ready must never delay PLAY AGAIN, and must stay due. Tests in Tasks 2 and 6.

---

### Task 0: Branch, baseline, and the consent probe

**Files:** none tracked, apart from the new ledger file.

- [ ] **Step 1:** `git switch -c feat/v2-stage-4a-money-features` from `feat/v2-before-testing-package`. Run `npx jest --silent`, `npx tsc --noEmit`, `npx eslint src app __tests__ scripts`; record the numbers in the ledger. Expected: all pass (the planner's last run: 2,091 tests passed, 1 skipped).
- [ ] **Step 2 (probe, throwaway code):** On the emulator `BD2_FIX_001`, with a locally built `preview` bundle, call the real `GoogleMobileAdsService` with `TestIds.REWARDED` and `TestIds.INTERSTITIAL` and observe: (a) does `AdsConsent.gatherConsent()` resolve under the sample app id, and with what `canRequestAds`; (b) does a sample rewarded advertisement load and show; (c) does a sample interstitial load and show. Save captures to `qa-evidence/V2-STAGE-4A/probe/`. Discard the probe code.
- [ ] **Step 3:** Record the outcome in the ledger. If (a) fails or returns `canRequestAds: false` under the sample app id, apply this ruling in Task 4 and record it: _in `preview` builds only, a consent request that errors does not block the sample units; `production` behaviour is unchanged._ If (b) or (c) cannot be made to work without a phone-level change, stop and report.

---

### Task 1: The blast (domain)

**Files:**

- Create: `src/domain/continueBlast.ts`
- Modify: `src/domain/game.ts` (`applyRevive`, lines ~447-505), `src/domain/events.ts` (`reviveApplied`), `src/domain/selectors.ts` (`canRevive`, ~274), `src/config/balance.ts` (revive constants), `src/domain/gameTypes.ts` (remove the two `@deprecated` tags on `reviveUsed` and the comment calling revive legacy; the `awaitingRevive`/`finished` statuses stay parse-only)
- Test: `__tests__/domain/continueBlast.test.ts` (new), `__tests__/domain/game.test.ts`, `__tests__/integration/reviveLifecycle.test.tsx`, `__tests__/domain/storageSchemas.test.ts`

**Interfaces:**

- Produces:
  ```ts
  // src/domain/continueBlast.ts
  export type BlastLines = { rows: number[]; columns: number[] };
  /** Rows and columns ranked fullest first on `grid` (every non-empty cell counts, rubble included); ties: lower index first. */
  export function rankLinesByFullness(grid: readonly (readonly GridCell[])[]): {
    rows: number[];
    columns: number[];
  };
  /** The first two ranked rows and columns, then one more row and one more column at a time until `isGameOver` is false for the cleared board and `hand`. */
  export function chooseBlastLines(
    grid: readonly (readonly GridCell[])[],
    hand: readonly HandPiece[],
  ): BlastLines;
  ```
  ```ts
  // src/domain/game.ts — same name and signature as today, new behaviour
  export function applyRevive(state: GameState, now: number): TurnResult;
  // events.ts
  { type: "reviveApplied"; rows: number[]; columns: number[] }
  ```
- Consumes: `clearLines` (`lineClearing.ts:28`), `isGameOver` (`gameOver.ts:20`), the private `releasePieceCells` (`game.ts:122`).

Behaviour of the new `applyRevive` (replaces rubble removal, timer bonus and the new hand):

- Guard unchanged: refuse unless `status === "gameOver"`, `!reviveUsed`, `!daily`.
- Ranking is computed once, on the board as it stands; lines come from `chooseBlastLines`.
- Cells in the chosen lines become empty. For each fuse piece touched: if its `core` cell is cleared, delete its timer and release its remaining cells to `normal` (as `game.ts:216-231` does); otherwise its remaining `timed` cells and its timer stay.
- Unchanged: `score`, `combo`, `bestCombo`, `placementsSinceClear`, `linesCleared`, `piecesDefused`, `rubbleCleared`, `explosions`, `turn`, `piecesPlaced`, `hand`, `rngState`, `handRefills`, `freezeTurnsRemaining`, remaining timers' `remainingTurns`.
- Set: `reviveUsed: true`, `undo: null`, `status: "playing"`, `lastUpdatedAt: now`.
- Events: exactly one, `reviveApplied` with the chosen rows and columns. No `linesCleared`, `rubbleCleared` or `pieceDefused` event.
- `balance.ts`: delete `REVIVE_TIMER_BONUS` and `REVIVE_HAND_CATEGORIES` if nothing else uses them; keep `REVIVE_TIMER_CAP` (the save guard uses it).

- [ ] **Step 1: Failing tests** in `continueBlast.test.ts`:
  - `ranks rows and columns fullest first, counting rubble, ties to the lower index` (a hand-built 8×8 grid with two equal rows).
  - `clears the two fullest rows and columns when a hand piece then fits`.
  - `clears a third row and column when no hand piece fits after two` (build a board and a hand of one 3×3 piece where two lines leave no 3×3 hole).
  - `always ends with a placeable piece on a full board` (loop over every shape in `shapes.ts`, full board of `normal` cells: `isGameOver` is false after `applyRevive`).
- [ ] **Step 2: Failing tests** in `game.test.ts` (replace the old revive expectations):
  - `continue keeps score, combo, turn, hand and rngState and awards nothing`.
  - `continue sets reviveUsed, clears undo and returns to playing`.
  - `a second continue in the same run is refused`; `a Daily run refuses the continue`.
  - `a fuse whose numbered cell is blasted is removed without points and its other cells become plain blocks`.
  - `a fuse whose numbered cell survives keeps its timer and count`.
  - `emits only reviveApplied with the rows and columns`.
- [ ] **Step 3: Failing test** in `storageSchemas.test.ts`: `a run saved right after a continue that cut a fuse piece is a valid active run` (pass the state through `isValidGameState`).
- [ ] **Step 4:** Run them. Expected: FAIL (missing module / old behaviour).
- [ ] **Step 5:** Implement. Update `canRevive` only if its condition differs from the guard above.
- [ ] **Step 6:** Run `npx jest --silent __tests__/domain`. Expected: PASS. Fix `reviveLifecycle.test.tsx` expectations that describe the old revive; the "no revive button" assertions are changed in Task 5, not here.
- [ ] **Step 7: Commit** `feat(rules): the continue is a blast of the fullest rows and columns`.

---

### Task 2: The pace (domain and saved profile)

**Files:**

- Create: `src/config/ads.ts`, `src/domain/adPace.ts`
- Modify: `src/services/storage/progressStorage.ts` and `schemas.ts` (profile fields; `numericKeys` at `schemas.ts:570`), `src/services/profile/settlement.ts` (`settleRun`)
- Test: `__tests__/domain/adPace.test.ts` (new), `__tests__/domain/settlement.test.ts`, `__tests__/domain/profileMigration.test.ts`

**Interfaces:**

- Produces:
  ```ts
  // src/config/ads.ts
  export const FIRST_BETWEEN_RUNS_AD_AT_RUN = 2;
  export const BETWEEN_RUNS_AD_EVERY_RUNS = 2;
  export const FULL_SCREEN_AD_MIN_GAP_MS = 120_000;

  // src/domain/adPace.ts
  export type AdPace = { finishedRuns: number; nextAdAtRun: number; lastFullScreenAdAt: number };
  export const INITIAL_AD_PACE: AdPace; // { finishedRuns: 0, nextAdAtRun: FIRST_BETWEEN_RUNS_AD_AT_RUN, lastFullScreenAdAt: 0 }
  export function afterFinishedRun(pace: AdPace): AdPace; // finishedRuns + 1
  export function isBetweenRunsAdDue(pace: AdPace, now: number): boolean; // finishedRuns >= nextAdAtRun and the gap has passed
  export function afterBetweenRunsAd(pace: AdPace, now: number): AdPace; // nextAdAtRun = finishedRuns + BETWEEN_RUNS_AD_EVERY_RUNS; lastFullScreenAdAt = now
  export function afterRewardedAd(pace: AdPace, now: number): AdPace; // lastFullScreenAdAt = now
  ```
  The gap has passed when `now - lastFullScreenAdAt >= FULL_SCREEN_AD_MIN_GAP_MS` **or** `now < lastFullScreenAdAt` (clock moved back).
- Profile: three optional numeric fields `finishedRuns`, `nextAdAtRun`, `lastFullScreenAdAt`, defaulting to `INITIAL_AD_PACE` when absent or invalid.
- `settleRun` adds one finished run (`afterFinishedRun`) only when `state.status === "gameOver"` and the run was not already settled (same guard as `totalRuns`, `settlement.ts:54`). A run replaced from the pause menu or from Home is not a finished run.

- [ ] **Step 1: Failing tests** in `adPace.test.ts`: `no ad is due after the first finished run`; `an ad is due after the second finished run`; `after an ad at run 2 the next is due at run 4, not 3`; `a due ad that was not shown stays due at the next finished run, and the one after it comes two runs later` (not shown at 2, shown at 3 → next at 5); `nothing is due within two minutes of a rewarded ad`; `a clock moved backwards counts as the gap having passed`.
- [ ] **Step 2: Failing tests**: `settlement.test.ts` — `a run that ended by game over adds one finished run`, `an abandoned run adds none`, `settling the same run twice adds one`; `profileMigration.test.ts` — `a profile saved before this stage loads with the initial pace`.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `npx jest --silent __tests__/domain`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(ads): pace for advertisements between runs, kept in the profile`.

---

### Task 3: One settlement per run

**Files:**

- Modify: `src/state/GameSessionProvider.tsx` (`settleCurrentRun` and the `runEnded` effect, ~127-165), `app/game.tsx` (`endKey`, ~788-791), `src/hooks/useGamePersistence.ts` only if a test demands it (~141-157, 310-322)
- Test: `__tests__/integration/settlementLifecycle.test.tsx`, `__tests__/integration/bestScoreKept.test.tsx`, `__tests__/integration/runEnding.test.tsx`

**Required behaviour** (how is the builder's call; record the approach as a ruling):

- While a normal run sits at game over **and the continue is still possible** (`canRevive`), it is not yet counted. It is counted when the player leaves it (PLAY AGAIN, "see results"), or at the next start if the game was closed on the panel.
- A run at game over with no continue left is counted at once, as today.
- A continued run is counted exactly once, at its second ending or when left: one `run_end` event with the final totals, one `totalRuns` step, records compared with the best from before the run.
- The run-end panel after a continue behaves like a first ending: the ending beat (`RUN_END_BEAT_MS`) plays again. `endKey` must differ before and after a continue.
- Recommended approach: skip settlement in the `runEnded` effect while `canRevive(state)` is true; the existing settle calls in `startNewRun` (~193), the results screen mount effect (`app/results.tsx:30`) and the next-launch path then do the counting. Verify each of those three paths with a test before relying on it.

- [ ] **Step 1: Failing tests:**
  - `settlementLifecycle`: `a run that could still continue is not counted while its panel is open`; `PLAY AGAIN counts it once`; `see results counts it once`; `a continued run sends one run_end with its final score`; `a continued run that beats the best shows new best against the best from before the run`.
  - `bestScoreKept`: `a best score reached before the continue offer survives closing the game on the panel` (save, remount from storage, expect the profile best and `totalRuns` updated once).
  - `runEnding`: `the ending beat plays again after a continue`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx jest --silent __tests__/integration`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(run): a run is counted once, when it finally ends`.

---

### Task 4: The ad seam and sample advertisements in test builds

**Files:**

- Modify: `src/services/ads/types.ts`, `placements.ts`, `MockAdService.ts`, `GoogleMobileAdsService.ts`, `defaultAdService.ts`, `app.config.ts` (the `extra` block and the production unit ids only), `docs/MONETIZATION.md` (env var names)
- Test: `__tests__/domain/mockAdService.test.ts`, `__tests__/services/googleMobileAdsService.test.ts`, `__tests__/services/defaultAdService.test.ts`, `__tests__/tooling/adMobProductionConfig.test.ts`

**Interfaces:**

- Produces:
  ```ts
  // types.ts
  export type RewardedPlacement =
    | "rewarded_freeze"
    | "rewarded_defuse"
    | "rewarded_undo"
    | "rewarded_streak_restore"
    | "rewarded_continue";
  export type InterstitialResult = "shown" | "unavailable" | "error";
  export interface AdService {
    preloadRewarded(placement: RewardedPlacement): Promise<void>;
    showRewarded(placement: RewardedPlacement): Promise<RewardedResult>;
    showPrivacyOptions(): Promise<PrivacyOptionsResult>;
    /** Asks Google's consent form if one is needed and resolves when it is answered. Never rejects. Asked at most once per app session. */
    requestConsent(): Promise<void>;
    /** Loads the between-runs advertisement. Does nothing until `requestConsent` has resolved in this session. */
    preloadInterstitial(): Promise<void>;
    /** Shows it only if already loaded; never waits for a load. */
    showInterstitial(): Promise<InterstitialResult>;
  }
  // placements.ts
  REWARD_PLACEMENTS.continue = "rewarded_continue";
  // GoogleMobileAdsService.ts
  export type AdUnitIds = Readonly<{
    rewarded: Record<RewardedPlacement, string | null>;
    interstitial: string | null;
  }>;
  export function createGoogleMobileAdsService(
    unitIds: AdUnitIds,
    sdk?: GoogleMobileAdsSdk,
    options?: { consentErrorsBlockAds: boolean },
  ): AdService;
  // GoogleMobileAdsSdk gains: createInterstitial(adUnitId: string): NativeInterstitialAd
  ```
- `createDefaultAdService()`:
  - `appEnv === "production"`: Google service with the configured real ids (missing id → that placement is `unavailable`, as today), `consentErrorsBlockAds: true`.
  - `appEnv === "preview"` on Android or iOS: Google service with `TestIds.REWARDED` for every reward placement and `TestIds.INTERSTITIAL`; `consentErrorsBlockAds` per the Task 0 ruling.
  - anything else: `createMockAdService()`. The mock's interstitial returns `"shown"` at once and records it in `shownInterstitials: number`.
- `app.config.ts`: `production` reads two more optional ids with `optionalProductionUnitId`: `ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID` and `ADMOB_ANDROID_INTERSTITIAL_UNIT_ID` (and the iOS twins), exposed in `extra` beside the existing two. Missing ids must not fail the build.
- The interstitial is requested with `requestNonPersonalizedAdsOnly: true`, like the rewarded advertisements.
- After an interstitial is shown or fails, the next one is loaded in the background.

- [ ] **Step 1: Failing tests:** `mockAdService` (the exact catalog now includes `continue`; `showInterstitial` returns `shown`); `googleMobileAdsService` — `preloadInterstitial does nothing before requestConsent has resolved`, `showInterstitial returns unavailable when nothing is loaded and does not start waiting`, `requestConsent never rejects when the SDK throws`, `requestConsent asks the SDK once per session`, `a rewarded_continue placement without a unit id is unavailable`, and, if the Task 0 ruling applies, `with consentErrorsBlockAds false a consent error still allows a load`; `defaultAdService` — `preview uses the Google service with the library's test ids`, `development uses the mock`, `production never receives a Google test id`; `adMobProductionConfig` — the two new env names are optional and reject Google's sample publisher id.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx jest --silent __tests__/services __tests__/domain/mockAdService.test.ts __tests__/tooling`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ads): continue placement, between-runs advertisement and sample units in test builds`.

---

### Task 5: CONTINUE on the run-end panel

**Files:**

- Modify: `src/components/modals/RunEndPanel.tsx`, `app/game.tsx` (near `handlePlayAgain` ~805 and the panel render ~1086), `src/ui/dailyCopy.ts` only to re-export or move `NO_AD_LINE` to a shared copy file if needed
- Test: `__tests__/components/RunEndPanel.test.tsx`, `__tests__/integration/reviveLifecycle.test.tsx`, `__tests__/integration/rewardFlows.test.tsx`, `__tests__/components/GameOverOverlay.test.tsx`, the game screen test that asserts "no revive button"

**Interfaces:**

- Consumes: `controller.revive` (`useGameController.ts:260`), `canRevive`, `useRewardedAction().run` (`src/hooks/useRewardedAction.ts:13`), `REWARD_PLACEMENTS.continue`.
- Produces:
  ```ts
  type RunEndPanelProps = {
    /* existing props */
    /** Absent when the run has no continue left. */
    continueOffer?: { noAd: boolean; onContinue: () => void };
  };
  ```
- The CONTINUE button sits above PLAY AGAIN with the line `Watch an ad to blast open space`; when `noAd` is true the button is replaced by `NO_AD_LINE`. `testID`s: `run-end-continue`, `run-end-no-ad`.
- `handleContinue` in `app/game.tsx` follows `handleUndo` (`:636-651`): `reward.run(REWARD_PLACEMENTS.continue, () => { controller.revive(); })`. Result `earned`: the panel closes and play resumes with the existing big clear effect and its sound, driven by the `reviveApplied` event's rows and columns. Result `closed`: same panel, CONTINUE still offered. Result `unavailable` or `error`: `noAd` becomes true for this panel.
- While the advertisement is pending the panel's buttons are disabled (`disabled={reward.pending}` already exists). After `closed`, `unavailable` or `error`, PLAY AGAIN and "see results" must act normally.
- The Daily's `GameOverOverlay` gets no continue.

- [ ] **Step 1: Failing tests:** `RunEndPanel` — `shows CONTINUE above PLAY AGAIN when a continue is offered`, `shows no CONTINUE without an offer`, `shows the no-ad line in place of the button`, `PLAY AGAIN still works after CONTINUE was tapped and came back`; `reviveLifecycle`/`rewardFlows` — `an earned continue resumes the same run with the same score and hand`, `a closed advertisement leaves the panel and the offer`, `an unavailable advertisement shows the no-ad line`, `the second ending of a continued run offers no CONTINUE`, `a Daily ending never offers CONTINUE`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Update the old "no revive button" assertions to the new truth: none in a Daily, none after the continue is used.
- [ ] **Step 4:** Run `npx jest --silent __tests__/components __tests__/integration`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(run-end): CONTINUE with an advertisement, once per run`.

---

### Task 6: Leaving a finished run

**Files:**

- Create: `src/hooks/useLeaveFinishedRun.ts`
- Modify: `app/game.tsx` (`handlePlayAgain`), `app/results.tsx` (`handlePlayAgain` ~39, `handleHome` ~49), `src/hooks/useRewardedAction.ts` (record the time of a shown reward advertisement), the app's start-up component that already mounts the ad provider (`src/services/ads/AdServiceProvider.tsx` or its nearest owner)
- Test: `__tests__/components/useLeaveFinishedRun.test.tsx` (new), `__tests__/integration/gameResultsNavigation.test.tsx`, `__tests__/integration/resultsScreen.test.tsx`, `__tests__/components/useRewardedAction.test.tsx`

**Interfaces:**

- Produces:
  ```ts
  /** Runs `next` after whatever is owed when the player leaves a finished normal run. `next` runs exactly once, also when anything fails. */
  export function useLeaveFinishedRun(): (next: () => void) => void;
  ```
- Order inside it, for a normal run that ended by game over. The run must be settled before the pace is read, so that `finishedRuns` already includes it: each call site makes sure `settleCurrentRun` has run and its profile update has landed first (with Task 3, PLAY AGAIN on the panel is such a moment).
  1. `await ads.requestConsent()`; then start `ads.preloadInterstitial()` without awaiting it.
  2. If `isBetweenRunsAdDue(pace, Date.now())`: `const result = await ads.showInterstitial()`. On `shown`: save `afterBetweenRunsAd(pace, Date.now())` and `track({ name: "between_runs_ad" })`. On anything else: save nothing.
  3. `next()`.
- Sound and music are paused and restored around a shown interstitial the same way `useRewardedAction` does it (`beforeShow` / `afterShow`).
- Call sites: PLAY AGAIN on the run-end panel, PLAY AGAIN and HOME on the results screen. Not: opening the results screen, restart or Home from the pause menu, New Game from Home, anything in a Daily.
- A shown reward advertisement (result `earned` or `closed`) saves `afterRewardedAd(pace, Date.now())`.
- At app start, if the saved `finishedRuns >= 1`: `requestConsent()` then `preloadInterstitial()`, so the first due advertisement can be ready. Never before the first finished run.
- A second tap while the first is being handled does nothing (the existing latches `playAgainForRef` and `routeTransitionRef` stay in force).

- [ ] **Step 1: Failing tests:** `useLeaveFinishedRun` — `calls next at once when nothing is due`, `asks consent before the first preload`, `shows the advertisement when due, records the pace and then calls next`, `calls next at once when the advertisement is not ready and leaves it due`, `calls next when the ad service throws`, `calls next exactly once`; navigation — `PLAY AGAIN after the second finished run shows the between-runs advertisement before the new run`, `opening results shows none`, `HOME from results shows it when due`, `restart from pause shows none`, `a Daily ending shows none`; `useRewardedAction` — `a shown reward advertisement starts the two-minute gap`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx jest --silent __tests__/components __tests__/integration`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ads): advertisement between runs when the player leaves a finished run`.

---

### Task 7: Statistics

**Files:**

- Modify: `src/services/analytics/types.ts`, `src/domain/statistics/sentEvents.ts` (`SentName`, `SENT_FIELDS`), `app/game.tsx`, `docs/ANALYTICS.md`
- Test: `__tests__/domain/statistics/sentEvents.test.ts`, `__tests__/integration/analyticsRun.test.tsx`

Events, following the `undo_offer` / `undo_result` pattern (owner approved 2026-12-27):

- `continue_offer` — no properties — once each time a run-end panel appears with CONTINUE offered.
- `continue_result` — `{ result: RewardResultOutcome }` — when a tapped CONTINUE resolves.
- `between_runs_ad` — no properties — when one is shown (Task 6).

All three are sent. `remove_ads_bought` is not added here (stage 4a-2).

- [ ] **Step 1: Failing tests:** `sentEvents` — the exact sent table includes the three names with exactly these fields; `analyticsRun` — `a panel that offers CONTINUE records one continue_offer`, `an earned continue records continue_result earned`, `a panel without the offer records none`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; add three rows to the events table in `docs/ANALYTICS.md` and to its sent list; replace the sentence at `docs/ANALYTICS.md:153-155` so it no longer lists the continue and advertisements between runs as excluded.
- [ ] **Step 4:** Run `npx jest --silent __tests__/domain/statistics __tests__/integration/analyticsRun.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(statistics): continue and between-runs advertisement events`.

---

### Task 8: Documents, and words for the owner

**Files:**

- Modify: `docs/GAME_RULES.md` ("Game over" at 126; "Deprecated recovery compatibility" at 160 becomes a "Continue" section with the exact blast rule), `docs/MONETIZATION.md` (placements, the between-runs rule and pace, env names, what test builds show), `docs/PRD.md` (stage table 24-25: stage 4 becomes "Money features, then the closed test on Google Play", stage 5 "Small public launch"; exclusions 58-62 drop the rewarded continue and interstitial advertising; note the owner's decision of 2026-12-27), `AGENTS.md` (37-40 and 58-63, same two changes and nothing else), the ledger
- Test: `__tests__/tooling/v1ScopeGovernance.test.ts` and any tooling test that pins these lines

- [ ] **Step 1:** Run `npx jest --silent __tests__/tooling`; note which tests pin the old scope lines.
- [ ] **Step 2:** Change those tests first to the new truth (the continue and advertisements between runs are in scope; Bolts, Themes, Double Bolts, accounts, cloud save, leaderboards and the rest stay excluded; Remove Ads is in scope but not yet built). Expected: FAIL.
- [ ] **Step 3:** Edit the documents. Expected: PASS. Run `npx prettier --check` on the changed files.
- [ ] **Step 4:** In the ledger, under "Words for the owner", draft (do not apply): the changed privacy-policy sentences (advertisements between runs and the continue named; the three new statistics events if the policy's own list of what is sent needs them), and two store-text sentences (the continue; advertisements between runs appear only after a run has ended). Say which existing sentences they replace.
- [ ] **Step 5: Commit** `docs: the continue and advertisements between runs are in scope`.

---

### Stage check

- [ ] `npx jest --silent`, `npx tsc --noEmit`, `npx eslint src app __tests__ scripts`, `npx prettier --check .` on tracked files: all clean. Record the numbers.
- [ ] `git diff feat/v2-before-testing-package --stat -- package.json package-lock.json android app.config.ts src/domain/handGeneration.ts src/config/daily.ts docs/PRIVACY_POLICY.md docs/PLAYSTORE_LISTING.md`: only `app.config.ts` may appear, and only for the two new optional ids in `extra`.
- [ ] `node scripts/test-updates.cjs` phone-level comparison (the same check `push` runs, without pushing — use its dry or check mode if it has one; otherwise explain in the ledger how it was verified) says the result fits build 35.
- [ ] On the emulator, with a `preview` build of this branch installed over nothing (fresh data), capture to `qa-evidence/V2-STAGE-4A/`: the run-end panel with CONTINUE; a sample reward advertisement; the board right after the blast; the second ending without CONTINUE; no advertisement after the first finished run; a sample advertisement between runs after the second; none after the third; none around a Daily Puzzle; an extra Freeze through a sample advertisement. Note anything that could not be seen.
- [ ] Final whole-branch review by a fresh reviewer on the most capable model, with the Review Focus list; fix Critical and Important findings test-first; list deferred minors.
- [ ] Ledger complete; push the branch; report: commits, test numbers, the Task 0 outcome, rulings, what was seen and not seen, the drafted words, and whether everything fits an update over the air to build 35.
