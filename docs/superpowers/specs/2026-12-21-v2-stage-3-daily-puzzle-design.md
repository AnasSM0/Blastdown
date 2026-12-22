# V2 Stage 3a: Daily Puzzle and Streak — Design

Date: 2026-12-21. Status: approved by the owner on 2026-12-21. Nothing is built;
starting the build is a separate yes. Plan:
`docs/superpowers/plans/2026-12-21-v2-stage-3-daily-puzzle.md`.

## Why

The owner's complaint about V1 was "no reason to return", and the owner picked
"daily puzzle with a forgiving streak" as the main reason to come back
(2026-12-17). On 2026-12-21 the owner replaced the forgiven day with a streak
that is restored by watching one advertisement. Stages 1 and 2 made one run feel good. Stage 3 gives a reason to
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

| Topic             | Decision                                                                                                                         | Source                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Same for everyone | Everyone gets the same pieces in the same order each day.                                                                        | Scope, 2026-12-17                              |
| Always ends       | A fixed number of pieces.                                                                                                        | Scope                                          |
| Tries             | One scored try a day, then free practice.                                                                                        | Scope                                          |
| Stars             | Three stars to earn.                                                                                                             | Scope                                          |
| Streak            | No forgiven day. A broken streak can be restored by one rewarded advertisement after 1 or 2 missed days. Never asks for payment. | Owner, 2026-12-21, replacing the earlier scope |
| Offline           | The Daily plays offline and needs no account. Restoring a streak needs a connection, because it needs an advertisement.          | Scope; owner, 2026-12-21                       |
| Power-ups         | Free kit: 1 Freeze, 1 Defuse, 1 Undo per Daily. No advertisement buttons inside the Daily.                                       | Owner, 2026-12-21                              |
| Length            | About 3 to 4 minutes.                                                                                                            | Owner, 2026-12-21                              |
| Counts for streak | Finishing the scored try, any score.                                                                                             | Owner, 2026-12-21                              |
| Reminder          | Optional, asked once after the first finished Daily. One free library download approved.                                         | Owner, 2026-12-21                              |
| Start             | Pre-set board: each day opens with blocks already placed, in a pattern set by the date; fuses from the first hand.               | Owner, 2026-12-21                              |
| No advertisement  | If no advertisement can be shown, the restore offer waits. Nothing is restored for free.                                         | Owner, 2026-12-21                              |
| Prizes            | None. The streak is a number with small celebrations.                                                                            | Owner, 2026-12-21                              |
| Clock             | The date is guarded: checked against internet time when online, and guarded on the phone when offline.                           | Owner, 2026-12-21                              |

## Goals

- A player who opens the game sees today's puzzle and their streak at once.
- Two players on the same calendar date get the same puzzle, whatever they do
  in it and whether or not they are online.
- A Daily takes 3 to 4 minutes and always ends.
- A streak means days really played. Changing the phone's clock does not earn
  one.
- A player who misses a day or two can win the streak back by choosing to
  watch one advertisement. Nothing is ever sold for money to keep one.
- Normal runs, saved runs, best scores and settings are untouched.

## Not in 3a

Leaderboards, accounts, comparing with friends, a calendar of past days,
currency or rewards with value, prizes for a streak, a forgiven day, streak
repair for money, sending stats, iOS.

## Things that would make it a failure even if it works

- An advertisement appears inside a Daily try, or the restore offer nags.
  It is one plain button on the Home card and on the Daily results, never a
  pop-up and never a notification.
- The clock guard takes a day away from an honest player. It may remove a
  result only when internet time proves that the result's date had not yet
  come.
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
- **A new day** starts at midnight where the player is, by the guarded date
  below.
- **A try belongs to the date it was started on.** A try still open at
  midnight can be finished until 03:00 and counts for its own date. After
  that an unfinished try from a past date is closed: its score is recorded as
  it stood, marked not finished, and it does not count for the streak.

## The guarded date

The owner's concern (2026-12-21): a player can change the phone's clock to
collect many days at once, or to go back and play a missed day instead of
watching the advertisement. The Daily therefore never trusts the phone's clock
alone.

- **The date never goes back.** The game remembers the latest date it has
  used. If the phone's clock shows an earlier date, the Daily stays on the
  remembered date. A missed day cannot be reopened.
- **Online, internet time decides.** Whenever the phone is online, the game
  asks a public time source for the current time and uses that, with the
  phone's time zone, as today's date. The request carries nothing about the
  player or the game's progress. If results exist for dates that internet time
  shows had not yet come, those results are removed and the streak is counted
  again from what is left.
