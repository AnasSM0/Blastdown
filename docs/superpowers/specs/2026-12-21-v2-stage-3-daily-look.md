# V2 Stage 3a: Daily Puzzle — Look

Date: 2026-12-22. The owner picked these on a mock page with drawn phone screens
in each state. This file is what Tasks 9 and 10 of
`docs/superpowers/plans/2026-12-21-v2-stage-3-daily-puzzle.md` build to. Where it
and the plan's tables disagree on layout, this file wins; the plan's copy,
behaviour and testIDs stand.

## The owner's picks

| Choice          | Pick                                                                            |
| --------------- | ------------------------------------------------------------------------------- |
| Home card       | **C · Week dots**                                                               |
| Daily results   | **B · Details card**                                                            |
| Starting boards | Keep all six families shown: Mirror, Corners, Staircase, Ring, Islands, Pillars |
| Notes           | None                                                                            |

Everything uses the game's existing look: the Bright dusk background, the panel
used by the "YOUR RUN" card on the results screen (fill, edge and corner
radius), the amber main button and the outlined second button as on Home, Lilita
One for titles and numbers and Nunito for small labels, all at `fontWeight` 400.
No new colours and no new fonts.

## Home card: Week dots

The card is a panel as wide as the CONTINUE button, placed between the best
score and the buttons. Top to bottom:

1. **Title row.** Left: `DAILY PUZZLE` in the title face, and under it the date
   as `Tue 22 Dec` in the small label face. Right: the streak, a flame and the
   number in the title face. A lit flame (orange with a yellow core) when the
   streak is 1 or more; an unlit flame (the muted blue of disabled text) and `0`
   when it is not.
2. **Week row.** Seven round dots of equal size in one row, the six days before
   today and then today at the right end. Under each dot, the first letter of
   its weekday in the small label face.
   - A day with a finished scored try: filled amber with a dark tick.
   - A day with none (missed, expired, or before the first Daily): an empty
     ring in the muted edge colour.
   - Today: a thicker white ring; filled amber with a tick once today is done.
   - A day bridged by a restore stays an empty ring. The dots show days
     played, not the streak.
3. **Button**, full width of the card, shorter than CONTINUE: `PLAY`,
   `CONTINUE` or `PRACTICE` as the plan's table says. Amber for `PLAY` and
   `CONTINUE`; outlined for `PRACTICE`.
4. **State line**, only when the plan's table gives one, in the small label
   face under the title row's date or under the button:
   - in progress: the date line reads `Tue 22 Dec · 12 pieces left`;
   - done: the date line shows today's stars and score, and `Next puzzle in
5 h 12 min` sits under the button;
   - locked: `Connect to the internet once to confirm today's date.` under the
     button;
   - restore offer: a thin divider, the offer sentence, and a small amber
     `RESTORE STREAK` button with a dark `AD` tag after the words, left-aligned.

One amber button at a time on Home. While today's Daily can be played or
continued, the card's button is the amber one and CONTINUE below it is
outlined. When the Daily is done, locked or loading, CONTINUE (or NEW GAME when
there is no run to continue) is amber as it is today. The restore button is
amber but small, and does not count.

**Room.** Home does not scroll. To make room, the block picture and the
`BlastDown` title shrink (about two thirds of their size today); nothing else
on Home changes size. At 360x640 with font scale 1.3, with the restore offer
open, every line and button must be whole and tappable; if it is not, the block
picture is hidden first, then the best-score stars. Check that case on the
emulator and capture it.

The week row needs the last seven dates' results, which the Daily record
already keeps.

## Daily results: Details card

Top to bottom, centred, as the normal results screen is:

1. `DAILY COMPLETE` in the pale title style of `RUN COMPLETE`. A practice try
   reads `PRACTICE COMPLETE`.
2. The date, `Tue 22 Dec`, in the small label face.
3. The score, in the big score style of the normal results.
4. Three stars, earned ones amber, the rest muted, with the Daily's own targets.
5. A panel headed `TODAY` with these rows, label left and value right, in the
   row style of the "YOUR RUN" card:

   | Row           | Value                                                    |
   | ------------- | -------------------------------------------------------- |
   | Streak        | `6 days` (or `1 day`); after a break, `New streak: 1`    |
   | Pieces placed | `33 / 33`, or the count reached when the try ended early |
   | Lines cleared | number                                                   |
   | Best combo    | `x4`                                                     |

   A practice try has no Streak row.

6. Only when it applies, one more panel under it: the reminder question
   (`Remind me tomorrow?`, then `YES` amber and `NO THANKS` outlined, side by
   side) or the restore offer (the sentence, then the small `RESTORE STREAK`
   button with its `AD` tag). If both apply, the restore offer shows and the
   reminder question waits for the next finished Daily.
7. Two buttons side by side: `SHARE` (amber) and `PRACTICE` (outlined). A
   practice try shows `PRACTICE AGAIN` (amber) alone.
8. `HOME` as the plain text button it is on the normal results.

A streak milestone (7, 30, 100) plays the existing celebration once over this
screen; the Streak row then reads `7 days`.

## Starting boards

The owner kept all six families shown and saw no others. The Daily's patterns
come from exactly these six:

| Family    | What it is                                                       |
| --------- | ---------------------------------------------------------------- |
| Mirror    | Clusters on the left repeated as their mirror image on the right |
| Corners   | A small cluster in each of the four corners                      |
| Staircase | Two-block steps running diagonally across the board              |
| Ring      | A hollow shape around the middle, or four brackets around it     |
| Islands   | Separate small clumps and single blocks spread over the board    |
| Pillars   | Two or three straight upright bars of different heights          |

The family built in Task 1 that the owner has not seen (the pattern turned half
a circle) is taken out. Each family still obeys the design's limits: 10 to 16
blocks, no fuse or rubble, no row or column more than 5 of 8 full. In the
examples the owner saw, each cluster had one colour and a board used two to
four colours.

No date's puzzle has reached a player, so version 1 is changed in place and the
stored snapshot in the golden test is replaced once, with a ledger line saying
so. After the first build goes to the owner, the freeze rule applies.

## Decided here by Claude, for the owner to overrule

- One amber button at a time on Home, as described above.
- A day bridged by a restore shows as an empty ring.
- The block picture and title shrink to make room; Home does not scroll.
- When both the reminder question and a restore offer apply, the offer shows
  first.
- A practice try's results: `PRACTICE COMPLETE`, no Streak row, no Share.
