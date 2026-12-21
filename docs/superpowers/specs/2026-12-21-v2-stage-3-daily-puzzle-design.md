# V2 Stage 3a: Daily Puzzle and Streak — Design

Date: 2026-12-21. Status: waiting for the owner's approval. Nothing is built.

## Why

The owner's complaint about V1 was "no reason to return", and the owner picked
"daily puzzle with a forgiving streak" as the main reason to come back
(2026-12-17). Stages 1 and 2 made one run feel good. Stage 3 gives a reason to
open the game tomorrow.

Stage 3 has two parts that do not depend on each other. This document covers
the first:

- **3a, this document:** Daily Puzzle, streak, optional reminder.
- **3b, later, own design:** sending basic anonymous stats. It needs the
  owner's yes on a provider and on new privacy text before anything is sent.
  3a adds its events to the game's existing typed event list, which today sends
  nothing anywhere.

## What is already decided

From the approved scope (`docs/PRD.md`, stage 3) and the owner's answers:

| Topic             | Decision                                                                                                           | Source                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| Same for everyone | Everyone gets the same pieces in the same order each day.                                                          | Scope, 2026-12-17       |
| Always ends       | A fixed number of pieces.                                                                                          | Scope                   |
| Tries             | One scored try a day, then free practice.                                                                          | Scope                   |
| Stars             | Three stars to earn.                                                                                               | Scope                   |
| Streak            | Forgives one missed day a week. Never asks for an advertisement or payment.                                        | Scope, standing promise |
| Offline           | Works offline, needs no account.                                                                                   | Scope                   |
| Power-ups         | Free kit: 1 Freeze, 1 Defuse, 1 Undo per Daily. No advertisement buttons inside the Daily.                         | Owner, 2026-12-21       |
| Length            | About 3 to 4 minutes.                                                                                              | Owner, 2026-12-21       |
| Counts for streak | Finishing the scored try, any score.                                                                               | Owner, 2026-12-21       |
| Reminder          | Optional, asked once after the first finished Daily. One free library download approved.                           | Owner, 2026-12-21       |
| Start             | Pre-set board: each day opens with blocks already placed, in a pattern set by the date; fuses from the first hand. | Owner, 2026-12-21       |

## Goals

- A player who opens the game sees today's puzzle and their streak at once.
- Two players on the same calendar date get the same puzzle, whatever they do
  in it and whether or not they are online.
- A Daily takes 3 to 4 minutes and always ends.
- Missing one day in a week does not break a streak. Nothing is ever sold to
  keep one.
- Normal runs, saved runs, best scores and settings are untouched.

## Not in 3a

Leaderboards, accounts, comparing with friends, a calendar of past days,
currency or rewards with value, streak repair of any kind beyond the one
forgiven day, sending stats, iOS.

## Things that would make it a failure even if it works

- The Daily feels like a place where advertisements live.
- A player loses a streak they earned because of a bug, an update or a phone
  restart.
- Two players get different pieces on the same date.
- A day's puzzle cannot be finished by any play.
- The reminder nags: more than one a day, or after the player said no.

## Approaches considered

1. **A mode of the existing game (chosen).** The Daily is a run with a
   `daily` mode, a fixed list of pieces and its own end condition. It reuses
   the board, effects, sounds, drag, power-up buttons, save code and results
   screen. Cost: the engine gains a second way to deal pieces, and every place
   that assumes "a run is endless" must be checked.
2. **A separate daily game and screen.** Nothing in normal runs can be
   disturbed, but every look, effect and fix from stage 2 would exist twice.
3. **Puzzles sent from a server.** Guarantees identical puzzles and lets them
   be hand-picked, but breaks the offline promise, needs hosting, and is
   outside the approved scope.

Approach 1 is chosen because the look and feel the owner approved carries over
for free, and because the fairness risk (pieces depending on play) is fixed in
one place: the daily dealer.

## The rules of a Daily

- **Pieces.** A Daily deals 11 hands of 3 pieces, 33 in all. This is the first
  guess at "3 to 4 minutes"; the number lives in `src/config/` and is tuned
  after the owner plays it.
- **A pre-set board.** A Daily does not start empty. It opens with blocks
  already on the board in a pattern set by the date, so each day looks
  different at a glance. First settings, all in `src/config/`: 10 to 16 plain
  blocks in the normal colours; no rubble and no fuse on the board at the
  start; no row or column more than 5 of 8 full, so no line is nearly given
  away; the pattern comes from a small set of pattern families (for example
  mirrored shapes, corner clusters, a staircase) picked by the date. The
  pattern is part of what the test player checks and part of the Daily
  version.