- **Offline, the phone is watched.** The phone keeps a counter of time since
  it was last switched on, which the clock setting does not change. If the
  clock has moved forward by much more than that counter, the date is in
  doubt. The same holds after a restart with no connection, when the date has
  moved on by more than one day since the game last ran.
- **A date in doubt locks the new puzzle, and punishes nothing.** The Daily
  shows one plain line asking the player to connect once so the date can be
  confirmed. Results already recorded stay. Practice of the last confirmed
  puzzle stays open.
- **Honest limits.** Changing the phone's time zone can open the next puzzle
  up to about a day early, never more, and each date still counts once. A
  player who stays offline for good and restarts the phone each day can still
  move ahead of real time: one day per restart, or two if the clock is set to
  just before midnight; those days are removed the first time the phone is
  online. A phone whose own clock was wrong and is then corrected may be asked
  to connect once.

### The guard's rules, second version (2026-12-22)

The first build's guard compared the clock with the time since switched on at
every reading. A review found that this locked honest offline players for days
after a restart the game did not see or a small clock correction, and that a
clock set ahead while online and then set back a little opened future days.
The rules below replace it. They use one more fact the phone keeps: a count of
how many times it has been switched on (Android's boot count), which changing
the clock does not touch and which needs no permission.

The guard remembers the latest date it has used and an **anchor**: a time, the
time since switched on at that moment, the boot count at that moment, and
whether the time came from the internet.

1. **Internet time arrives.** It decides today's date. Results dated past the
   latest date anywhere on Earth at that time are removed. The anchor becomes
   that internet time.
2. **No internet time, same switch-on as the anchor** (same boot count, and
   the time since switched on has not gone back). The time is the anchor's
   time plus the time since switched on that has passed. The clock setting is
   not read at all, so changing it does nothing, in either direction and in
   steps of any size. The anchor is not moved. Results are removed only if the
   anchor came from the internet.
3. **No internet time, a new switch-on** (or no anchor yet). Only now is the
   clock read. If it shows the remembered date or an earlier one, the
   remembered date stays. If it shows the next day, that day is accepted. If
   it shows more than one day ahead, the date is in doubt: the new puzzle is
   locked, nothing is removed, and the old anchor is kept so a corrected clock
   is judged afresh. Whenever a date is accepted here the anchor becomes the
   clock's time. The very first reading the game ever takes accepts the clock.
4. **Where the boot count cannot be read**, a switch-on counts as the same one
   only if the time since switched on has not gone back and the moment of
   switching on, as the clock tells it, has not moved by more than ten
   minutes.

The date still never goes back, in every rule.

What this costs an honest player: a clock corrected by hand while offline is
not noticed until the phone is restarted or online, so the new day can turn up
late by the size of the correction; and a player who stays offline, skips a
day and restarts the phone is asked to connect once.

## The streak

- The streak is the number of finished scored tries on days in a row. There is
  no forgiven day.
- **A missed day breaks the streak.** The broken streak is held aside for a
  short time and can be restored.
- **Restore by one rewarded advertisement.** If the player comes back after
  missing 1 or 2 days, the Home card and the Daily results offer to restore
  the streak by watching one advertisement. The offer can be used until the
  end of the third day after the streak's last finished Daily. After that the
  old streak is gone.
- **What restoring does.** It joins the old streak to the days finished since.
  Missed days add nothing to the number: a streak of 12, one missed day,
  restored, and today finished, is 13. A player who does not restore simply
  starts again at 1; if they restore later, inside the time allowed, the days
  finished meanwhile are joined on.
- **Advertisements alone cannot keep a streak.** The gap is always counted
  from the last finished Daily, never from the last restore. Someone who
  restores but does not play finds the streak gone once three days have been
  missed.
- **No advertisement, no restore.** If no advertisement can be shown (offline,
  or it fails to load), the offer stays until its time runs out and the player
  can try again. Nothing is restored for free. The streak is restored only
  after the advertisement reports that the reward was earned, and at most once
  for each watch, as for the other rewarded advertisements.
- There is no limit on how often a streak may be restored.
- The longest streak is kept and shown.
- Reaching 7, 30 and 100 days gets a small celebration with the existing
  effects. No currency, no prize (owner, 2026-12-21).
- Nothing is sold for money to save a streak. The game never causes a streak
  to break: a try that gets stuck early counts as finished, and a date in
  doubt removes nothing.
- The restore uses a new rewarded placement. Development and test builds use
  test advertisements. A real advertisement unit is needed before any public
  release, and that is a separate yes from the owner.

## What the player sees

- **Home.** A Daily card above NEW GAME: the date, the streak with a flame,
  and one of three states: play today's puzzle; continue it; or done, with
  today's stars, a Practice button and the time until the next puzzle. When a
  broken streak can still be restored, the card also shows the old streak,
  the restore button marked as an advertisement, and how long the offer lasts.
- **In the Daily.** The game screen as it is, with "pieces left" where a
  normal run shows its score target, and the three free power-ups without AD
  marks.
- **Daily results.** Score, stars, the streak going up (or starting again),
  the restore offer when one is open, Practice, and Share.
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
  streak (current, longest, last finished date, a broken streak still open to
  restore), what the date guard needs (the latest date used, the last
  confirmed time), and the reminder choice. Results older than 60 days are dropped.
- The Daily try in progress is saved apart from a normal run in progress, so
  both can be open at once.
- Practice tries are not saved. Leaving a practice try ends it.
- A Daily never touches the normal game's records: not the best score, not
  the lifetime totals, not the star progress of normal runs. It has its own
  results and its own events.
- The existing profile, best scores, settings and saved runs keep their
  formats. A game updated from stage 2 opens with no streak and loses nothing.

## Reminder, time check and privacy

The reminder is made on the phone itself. Nothing is sent to a server, and no
identifier is created or shared. On Android 13 and later the phone asks the
player for notification permission.

The time check is the first request the game itself makes to the internet
apart from advertisements. It asks a public time source what time it is and
sends nothing else. As with any internet request, that source sees the
phone's internet address.

The restore advertisement is handled as the existing rewarded advertisements
are, under the same consent.

The privacy policy gets a sentence for each of these. That text is shown to
the owner before it changes.

## Events (sent nowhere until 3b)

Added to the game's typed event list: Daily started, Daily finished (stars,
whether all pieces were placed, power-ups used), practice started, streak
length reached, streak broken, restore offered and its outcome, date put in
doubt, reminder answered. Counts and fixed choices only, as the list
requires.

