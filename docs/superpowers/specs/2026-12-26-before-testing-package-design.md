# Before-testing package: design

Status: approved by the owner on 2026-12-26 ("Approve design"). Part A built,
reviewed and accepted by the owner after play on 2026-12-26 ("Feels right").
Part B built and reviewed on 2026-12-26 (build 35) and approved by the owner
on 2026-12-27 (build on the phone, store text, privacy text, banner and first
two screenshots; privacy page public). Open: screenshots 3 and 4 and the
aeroplane-mode check.

## Why

Stage 3 (Daily Puzzle, streak, reminder, anonymous statistics) is accepted. On
2026-12-26 a seven-agent review compared the game with other block puzzles and
with what their players write. Its strongest finding was not an idea: the game
is not ready to be listed. The icon is still the framework's sample picture,
the store has no pictures, and two of the three copies of the privacy text are
out of date. It also found cheap changes that fix the two complaints this
project started from, "feels flat" and "no reason to return", in a player's
first minutes.

This package is what must be true before the first closed test on Google Play.

## What the owner picked (2026-12-26)

- **The package:** the seven main items below.
- **First Daily star:** placing all 33 pieces earns it.
- **Freeze and Defuse:** one free use each per run in endless play.
- **Small extras:** close-call praise, and a gentler first run.
- **Play account:** a personal account made after November 2023, so Google's
  rule of 12 testers for 14 days applies.
- **Icon:** concept B, the countdown cluster (three blocks, one with a lit
  fuse and a 3).

## Goals, and what this is not

- A new player clears a line and saves a fuse block with their own hands in
  the first minute.
- A player who finishes the Daily Puzzle is never left with nothing.
- The end of a run shows why it ended and lets the player go again in one tap.
- What the game already saves about a player is somewhere the player can see.
- The game says in plain, exact words how pieces are dealt, and a check keeps
  that true.
- The game has its own icon, store pictures, store text and privacy text that
  all describe the game as it is today.
- Not in this package: see "Not in this package" near the end.
- A failure even if it works: any change that makes a piece depend on score,
  skill, advertisements or purchases; a saved run, record or streak that is
  lost by updating; a store picture that does not show the real game; a
  promise in the fair-play text that the code does not keep.

## Approaches

1. **Two parts, game changes first (picked).** Part A changes only the game's
   own code, so it reaches the owner's phone as a test update with no
   install. Part B changes the icon and other files that are built into the
   app, so it needs one new install. The owner plays Part A while the icon is
   still being chosen and drawn.
2. **Everything in one new install.** One hand-over instead of two, but every
   game change waits for the icon art, and one review covers too much.
3. **Release materials first.** Clears the listing blockers soonest, but the
   icon depends on the owner's pick and a redraw, and the game changes sit
   idle meanwhile.

The owner left the way of working to Claude; approach 1 is Claude's pick.

## Part A: game changes

### A1. A tutorial the player plays

Today the tutorial has six steps and only step 1 is played; the other five are
pictures. A new player never clears a line or saves a fuse block before their
first real run.

- The six steps, their order and their numbers stay. Step 2 ("Complete a row
  or column to clear it.") and step 4 ("Clear the numbered block before it
  reaches zero.") become played steps.
- **Step 2:** a board with one row missing a few cells, and one piece on the
  shelf that fills the gap. Placing it clears the row with the same burst,
  word and sound as in a real run.
- **Step 4:** a board with a fuse block showing 3 in a row with a gap, and one
  piece that fills the gap. Placing it clears the row and the fuse block, with
  the game's own "DEFUSED" word and sound. (Today's picture shows the fuse at
  1; at 1 the game would say "CLUTCH!", which is not the lesson. The picture
  and its screen-reader text change to 3.)
- In a played step the piece can be dropped only on the glowing cells.
  Anywhere else it returns to the shelf with the usual "does not fit"
  feedback. This is a rule of the tutorial screen only; the game's rules are
  not changed.
- NEXT is available in a played step once its move is made. BACK to a played
  step shows it fresh.
- SKIP stays as it is. For a first-time player, the last step's button reads
  PLAY and starts their first run. Opened again later from the menu, the
  tutorial ends where it does today.
- The tutorial's statistics events and step numbers do not change, so the
  tutorial chart in PostHog stays valid.
- Reduced motion is respected exactly as in a run.

### A2. The first Daily star

Three recorded full finishes scored 1,923, 2,130 and 2,138. The first star
needs 2,600, so each earned no star.