- **No warm-up.** The gentle opening hands of a normal run are skipped. From
  the first hand, fuses come at the rate a normal run reaches after move 30:
  one fuse piece per hand, with a 35% chance of a second.
- **The deal is fixed by the date.** Shapes, colours and which pieces carry a
  fuse come only from the date. They never depend on the board, the score,
  what exploded, or which power-ups were used. (In a normal run an explosion
  changes which pieces come next, and a hand is redrawn if nothing fits. The
  Daily does neither.)
- **Everything else is the normal game:** placing, clearing, combos, fuses,
  explosions, rubble and scoring are exactly the Lively start rules in
  `docs/GAME_RULES.md`. Which cells an explosion turns to rubble is still
  random, from a second random source that the deal does not share. That
  source also starts from the date and moves on only with the player's moves,
  so the same moves on the same date always give the same rubble, in the
  scored try, in practice, after Undo, and for the test player.
- **A puzzle never changes once its date has come.** The piece count, the deal
  settings, the star targets and the shape list that make a date's puzzle are
  kept together under a Daily version number. Tuning any of them makes a new
  version that takes effect from a stated future date; dates before it keep
  the old version, which stays in the game. So two phones on different game
  versions still show the same puzzle for a date both know about.
- **It ends** when all 33 pieces are placed, or when no piece in the hand fits
  anywhere. Either way the try is finished and scored.
- **Power-ups.** 1 Freeze, 1 Defuse, 1 Undo, free. No rewarded uses, no "AD"
  marks. Undo cannot change the pieces to come, because the deal is fixed.
- **Checked before it is shown.** Because a fixed deal cannot promise a piece
  that fits, each date's puzzle is tried by a simple test player built into
  the game. If the test player cannot place all 33 pieces, the next candidate
  for that date is tried, up to a fixed limit. Every phone on the same game
  version does the same check and so picks the same puzzle.
- **One scored try.** The first try of a date is the scored one. It is saved
  move by move like a normal run, so leaving, a call or a restart resumes it;
  it cannot be restarted. When it ends, its score and stars are recorded for
  that date.
- **Practice.** After the scored try, the same puzzle can be replayed any
  number of times with the same free kit. Practice is marked as practice and
  changes no record.
- **Stars.** Three score targets, the same for every date at first. Stars
  depend on score only. A try that ends early keeps the score and stars it
  reached. The targets are the Daily's own, not the normal run's 1,000, 3,000
  and 7,000, which were sized for endless runs. They are set from test-player
  results, aiming for one star on an ordinary finished try and three on a
  strong day, live in `src/config/`, and are provisional until the owner has
  played several days.
- **A new day** starts at midnight on the phone's own clock.
- **A try belongs to the date it was started on.** A try still open at
  midnight can be finished until 03:00 and counts for its own date. After
  that an unfinished try from a past date is closed: its score is recorded as
  it stood, marked not finished, and it does not count for the streak.
- **The clock.** Setting the clock back gains nothing: a date already played
  stays played, and the streak counts each date once. Setting it forward lets
  a player see later puzzles early and can raise their own streak. Nothing on
  the phone can prevent that without a server. It is accepted because a streak
  wins nothing and is compared with no one.

## The streak

- The streak is the number of finished scored tries in an unbroken run of
  days. A forgiven day keeps the run unbroken but adds nothing to the number:
  finish days 1 and 2, miss day 3, finish day 4, and the streak is 3.
- **One forgiven day a week.** If exactly one day is missed and the player
  finishes the next day's Daily, the streak carries on and shows that the
  forgiven day was used. A missed day is forgiven only if no other day was
  forgiven in the 6 days before it. Missing two days in a row, or a second day
  too soon after a forgiven one, ends the streak.
- On the morning after a missed day that can still be forgiven, Home shows the
  streak as alive, with a plain line that today's puzzle keeps it.
- When a streak ends, the next finished Daily starts a new one at 1. The
  longest streak is kept and shown.
- Reaching 7, 30 and 100 days gets a small celebration with the existing
  effects. No currency, no prize.
- Nothing is offered, shown or sold to save a streak.

## What the player sees

- **Home.** A Daily card above NEW GAME: the date, the streak with a flame,
  and one of three states: play today's puzzle; continue it; or done, with
  today's stars, a Practice button and the time until the next puzzle.
- **In the Daily.** The game screen as it is, with "pieces left" where a
  normal run shows its score target, and the three free power-ups without AD
  marks.
