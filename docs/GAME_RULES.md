# Game Rules

This is the current gameplay contract beneath the PRD and Technical Design.
Any change to these rules must be explicitly surfaced, product-approved, and
recorded in `docs/DECISIONS.md`; existing legacy code is not authority.

## Board

- 8×8 grid.
- Each cell is one of: empty, fuse block ("timed" in code), ordinary block
  ("normal" in code), or rubble.
- Ordinary blocks come from pieces without a fuse and from what is left of a
  defused piece.

## Piece hand

- Three pieces at a time, placeable in any order.
- New hand of three generated once all three are used.
- No rotation in the MVP.

## Piece catalog (~12 shapes)

Single cell; 2/3/4-cell horizontal line; 2/3/4-cell vertical line; 2×2
square; small L; mirrored small L; large L; T shape. Defined as arrays of
relative coordinates (`ShapeDefinition`), never as image assets.

## Piece generation

- Seeded PRNG; every run records its seed for reproduction. The same seed and
  the same moves always give the same run.
- Weighted bag: ~40% small, ~40% medium, ~20% large. The first two hands use
  small and medium shapes only.
- A hand avoids repeating a shape.
- **Fair deal:** the generator reads the board for one purpose only. If no piece
  in a new hand fits, it redraws the hand, up to 20 times. It never uses the
  board, score, advertisements or purchases to make a deal harder.
- Tutorial run: fixed seed, fixed hands.

### Which pieces carry a fuse

Decided by the seeded generator when the hand is dealt, and shown in the tray.
Shapes with fewer than three cells never carry one.

| Hand starts on turn | Fuse pieces in the hand   |
| ------------------- | ------------------------- |
| 1–30                | 1                         |
| 31–80               | 1, with a 35% chance of 2 |
| 81+                 | 2                         |

A hand with too few large enough shapes carries fewer.

## Placement

Valid when: every shape cell stays inside the board, every target cell is
empty, no target cell is rubble, and the piece hasn't already been used.

Production interaction: drag with translucent preview, release to place,
return to hand on invalid release, light haptic on valid placement, warning
feedback on invalid. Accessibility fallback: tap to select, tap a valid cell
to place. **Tap placement ships first** (easier to validate); drag is added
once rules are stable.

## Line clearing

After a successful placement: detect every completed row and column, clear
them simultaneously (a cell in both a row and column counts once), removing
both normal blocks and rubble. Never clear 3×3 subgrids.

## Timed pieces

A placed piece that carries a fuse becomes one timed piece instance. Its cells
share a unique piece-instance ID, remaining-turn count, placement turn, and
color. Its first cell (top row, then left) is the **numbered cell**.

Clearing the numbered cell defuses the piece, and its remaining cells become
ordinary blocks. Clearing any other cell keeps the fuse running. A piece without
a fuse is placed as ordinary blocks and never counts down.

### Initial timer values (central balance config, never hardcoded)

| Run turn | Starting countdown |
| -------- | -----------------: |
| 1–15     |            7 moves |
| 16–40    |            6 moves |
| 41–75    |            5 moves |
| 76+      |            4 moves |

Tutorial always starts at 7.

### Turn-resolution order

See `docs/ARCHITECTURE.md` — the 17-step order is gameplay-critical and
lives there as the single source so it isn't duplicated out of sync.

### Timer display

The countdown is drawn on the numbered cell, in the tray as well as on the
board. States: 7–5 normal, 4–3 caution, 2 warning pulse, 1
urgent pulse + stronger haptic, 0 explosion. Never rely on color alone —
always show the number.

## Explosions

When a timed piece hits zero with cells remaining:

1. Remove the timer record.
2. Convert surviving cells of that piece into rubble.
3. Find orthogonally adjacent empty cells around the expired piece.
4. Convert up to 4 adjacent empty cells into rubble.
5. Select adjacent cells deterministically via the run's seeded RNG.
6. Emit one explosion animation for that piece.
7. Record the rubble cells created.
8. No automatic line clear from explosion-created rubble.
9. Continue the run unless no hand piece can fit.

Simultaneous expirations (same turn): resolve as one simultaneous phase, cap
newly added adjacent rubble at 6 cells total for the turn, deterministic
ordering, no recursive explosions.

## Rubble

Occupies a cell, blocks placement, has no timer, awards no placement score,
removable only by completing its row/column, visually distinct damaged
appearance.

## Game over

Run ends when none of the current-hand pieces can fit anywhere on the board.
An explosion never ends the game by itself — damage is recoverable. A normal
run may then continue once (see "Continue"); a Daily Puzzle try may not.

## Freeze power-up (max 3 rewarded uses per run)

"Freeze all timers for the next successful placement." Newly placed pieces
still get normal timers; existing timers don't decrease during the frozen
turn; the freeze is over once that placement lands; freeze doesn't stop UI
animation or input. (Until 2026-12-20 a use held two placements, with two uses
a run. A run saved mid-freeze under the old rule finishes its two.)

## Defuse power-up (max 2 rewarded uses per run)

"Permanently defuse the piece with the lowest remaining timer." Timer record
removed, cells remain as normal untimed blocks, ties resolved
deterministically. Don't offer if no active timed pieces exist.

## Undo power-up (1 free use per run, then max 2 rewarded uses)

