# Stage 2 play fixes: build plan

> **For agentic workers:** executed inline with superpowers:executing-plans.
> Steps are worked test first.

**Goal:** Fix what the owner found on their phone in build 22 and add the Undo
power-up they asked for.

**Architecture:** The drag code moves out of the game screen into one hook that
the game and the tutorial both use. Reduced motion becomes the game's own
setting. Undo is one copy of the run as it stood before the last placement,
kept inside the run and its save. Screen hooks that tell turns apart use a
counter that never goes backwards.

**Tech stack:** Expo 57, React Native 0.86, TypeScript strict, Jest.

**Spec:** `docs/superpowers/specs/2026-12-20-v2-stage-2-play-fixes-design.md`

## Global constraints

- No new or upgraded dependency. No advertisement provider, consent, analytics
  provider or release setting change. Rewarded Undo uses the existing test
  advertisement path with one new placement name.
- No change to score values, fuse lengths, piece shapes or the deal.
- A saved run from build 22 opens and plays, including one with a Freeze that
  still holds two moves.
- No colour in the app changes until the owner has picked one on the page.
- No flashing or strobing. Nothing blocks a touch.
- Red still means one thing: a fuse at 1.
- No new sound or picture without a licence record; Undo uses approved sounds.
- No budget or revenue figures in tracked files.

## Review focus