- **Daily results.** Score, stars, the streak going up (or starting again),
  a note when the forgiven day was used, Practice, and Share.
- **Share** (proposal, the owner can cut it). The phone's own share sheet with
  one line of text, for example "BlastDown Daily, 22 Dec: 2 of 3 stars, 4,120.
  Streak 5." No picture and no link in 3a.
- **Reminder.** After the first finished Daily, the results screen asks once:
  "Remind me tomorrow?". Yes brings up the phone's own permission prompt. Then
  one notification a day at 19:00, only on a day whose Daily is not done yet.
  The phone cannot check that by itself, so the game sets the reminders each
  time it is opened and each time a Daily is finished: for the next 3 days
  only, skipping today once today is done. A player who stops opening the game
  gets at most 3 reminders and then silence. A switch in Settings turns it
  off. Saying no, or refusing the phone's permission prompt, is final unless
  the player turns the switch on.

The look of the Home card and the Daily results is the owner's to approve. A
mock page with options is shown before those screens are built.

## What is kept on the phone

- A new, separate record for the Daily: results by date (score, stars), the
  streak (current, longest, last finished date, when a day was last forgiven),
  and the reminder choice. Results older than 60 days are dropped.
- The Daily try in progress is saved apart from a normal run in progress, so
  both can be open at once.
- Practice tries are not saved. Leaving a practice try ends it.
- A Daily never touches the normal game's records: not the best score, not
  the lifetime totals, not the star progress of normal runs. It has its own
  results and its own events.
- The existing profile, best scores, settings and saved runs keep their
  formats. A game updated from stage 2 opens with no streak and loses nothing.

## Reminder and privacy

The reminder is made on the phone itself. Nothing is sent to a server, and no
identifier is created or shared. On Android 13 and later the phone asks the
player for notification permission. The privacy policy gets one sentence saying
so; that text is shown to the owner before it changes.

## Events (sent nowhere until 3b)

Added to the game's typed event list: Daily started, Daily finished (stars,
whether all pieces were placed, power-ups used), practice started, streak
length reached, reminder answered. Counts and fixed choices only, as the list
requires.

## Decided here, by Claude, for the owner to overrule

- The Daily is split from stats (3a, 3b), Daily first.
- 33 pieces as the first length.
- New day at the phone's midnight, not one moment worldwide.
- The streak shows as a flame and a number; celebrations at 7, 30, 100.
- "One forgiven day a week" means at most one in any 7 days in a row.
- A try that ends early because nothing fits still counts as finished.
- Practice gives the same free kit and records nothing.
- Share is text only.
- The reminder is at 19:00, not chosen by the player, and stops after 3 days
  without opening the game.
- A puzzle is frozen once its date has come; tuning applies to later dates.
- A try belongs to its starting date, with until 03:00 to finish it.
- The starting pattern's first settings: 10 to 16 blocks, no fuse or rubble on
  the board at the start, no line more than 5 of 8 full.
- A forgiven day does not add to the streak number.
- The Daily keeps its own records and never changes the normal game's.
- Practice tries are not saved.
- Clock cheating on one's own phone is accepted, not prevented.

## Left to the builder

- How the fixed deal and the second random source are stored in a run, and how
  the save format carries them. Old saved normal runs must still open.
- The pattern families and how a date picks one. The owner sees example days
  on the mock page before they are final.
- The test player's strategy, the candidate limit, and what happens if no
  candidate passes (the last candidate is used and the case is counted).
- Whether the game keeps one run open at a time and swaps between the normal
  run and the Daily, or keeps both loaded. Either way both resume correctly.
- How long the check may take on a slow phone, and where it runs so the Home
  screen does not wait on it.
- Names, file layout and test structure.

## What must be shown before the owner is asked to accept it

- Two fresh installs with the same date show the same starting board and the
  same 33 pieces, even when one causes explosions and uses power-ups and the
  other does not.
- A puzzle made under one Daily version is unchanged after a second version is
  added for later dates.
- Over a year of dates, every chosen puzzle can be finished by the test player.
- Streak cases, each by automated test: a first day; a normal run of days; one
  missed day forgiven; a second miss inside 7 days; two days missed in a row;
  the clock set back; the clock set forward; an update from stage 2.
- A scored try survives the app being closed mid-move, and cannot be restarted.
- No advertisement button appears anywhere in the Daily.
- A normal run plays exactly as before: the existing rules tests are unchanged
  and pass.
- On the emulator: Home card in its three states, a full Daily, results,
  practice, the reminder question, the notification itself, and the Settings
  switch.