"Take back the last move." The board, hand, timers, freeze, score, combo and
the piece sequence return to exactly what they were before the last successful
placement, including any clear or explosion it caused. One step back only: a
second undo needs a new placement first. Not offered when no move has been
made, after another power-up was used since that move, or once the run has
ended. A used undo stays used: taking a move back never gives a power-up use
back. Undo added 2026-12-20.

Known side effect: the placement that empties the hand also deals the next
hand, so undoing it lets the player place that piece again having seen the
next three pieces, and a different placement can change which pieces come
next.

## Continue (stage 4a, owner 2026-12-27)

When a normal run ends, the run-end panel offers CONTINUE ("Watch an ad to blast
open space") once per run. Only an earned rewarded advertisement applies it
(`applyRevive`, `src/domain/game.ts`; the lines in `src/domain/continueBlast.ts`):

- Rows and columns are ranked by how many filled cells they have (every
  non-empty cell counts, rubble included); a tie goes to the lower index. The
  ranking is made once, on the board as it ended.
- The two fullest rows and the two fullest columns are cleared. If no piece of
  the hand fits then, one more row and one more column are added at a time
  until one does.
- A fuse piece whose numbered cell is cleared is removed, as a line clear
  removes it, without a defuse bonus. Nothing explodes.
- No points, no lines counted, no combo change. The hand, the timers left and
  the seeded piece sequence stay the same. Undo is not offered for the blast.
- The run is marked `reviveUsed`: a second ending offers no CONTINUE. A closed
  advertisement keeps the panel as it was; one that cannot be shown replaces
  the button with "No ad is ready. Try again later." for that panel.

A run that could still continue is counted (best score, totals, `run_end`) when
the player leaves it: PLAY AGAIN, see results, Home from the pause menu, or at
the next launch if the game was closed on the panel. A continued run counts
once, with its final score.

## Scoring

All values configurable, never hardcoded in components/reducer.

- Placement: 1 point per placed cell.
- Line clear: 100 points per cleared line.
- Multi-line bonus multiplier: 1 line → 1×, 2 → 1.5×, 3 → 2×, 4+ → 3×.
- Combo: increases with every placement that clears ≥1 line. It survives two
  placements in a row without a clear and ends on the third. Multiplier
  `1 + 0.25 × comboStreak`, capped at 3×.
- Defuse bonus: `25 + 10 × remainingTimer` when the numbered cell is cleared.
- Explosion penalty: reset combo, −50 points, score floor 0.
- Best score persists locally; no online leaderboard required. Scores from the
  rules before V2 are kept separately as "Classic best".

## Tutorial

Playable, not text-heavy, fixed board and piece sequence, no ads, replayable from Settings, skippable after the
first instructional placement. Six scripted steps: place a simple piece →
complete a row/column → introduce a timer → save a timer at one move → show
a controlled explosion → clear rubble through a line.

## Daily Puzzle (stage 3)

One puzzle per date, the same for every player. The design, with its reasons,
is `docs/superpowers/specs/2026-12-21-v2-stage-3-daily-puzzle-design.md`;
values live in `src/config/daily.ts`.

- **Start.** The board opens with 10 to 16 plain blocks already placed in a
  pattern chosen by the date, from six families (mirror, corners, staircase,
  ring, islands, pillars). No fuse or rubble at the start, and no row or column
  more than 5 of 8 full.
- **Deal.** 33 pieces in 11 hands of 3, fixed by the date. Every hand carries
  one fuse and has a 35% chance of a second. The deal never changes with play;
  rubble comes from its own random source, moved on only by the player's moves.
- **Finishable.** A test player must place all 33 pieces before a date's
  puzzle is used; otherwise the next candidate for that date is tried.
- **Frozen.** Once a date has come its puzzle never changes. Tuning goes in a
  new version entry with a later start date.
- **End.** The try ends when every piece is placed or when no piece in the hand
  fits. Both count as finished. There is no revive.
- **Power-ups.** One Freeze, one Defuse and one Undo, all free. No
  advertisement is offered inside a Daily try.
- **One scored try a day.** It can be left and resumed, and has no restart. It
  belongs to the date it started on and can be finished until 03:00 the next
  morning; after that it is closed as not finished. Practice tries of a
  finished day's puzzle are unlimited and are not saved.
- **Stars** come from score alone, against the Daily's own three targets.
- **A Daily never changes** the best score, the profile or the saved normal
  run.

### Streak

- The streak counts finished scored tries on days in a row. There is no
  forgiven day.
- After 1 or 2 missed days the broken streak can be restored by one rewarded
  advertisement, offered on the Home card and the Daily results only, until
  the end of the third day after the last finished Daily. Missed days add
  nothing to the count. An advertisement alone never keeps a streak going. If
  no advertisement is ready the offer waits; nothing is restored for free.
- Milestones at 7, 30 and 100 days play a celebration. There are no prizes.

### Date

The Daily never trusts the phone's clock alone. The date never goes back;
internet time decides when it is available; within one switch-on the time is
counted from the phone's own running counter and the clock setting is ignored;
after a restart with no connection the clock may move the date on by one day
at most. A date in doubt locks the new puzzle and removes nothing. The full
rules and their honest limits are in the design under "The guarded date".