- From a new Daily version: **star 1 is earned by placing all 33 pieces, or by
  reaching the first score target, whichever happens.** Stars 2 and 3 stay
  score targets (2,900 and 3,300).
- `src/config/daily.ts` forbids editing a version whose date has come. So this
  is a second version with a `fromDate` in the future on the day it is pushed,
  carrying a flag for the new star rule. Days already played keep the stars
  they were given.
- A new version also changes the puzzles themselves from its date, because
  the version is part of what each puzzle is drawn from. Nobody has seen those
  puzzles yet, so nothing is lost; but the date is set at least two days after
  the update is pushed, so every phone has the update before that day comes.
- Stars are worked out in more than one place today (the saved result, the
  results screen, the goal shown during the try). All of them follow the new
  rule together.
- The star is shown as earned everywhere stars are shown, from the moment the
  last piece is placed. The Daily results screen says why: "All 33 placed".
- Nothing new is sent to statistics. `daily_finish` keeps reporting `stars`;
  the decision record notes that star counts before and after the new
  version's date are not comparable.
- Also in this item, with no change to the game: a report of what the game's
  own test player scores over 60 dates, set against 2,900 and 3,300, so the
  owner can judge stars 2 and 3 later. No target moves without the owner's
  yes.

### A3. A better ending

Today a dark layer (86%) covers the final board with RUN OVER, the score and
one button, END RUN, which leads to the results screen, where PLAY AGAIN is.
Two taps to play again, and no sign of why the run ended.

- A run ends because none of the pieces left on the shelf fits. The ending
  shows exactly that. For a short beat (about 0.7 seconds) the board stays
  fully visible, the pieces left on the shelf dim, and a label above them
  reads **NO SPACE LEFT**.
- Then a panel rises over the lower part of the screen. The board stays
  visible above it, lightly dimmed, not hidden.

```
+--------------------------------+
|                                |
|     final board, still seen    |
|                                |
+--------------------------------+
|  NO SPACE LEFT                 |
|  4,120                         |
|  NEW BEST!   (or: 1,180 short  |
|               of your best)    |
|  [        PLAY AGAIN        ]  |
|          see results           |
+--------------------------------+
```

- PLAY AGAIN starts a new run in one tap. "see results" opens the results
  screen as it is today.
- Applies to runs on the game screen. The Daily Puzzle keeps its own ending.
- Reduced motion: no beat and no rise; the panel simply appears.
- **Small fix in the same place:** a score that only equals the best reads
  "NEW BEST!" on the results screen today. NEW BEST is shown only when the old
  best is beaten, on both the new panel and the results screen. The game saves
  the new best the moment a run ends, so the old best is kept aside before
  that for this comparison.
- **Agreed now for later, not built here:** when the one rewarded continue
  arrives (money stage), its offer sits in this panel above PLAY AGAIN. No
  advertisement ever covers the lost board or follows a declined offer.

### A4. My Progress

The game already saves lifetime totals, the longest streak and each day's
Daily result. Home shows the best score, today's stars and a week of ticks;
the lifetime totals, the longest streak and every older day are shown nowhere.

- A new screen, opened from a PROGRESS button on Home.

```
MY PROGRESS
Streak 5 days        Longest 12 days

<  December 2026  >
Mo Tu We Th Fr Sa Su
    *  ** o  *** *          * = stars that day, o = started, not finished,
 ...                         blank = nothing kept for that day

IN NORMAL RUNS
Runs played 48          Pieces placed 2,310
Lines cleared 512       Fuses defused 96
Best combo x6           Best score 5,300
```

- The calendar shows the months for which results are kept, newest first, one
  month at a time. A finished day shows its stars (a finished day with no star
  shows as finished). A try that was started and ran out shows as started.
  Today is marked.
- The calendar never marks a day as "missed". The game cannot tell a missed
  day from a day before the game was installed, a day whose result was
  already dropped, or an older day covered by a streak restore. Such days are
  simply blank.
- Totals shown: runs played, pieces placed, lines cleared, fuses defused, best
  combo, best score. Explosions and rubble totals are saved but not shown;
  they count bad moments.
- The saved totals count normal runs only; the Daily Puzzle has never been
  added to them. The totals are headed with the game's own name for normal
  runs, so a player who only plays the Daily Puzzle is not told they placed
  no pieces.
- Daily results are kept for 60 days today. This rises to 400 days so the
  calendar can reach back about a year from now on. Results already dropped
  cannot come back.
