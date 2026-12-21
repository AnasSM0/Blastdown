# V2 Stage 1: Lively Start Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the approved Lively start rules into the real app, stop best scores being lost, and fix the proven causes of silent sound.

**Architecture:** Rules stay pure in `src/domain/`, values in `src/config/balance.ts`. The engine must match the approved playtest engine exactly, proven through the `lively` simulator variant. Old saves are migrated, never discarded.

**Tech Stack:** Expo 57, React Native 0.86, TypeScript strict, AsyncStorage, Jest.

**Spec:** the owner-approved product vision of 2026-12-17, stage 1, summarised in `docs/PRD.md` under "V2 Scope". Execution: inline in one session, as the owner asked for the plan and the build together.

## Global Constraints

- No new or upgraded dependency. No ad, consent, analytics provider or release setting change.
- Board 8x8, three-piece hand, twelve shapes, countdown tiers 7/6/5/4 and all score values stay.
- Fuse pieces per hand: 1 from turn 1; 1 plus a 35% chance of a second from turn 31; 2 from turn 81. Only shapes with 3 or more cells can carry a fuse.
- A fuse is defused when its numbered cell is cleared. Leftover cells become ordinary blocks.
- Combo ends on the third placement in a row without a clear, or on an explosion.
- A hand has no repeated shape while 10 redraws can avoid it, and is redrawn up to 20 times until a piece fits. The first two hands use small and medium shapes only.
- Deals are never made harder because of the board, score, ads or purchases.

## Review Focus

1. A saved run from the old rules is opened by the new build: it resumes, with every piece still fused.
2. The old best score must survive the change, and an old-rules run must not set the new best.
3. The app is killed on the game-over overlay: the score is settled once at next launch, never twice.
4. A fuse piece is partly cleared without its numbered cell: the number stays and keeps counting.
5. Placing the last piece of a hand clears the numbered cell of the piece just placed: it defuses at once.

---

### Task 1: Scope and rule documents

**Files:** Modify `AGENTS.md`, `docs/PRD.md`, `docs/GAME_RULES.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`; Test `__tests__/tooling/v1ScopeGovernance.test.ts`.

- [ ] Add a test that `AGENTS.md` and `docs/PRD.md` contain "V2 Scope" and that `docs/DECISIONS.md` records the approval. Run it; it fails.
- [ ] Write the documents. Run it; it passes. No budget or revenue figure goes in a tracked file, because the repository is public.

### Task 2: Rules engine

**Files:** Modify `src/config/balance.ts`, `src/domain/{gameTypes,handGeneration,scoring,game,selectors}.ts`; Create `__tests__/domain/livelyStart.test.ts`; Modify `scripts/balance-simulation/variants/variants.ts`, `__tests__/tooling/variantSimulation.test.ts` and existing rule fixtures.

**Interfaces, produced:**

- `HandPiece.live: boolean`; `ActiveTimedPiece.core: CellPosition`; `GameState.placementsSinceClear: number`; `GameState.startedOnClassicRules?: true`; `GAME_STATE_VERSION = 2`.
- `generateHand(rngState, { handSize?, refillIndex?, categories?, grid?, turn? })`.
- `calculateTurnScore({ cellsPlaced, linesCleared, previousCombo, previousPlacementsSinceClear }) -> { scoreDelta, nextCombo, nextPlacementsSinceClear }`.
- `getNextFuseCountdown(state): number`, `getComboMovesLeft(state): number`.

- [ ] Tests first: one fuse piece in the opening hand; no fuse on 1- or 2-cell shapes; a piece without a fuse becomes `normal` cells and starts no timer; clearing the numbered cell defuses and leaves `normal` cells; clearing another cell does not; combo survives two misses and ends on the third; explosion resets it; no repeated shapes; a refill always fits when a fitting piece was found.
- [ ] Parity test: production engine equals the `lively` simulator variant for every V1 strategy and seed.
- [ ] Implement, update old fixtures (`live: true`, `core`), run domain tests, commit.

### Task 3: Saves

**Files:** Modify `src/services/storage/schemas.ts`, `src/services/profile/settlement.ts`; Test `__tests__/domain/{storageSchemas,profileMigration,settlement}.test.ts`.

**Interfaces, produced:** `PersistedProfile.classicBestScore: number`, `PersistedProfile.lastSettledRunId: string | null`, `PROFILE_SCHEMA_VERSION = 3`, `ACTIVE_RUN_SCHEMA_VERSION = 3`.

- [ ] Tests first: old profile best moves to `classicBestScore` and `bestScore` becomes 0; a version 3 profile is unchanged; an old run gains `live: true`, `core` at its top-left surviving cell and `startedOnClassicRules`; such a run settles into `classicBestScore`; settling the same run twice changes nothing.
- [ ] Implement, run, commit.

### Task 4: Best score never lost

**Files:** Modify `src/hooks/useGamePersistence.ts`, `src/state/GameSessionProvider.tsx`; Test `__tests__/integration/{persistenceLifecycle,settlementLifecycle}.test.tsx`.

- [ ] Tests first: reaching game over settles without opening Results; a finished run found at launch is settled once, then removed; Restart and New Game settle the abandoned run if a piece was placed; Results does not settle again.
- [ ] Implement, run, commit.

### Task 5: Show the new rules

**Files:** Modify `PieceTray`, `DragGhost`, `ComboIndicator`, `ScoreHeader`, `cellLabel`, both board renderers, `HomeScreenView`, `app/index.tsx`, `app/game.tsx`, `src/features/tutorial/tutorialContent.ts` and their tests.

- [ ] Tests first: a fuse piece shows its countdown on the numbered cell in the tray and drag ghost, others show none; spoken label says "with fuse"; combo pips show moves left; Home shows "Classic best" only when above 0; tutorial says "Some blocks carry a fuse." and "Clear the numbered block before it reaches zero."
- [ ] Implement, run, commit.

### Task 6: Silent sound

**Files:** Modify `src/services/audio/ExpoAudioService.ts`, `src/hooks/useFeedback.ts`; Test `__tests__/services/audioService.test.ts`, create `__tests__/integration/feedbackIdentity.test.tsx`.

Known from `qa-evidence/BD2-AUDIO-VIS-001`: playback can be requested before native audio is active, and sound ids repeat after a screen change so real sounds are dropped as duplicates.

- [ ] Bring over those two tested fixes from the earlier branch with their tests. Read the native player before deciding on the unproven rewind change. Run, commit.

### Task 7: Checks and phone build

- [ ] `npm run typecheck`, `npm run lint`, `npm run format:check`, full Jest against the baseline, then one independent review of the whole diff.
- [ ] Play the app in a browser or emulator, then build an installable Android file with test ads. Publishing stays with the owner.