1. A saved run with `freezeTurnsRemaining: 2` or no undo fields opens normally.
2. Undo then place: the next turn's effect, sound and score count still play
   (their ids must not repeat the undone turn's).
3. Undo after an explosion: rubble gone, score back, fuse numbers back, the
   same hand back, and placing the same piece again explodes again.
4. Undo cannot refund a Freeze, Defuse or continue, and cannot be used twice in
   a row or after the run ended.
5. A player who saved "Reduced motion: on" still gets calm effects; everyone
   else gets candy effects whatever the phone's animation setting is.

## Tasks

### Task 1: Tutorial drag

- Create `src/hooks/usePieceDrag.ts`: the drag state, refs and the four tray
  handlers now in `app/game.tsx`, moved without change in behaviour.
- `app/game.tsx` and `src/components/Tutorial/TutorialView.tsx` use it; the
  tutorial also draws `DragGhost`.
- Test: `__tests__/components/TutorialView.test.tsx` "places a block that is
  dragged onto the board". All game drag tests stay green.

### Task 2: Effects always on

- `useEffectiveReducedMotion()` returns `settings.reducedMotionOverride ===
true`, and `true` until settings are loaded if they load after first paint.
- Components that fell back to the phone's setting use the same hook.
- Pause menu "Reduced motion" becomes a working switch.
- Tests: effective hook ignores the phone; pause switch flips the setting; game
  shows the stage with the phone reporting animations off.

### Task 3: Freeze

- `FREEZE_PLACEMENTS = 1`, `MAX_REWARDED_FREEZES_PER_RUN = 3`.
- Save check accepts a Freeze holding up to 2 moves.
- Buttons show uses left and a plain reason when unusable ("NO FUSE", "NONE
  LEFT"); active Freeze reads "FROZEN" with moves left.
- Tests: domain freeze lasts one placement, three uses; old save with 2 opens;
  button captions.

### Task 4: Piece shelf

- Larger tray slots and cells in `trayMetrics`; a raised shelf behind the
  tray; a clear gap under the board. Board size still fits 360x640 at 130%
  text.
- Tests: metrics; fit sum.

### Task 5: Undo

- `GameState.undo: GameState | null` (the copy never holds a copy) and
  `undoUses: number`. `FREE_UNDOS_PER_RUN = 1`, `MAX_REWARDED_UNDOS_PER_RUN = 2`.
- `placePiece` stores the copy; Freeze, Defuse and continue clear it.
- `undoLastMove(state, now)`: restores the copy, keeps the use counts, adds one
  to `undoUses`, emits `moveUndone`. Rejected when not playing, no copy, or no
  uses left. Selectors `canUndo`, `nextUndoIsFree`, `undosLeft`.
- Save format version 4; version 3 opens with `undo: null`, `undoUses: 0`.
- `presentationTurn(state) = turn + 2 * undoUses` feeds every screen hook that
  tells turns apart.
- Third button "UNDO": free first, then rewarded placement `rewarded_undo`.
- Tests: domain (each Review focus line), save migration, controller, button,
  integration "undo then place plays the next turn".

### Task 6: First-use hints

- One line above the power-up bar, shown once each, never takes a touch:
  Freeze and Defuse when a fuse first reaches 2 or less; Undo after the first
  explosion or the fifth move.
- Seen flags saved with the profile.
- Tests: shows once, survives reload, gone after next move.

### Task 7: Build and check

- Test build 23, emulator: tutorial drag, effects with animation scale 0,
  Freeze one move, Undo after an explosion, old save opens.
- One fresh review of the whole change. Record decisions. Push.

---

## Handoff, 2026-12-20: where the build stands

The owner asked for the build to move to a separate session. This section is
the state at the handoff and replaces the task text above where they differ.

### Done and committed (not pushed)

- `e5a178f` plan and design documents.
- `fd45451` Task 1, tutorial drag. `src/hooks/usePieceDrag.ts` now holds the
  drag; `app/game.tsx` and `TutorialView` both use it.
- `6317bb4` Task 2, motion. `useReducedMotion()` reads the saved setting and no
  longer the phone. The pause menu switch is live. `useCandyScene` drops a
  finished scene when the stage goes away.
- `72900a7` Task 3, Freeze. `FREEZE_PLACEMENTS = 1`,
  `MAX_REWARDED_FREEZES_PER_RUN = 3`, `LONGEST_SAVED_FREEZE_PLACEMENTS = 2` for
  the save check. `RewardedActionBar` actions take `usesLeft` and `reason`.
  Selectors `getFreezesLeft`, `getDefusesLeft`, `powerUpBlockReason`.

Whole suite after Task 3: 168 suites, 1,393 tests pass.

### Task 4, piece shelf: in the working tree, not committed

Changed, uncommitted: `src/ui/pieceInteraction.ts` (larger slots,
`shelfPadding`, `shelfHeight`, `TRAY_MAX_SHELF_HEIGHT`),
`src/components/PieceTray/PieceTray.tsx` (one `piece-shelf` panel, slots
transparent), `app/game.tsx` (`roomBelowBoard`, `computeBoardSide` sizes the
board from the shelf it leaves room for, `trayZone` gap `spacing.md`),
`src/components/Tutorial/TutorialView.tsx` (`TRAY_ROOM`), and their tests.

One test fails: `TutorialView › shrinks the board on a short screen…` expects a
board over 200 in a 340-high play area and gets 196, because the tutorial
reserves the tallest possible shelf. Fix the code, not the number: size the
tutorial board the way `computeBoardSide` does (shelf height from the board's
own cells), then update the test's `340 - 72` line to the real room needed.

Still to do in Task 4: look at it on the emulator at 360x640 with text at 130%
(board, shelf and three power-ups all on screen, nothing clipped), and on a
tall phone.

### New task 4b: colours, "Bright dusk"

The owner picked option C on the choice page (2026-12-20). Reference page:
`.local/tmp/v2s2/nightblue/index.html`, the `.c` rules. Values:

| Where                  | Value                                             |
| ---------------------- | ------------------------------------------------- |
| Screen background      | top `#2B3BB5`, middle `#4A5DE8`, bottom `#2F3FC0` |
| Glow behind the board  | `#9FB0FF` at about one third strength, soft edge  |
| Board (a dark well)    | `#141C58`, frame `#8FA0FF`                        |
| Empty cell             | `#1D287A`, a darker inner top edge                |
| Panels, buttons, pause | `#2A3BB0`, outline `#7D8CFF`                      |
| Shelf                  | `#4C5EE0` to `#3A4AC2`, lip `#24318F`             |
| Main text              | `#FFFFFF`, second text `#D6DCFF`                  |
| Goal track             | `#2A3AA0`                                         |
| Accent (unchanged)     | `#FFC24B`, text on it `#2A1620`                   |
| Danger (unchanged)     | `#FF3B30`                                         |

Rules for the recolour:

- Tokens live in `src/ui/theme.ts` and `src/ui/themes.ts`. Old values also sit
  in `app.config.ts` (splash) and may sit in the native stage
  (`modules/candy-stage/android/...`), which paints over cleared cells: find
  every old hex with `git grep` and make the stage's cover colour match the new
  empty cell, or cleared blocks will flash the old colour.
- No gradient library is installed. Do not add a dependency. Draw the
  background with what the app already has (the existing background component,
  layered views). If a true gradient cannot be drawn without a new package,
  use `#3A4BD0` flat with the glow, and say so in the report.
- Text and icons must keep at least 4.5:1 contrast on the new surfaces
  (3:1 for large text). Add or update the contrast test if one exists.
- Block pictures do not change.

### Remaining order

4 (finish), 4b, 5 Undo, 6 hints, 7 build 23 and emulator checks. Typography is
being chosen separately and is not part of this build.

### Rulings so far (also in the ledger)

- `useReducedMotion` reads the saved setting itself, so every component gets
  one answer.
- The "scene replays after the motion switch" fault was fixed, not deferred,
  because the pause switch made it two taps away.
- A player whose phone has animations off still gets full effects until they
  use the game's own switch (owner chose "always on").
- NONE LEFT wins over NO FUSE as the reason shown.
- Using Freeze, Defuse or a continue clears the undo copy.
- `presentationTurn = turn + 2 * undoUses` keeps turn-keyed hooks moving forward.
- Undo uses a sound the owner already approved; no new sound.