## Decided here, by Claude, for the owner to overrule

- The Daily is split from stats (3a, 3b), Daily first.
- 33 pieces as the first length.
- New day at midnight where the player is, not one moment worldwide.
- The streak shows as a flame and a number; celebrations at 7, 30, 100.
- A try that ends early because nothing fits still counts as finished.
- Practice gives the same free kit and records nothing.
- Share is text only.
- The reminder is at 19:00, not chosen by the player, and stops after 3 days
  without opening the game.
- A puzzle is frozen once its date has come; tuning applies to later dates.
- A try belongs to its starting date, with until 03:00 to finish it.
- The starting pattern's first settings: 10 to 16 blocks, no fuse or rubble on
  the board at the start, no line more than 5 of 8 full.
- Missed days add nothing to a restored streak's number.
- The restore offer lasts until the end of the third day after the streak's
  last finished Daily, and sits on the Home card and the Daily results only.
- Advertisements alone cannot keep a streak: the gap counts from the last
  finished Daily.
- A date in doubt locks the new puzzle until one connection, and removes
  nothing.
- The Daily keeps its own records and never changes the normal game's.
- Practice tries are not saved.
- What the guard cannot stop is listed under "The guarded date".

## Left to the builder

- How the fixed deal and the second random source are stored in a run, and how
  the save format carries them. Old saved normal runs must still open.
- The pattern families and how a date picks one. The owner sees example days
  on the mock page before they are final.
- The test player's strategy, the candidate limit, and what happens if no
  candidate passes (the last candidate is used and the case is counted).
- Which public time source is asked, how often, and how long an answer is
  trusted. It must send nothing about the player and fail silently.
- How the phone's time-since-switched-on counter is read (the game already has
  its own small Android module), and how far the clock may run ahead of it
  before the date is in doubt.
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
- Streak cases, each by automated test: a first day; a normal run of days;
  one missed day and two missed days, each restored and not restored; three
  missed days; a restore after today's Daily was already finished; a restore
  with no play afterwards; the offer running out; an advertisement closed
  early, failing, or unavailable (nothing restored); an update from stage 2.
- Date guard cases, each by automated test: the clock set back; the clock set
  forward with the phone left on; forward after a restart; internet time
  behind the phone's date with results recorded ahead of it; a wrong clock
  that is then corrected; a time zone change; no connection at all for a week
  of honest play.
- A scored try survives the app being closed mid-move, and cannot be restarted.
- No advertisement button appears inside a Daily try. The only advertisement
  in the Daily is the restore offer on the Home card and the results.
- A normal run plays exactly as before: the existing rules tests are unchanged
  and pass.
- On the emulator: Home card in its three states, a full Daily, results,
  practice, the reminder question, the notification itself, the Settings
  switch, a streak broken and restored with a test advertisement, and the
  clock changed by hand in both directions.