- No new saved fields, and nothing new sent to statistics.
- Not solved here: these records live only on the phone. A reinstall loses
  them. See "Not in this package".

### A5. The fair-play promise

Players of other block puzzles widely suspect that pieces are chosen to make
them lose or watch advertisements. This game deals by chance, and says so.

- A short **Fair play** screen, opened from Settings, with this text:

  > Every piece is drawn by chance. The draw never looks at your score, how
  > well you have played, the advertisements you have or have not watched, or
  > anything you have bought.
  >
  > In a normal run, these fixed rules apply to every player:
  >
  > - The first two hands are small and medium pieces.
  > - A hand carries at most one fuse piece at first. From move 31 a second
  >   one can appear by chance, and from move 81 a hand carries up to two.
  >   Only pieces of three or more cells carry a fuse.
  > - If none of the pieces in a new hand can fit the board, the game draws
  >   that hand again, up to 20 times, to give you a move.
  > - In your very first run only, the first two hands carry no fuse. That is
  >   the one thing the draw knows about you.
  >
  > The Daily Puzzle is set by its date alone. Every player gets the same
  > board and the same pieces in the same order, however they play.

- The normal-run rules and the Daily Puzzle are described apart because they
  differ: the Daily Puzzle uses every piece size from its first hand, has its
  own fuse rule, and never redraws a hand to fit the board.
- The one exception is named in the text itself. The dealing code is told a
  single yes or no, "this is the player's very first run", fixed when the run
  starts (A7). It is told nothing else about the player.
- Before this text ships, the builder reads the dealing code and confirms
  every line. A line that is not exactly true is corrected in the text, never
  in the dealing, and reported.
- **A check that keeps it true:** an automated test deals hands twice from the
  same starting point and the same first-run mark, with score, lifetime
  totals, advertisement counts and purchase state all different, and requires
  identical hands. A second test fails if the dealing code is ever handed
  anything about the player other than that one mark.
- One line of the same promise goes into the store text (Part B).

### A6. One free Freeze and one free Defuse per run

Today, in endless play, every Freeze and every Defuse costs an advertisement.
Undo already has one free use.

- Each run gives one free Freeze and one free Defuse. After that, uses cost an
  advertisement as today.
- The totals per run do not change: Freeze stays at 3 uses (1 free, 2 by
  advertisement), Defuse at 2 (1 free, 1 by advertisement). So a run is no
  easier or harder than today at its limit; only the first use is free.
- The buttons show free and paid uses the way the Undo button does.
- A run saved before the update opens and continues correctly after it.
- The Daily Puzzle is untouched: its free kit stays as it is.

### A7. A gentler first run

- In a player's very first run only, the first two hands carry no fuse piece.
  From the third hand the normal schedule applies.
- "Very first run" is fixed when the run starts and saved with it, so closing
  and reopening the game mid-run changes nothing.
- The rule is stated in the fair-play text (A5). It does not look at how the
  player is doing. The dealing code receives only the yes or no; where that
  answer comes from (no run ever finished on this phone) stays outside it.

### A8. Close-call praise: already in the game

Checked while writing this design: a fuse block cleared with one move left
already gets its own word ("CLUTCH!"), a short hold, its own sound and its own
vibration. Nothing to build. One small mismatch is fixed: when two fuse blocks
are cleared together and one was at its last move, the animated word says
"CLUTCH!" but the plain word used with reduced motion says "DOUBLE DEFUSE".
Both will say "CLUTCH!".

## Part B: release materials

### B1. The icon

- Of three concepts seen at phone size on 2026-12-26, the owner picked B, the
  countdown cluster: three glossy blocks in an L, the top one amber with a lit
  fuse and a white 3. The concept pictures are in `.local/tmp/icon-concepts/`
  (not tracked). The pick is redrawn larger and sharper, filling more of the
  picture, and the owner approves the final picture before it goes into the
  app.
- From the final picture: the main icon (1024), the Android adaptive icon
  (front layer with the subject inside the safe middle, night-blue back
  layer, one-colour layer for themed icons), a white one-colour notification
  icon for the Daily reminder, and the 512 picture for the store.
- The sample background colour left in the icon settings is replaced.
- The hand-kept `android/` folder gets the new pictures in every size. This
  needs a new build (version code 34) and one install on the owner's phone.

### B2. Store pictures

- One feature banner (1024 x 500) in the icon's style.
- Four screenshots of the real game: a run with a fuse block on the board, a
  big clear with its word, the Daily Puzzle card with the week's dots, and My
  Progress. A short caption on each. Google requires the real game, so these
  are captured from the running game, never drawn.
