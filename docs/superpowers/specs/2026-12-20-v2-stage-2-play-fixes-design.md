# Stage 2 play fixes: design

Date: 2026-12-20. Source: the owner played test build 22 on their own phone,
recorded it, and answered eight questions the same day.

## Why

The owner likes the new motion ("really good"). Five things spoiled the build:

1. The tutorial says "Drag a block" but only a tap works there.
2. The candy effects vanish unless the phone is recording its screen.
3. The three pieces in hand look like part of the board. The owner tried to
   drag blocks that were already placed.
4. Freeze reads as broken: one tap seems to spend both freezes.
5. The background is a flat, dark red that makes the board hard to see.

The owner also asked for an Undo power-up.

## What was found in the code

- Tutorial: `TutorialView` gives its tray a tap handler and no drag handlers.
- Effects: the game turns the candy stage off when Android reports animations
  off. Android has one signal for that (animation scale 0), shared by the
  accessibility switch, battery savers and developer options. On the owner's
  phone it changes when screen recording starts and stops.
- Freeze: the rules work as written (fuses hold for 2 moves, 2 uses a run). The
  button shows "2 MOVES", never shows uses left, and says "LOCKED" when the
  board has no fuse.

## Goals

- A new player can drag in the tutorial, as the text says.
- Every player sees the candy effects unless they ask the game for less motion.
- Pieces in hand cannot be mistaken for the board.
- Each power-up says what it does, how long it lasts and how many are left.
- Undo exists and cannot be used to fish for better pieces.
- The background is night blue, has depth, and the board stands out.

## Not in this work

Spoken voice, the daily puzzle, an iOS candy stage, real advertisements, any
change to score values, fuse lengths, piece shapes or the deal.

## Anti-goals

- No rule that makes a loss more likely in order to sell an undo or an ad.
- No effect that flashes or strobes, with or without reduced motion.
- No saved run lost or opened wrongly after the update.

## Owner's decisions

| Topic          | Decision                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Effects        | Always on. A "Reduced motion" switch in Settings and in the pause menu turns them off. The phone's signal is no longer followed. |
| Freeze         | One move per use, three uses a run (was two moves, two uses).                                                                    |
| Undo, cost     | First undo of a run is free. Up to two more by rewarded ad.                                                                      |
| Undo, reach    | Takes back the last placement and all it caused: score, fuse ticks, an explosion and its rubble. Not after the run has ended.    |
| Pieces in hand | Their own raised shelf, a clear gap under the board, drawn larger.                                                               |
| Background     | Night blue. Faults named: too red, flat, board blends in, too dark.                                                              |
| Teaching       | A one-line hint the first time each power-up is useful. Tutorial stays short.                                                    |

## Approaches

**Undo.** Three ways were weighed.

- Keep one copy of the run as it was before the last placement, inside the
  saved run. Undo puts that copy back. Chosen: exact, small, and the same
  pieces come back because the deal is part of the copy.
- Replay the run from its seed up to the move before. Rejected: slow on long
  runs and needs every move recorded.
- Reverse each effect of a move one by one. Rejected: explosions and rubble
  make this easy to get wrong.

**Effects rule.** Follow the phone (today), follow the phone but tell the
player, or always on with our own switch. The owner chose the last.

**Background.** One direction was chosen, so the choice page shows three
strengths of night blue instead of three colours.

## Engineering calls (the owner can reverse any of them)

- Undo goes back one step only. After an undo there is nothing to undo until
  the next placement.
- Undo does not give back a Freeze, a Defuse or an undo that was used. Counts of
  uses never go backwards, so an advertisement is never refunded or repeated
  for free.
- A star already celebrated in a run is not celebrated again after an undo.
- Undo is offered only while the run is live. The rewarded continue stays the
  one way back from a finished run.
- The saved-run format gains the copy. A run saved by an older build opens as
  before, with nothing to undo until the next placement.
- A Freeze that is already holding two moves in a saved run finishes as it
  started.
- The power-up bar holds three buttons: Freeze, Defuse, Undo. Each shows its
  uses left. "LOCKED" becomes a plain reason ("No fuse", "None left").
- Reduced motion keeps the calm older effects, as today. Only the trigger
  changes: the in-game switch, default off.
- Star targets stay 1,000, 3,000 and 7,000 and stay provisional. Undo and the
  shorter Freeze change how hard a run is; simulated players do not use
  power-ups, so this is unmeasured until people play.
- First-use hints never block a touch and are shown once each.

## Order of work

1. Fixes that need no further choice: tutorial drag, effects always on with
   the switch, Freeze rule and labels.
2. A choice page: three strengths of night blue with the new shelf and larger
   pieces. The owner picks one. Nothing is coloured in the app before that.
3. Undo: rules, saved run, button, effect, sound from the approved set.
4. First-use hints.
5. A test build, checked on the emulator, and one fresh review of the change.

## Left to the builder

Exact sizes, timings, wording of hints and button states, the test list, and
how the tutorial reuses the game's drag code.

## Checks that only the owner can make

How it looks and feels on a real phone, and whether Freeze and Undo feel fair.