- Kept under `assets/store/`.

### B3. Store text

`docs/PLAYSTORE_LISTING.md` describes the game as it was in September.

- Add: the Daily Puzzle and streak, Undo, My Progress, the one free Freeze and
  Defuse per run, and one line of the fair-play promise.
- "Offline" stays in the text only after a run and a Daily Puzzle have been
  played in aeroplane mode on a real phone.
- The sentence about advertisements is written so that it stays true through
  the money stage: advertisements never interrupt a run.
- Google's text rules are followed: no ranking claims, no testimonials, no
  price talk, no repeated keywords.
- The full new text is written out for the owner to approve before it is
  pasted into Google Play.

### B4. One privacy text, three copies in step

`docs/PRIVACY_POLICY.md` is current. The page meant for hosting
(`docs/privacy-policy.html`) is dated September and says there are no
statistics. The privacy screen in the game still shows a September date.

- The markdown file is the one source. The hosting page is produced from it,
  and the in-game date comes from one shared value.
- Two corrections to the markdown file itself. Its list of what is kept on
  the phone leaves out the lifetime totals, which My Progress now shows; they
  are added. And its opening lines are instructions to the developer, which
  must not be copied into the public page; they move to the release checklist.
  The changed policy text is shown to the owner for approval, as in stage 3b.
- A test fails when the three copies show different dates, or when the hosting
  page lacks a section the markdown has.
- Two things only the owner can supply, listed as release blockers and not
  invented: the contact address to print in the policy, and where the page is
  hosted. As far as could be checked, the page is not hosted anywhere today.

### B5. Release checklist

`docs/PLAYSTORE_RELEASE_CHECKLIST.md` gains, as open items with an owner:

- Real advertisement units for paid Undo and streak restore (today they would
  show as unavailable in a public build).
- The consent form checked on a phone set to a European country.
- Whether closed-test builds show test advertisements (decided at the closed
  test plan).
- The `kind = release` filter on the four statistics charts.
- The contact address, the hosted privacy page, and the 12 testers.

## What the 12-tester rule means

Google will not open public release for this account until at least 12 testers
have stayed opted in to a closed test for 14 days in a row. There are no
testers yet. Finding them is the longest wait between here and a public
release, and it can start while this package is being built. The plan for
finding them belongs to the closed-test stage; aiming for about 20 leaves room
for people who drop out. Paying a tester service would be spending and needs
the owner's yes.

## Not in this package

- A level mode ("Fuse Puzzles"), a defused block that helps the player, daily
  goals, monthly marks: after testers, from their numbers.
- The rewarded continue, advertisements between runs, Remove Ads, and the
  written advertisement rules: the money stage.
- Crash reporting and a speed check on the weaker phones.
- Keeping records and streaks across a reinstall.
- A rating request, a trailer, spoken voice.
- Any change to stars 2 and 3.
- Merging to `master`, and turning updates on for public builds.

## Claude's calls, for the owner to overrule

- Days already played keep their stars; the new star rule starts with a new
  Daily version.
- Free Freeze and Defuse come out of the existing totals per run (3 and 2)
  and do not add to them.
- Explosions and rubble totals are not shown on My Progress.
- Daily results are kept for 400 days instead of 60.
- The tutorial keeps six steps; only steps 2 and 4 become played.
- Fair play gets its own screen under Settings.
- The fair-play text names the gentler first run as the one thing the draw
  knows about a player, instead of promising it knows nothing.
- My Progress never marks a day as missed, and heads its totals as normal
  runs only.
- No new statistics events anywhere in this package.

## Left to the builder

- How a played tutorial step is set up from a prepared board, shelf and fuse.
- The exact pictures, motion and timings of the ending panel and My Progress,
  within the game's present look and its motion rules.
- How the saved run carries its free uses and its first-run mark, and how an
  older saved run is read.
- How the hosting page is produced from the markdown file.
- How the screenshots are captured.

## Checks before this is called done

- The test suite, the type check and the lint pass.
- A saved run, the saved records and the saved Daily results from build 33
  open correctly after the update.
- The dealing tests in A5 pass, and the pinned deals of earlier tests are
  unchanged for every run that is not a first run.
- Part A is played on the owner's phone through a test update. Part B is
  checked on the owner's phone after the new install: icon on the home
  screen, icon in the reminder, and the privacy screen's date.
