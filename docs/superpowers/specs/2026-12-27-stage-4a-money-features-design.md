# Stage 4a: money features (design)

**Status:** approved by the owner on 2026-12-27 ("Approve design"), after a
fresh reviewer read it against the code. Not built yet.

## Why

The owner chose the money model in the first discovery round: optional reward
advertisements, one advertisement to continue a run, capped advertisements
between runs, and a one-time Remove Ads purchase. The approved roadmap placed
the last three after the small public launch. On 2026-12-27 the owner moved
them ahead of the closed test ("Build money features first"), so that testers
judge the game as it will launch.

## The owner's picks (2026-12-27, as chosen)

- What the continue does: "Blast open space (Recommended)".
- How often advertisements appear between runs: "Standard".
- What Remove Ads gives: "No ads between runs (Recommended)".
- Payments profile in Play Console: "No, not yet".
- Advertisements in test and closed-test builds: "Google's sample ads
  (Recommended)".

## Goals

1. A player whose run has ended may watch one advertisement, once per run, and
   keep playing.
2. An advertisement appears between normal runs at the chosen "Standard" pace.
3. One purchase removes the advertisements between runs for good.
4. Test builds show Google's sample advertisements through the real
   advertisement system, so the owner can feel the pace before any tester does.

## Not in this stage

- Coins, bundles, subscriptions, a second product, or any other purchase.
- Real advertisement units. They are switched on only in the public build,
  which needs the owner's yes.
- The closed test itself: testers, the feedback form, the fourteen days
  (stage 4b). The build type for Google Play is made here, in 4a-2, because a
  purchase can only be tried in a version that comes from Google Play.
- Any change to the Daily Puzzle. It keeps its free kit, shows no
  advertisement, offers no continue.
- iPhone.

## What would make this a failure

- An advertisement that appears during a run without the player asking.
- A run made harder, or a deal changed, because of advertisements or purchases.
- A buyer of Remove Ads who still sees an advertisement between runs, or loses
  the purchase after reinstalling.
- A player who watches the continue advertisement and whose run ends again at
  once.

## Standing promises that stay true

- No advertisement during a run unless the player asks for one. The continue
  is asked for; the advertisements between runs come after a run has ended.
- Deals are never made harder because of the board, the score, advertisements
  or purchases. Nothing here touches which pieces are dealt.
- The streak never asks for payment.
- The store sentence "Advertisements never interrupt a run and are never
  required to play." stays true.

## Approaches considered

**The continue.** Three ways were put to the owner: blast open space; clear
rubble and fuses; three new small pieces. The owner picked the blast. Clearing
only rubble and fuses can leave too little room. New small pieces change the
deal for players who watch advertisements, which bends a standing promise.

**Advertisements between runs.** Gentle, Standard and Heavy were put to the
owner; the owner picked Standard. Claude had recommended Gentle to protect the
come-back rate; the pace is one number pair in the settings and can be changed
after the closed test without a rebuild of the rules.

**Remove Ads.** Removing only the advertisements between runs, or removing
those and also granting every reward without watching. The owner picked the
first: the second gives buyers an easier game and a streak that cannot break.

**Showing advertisements in test builds.** Keep the stand-in that grants the
reward at once, or run Google's real advertisement system with Google's sample
units. The owner picked the sample units: only they show what an advertisement
between runs feels like, and only they exercise the consent form.

## Design

### 1. Continue a run

- When a normal run ends because none of the three pieces fits, the existing
  run-end panel gains one button above PLAY AGAIN: **CONTINUE**, with the line
  "Watch an ad to blast open space". PLAY AGAIN and "see results" stay as they
  are. The offer waits; there is no countdown.
- One continue per run. After it is used, the next run-end panel has no
  CONTINUE. The saved run already has a field for this.
- The advertisement is loaded when the player taps CONTINUE (earlier only once
  the consent answer is known). If none can be loaded, the button turns into
  the same "no ad right now" line the game already uses. Closing the
  advertisement early grants nothing and returns to the same panel. While the
  advertisement is still being looked for, PLAY AGAIN and "see results" work:
  either gives the request up and leaves at once, and an advertisement that
  comes later is never shown and grants nothing (retest, 2027-01-01).
- After the advertisement is earned, the blast clears the two fullest rows and
  the two fullest columns. Fullness is counted once, on the board as it stood
  when the run ended, and rubble counts as filled. A tie goes to the row
  nearer the top and the column nearer the left. If none of the three pieces
  fits afterwards, the next fullest row and the next fullest column from that
  same ranking are cleared too, and so on until at least one piece fits.
- The blast gives no points, does not count as lines cleared, does not raise
  the combo, and does not count in My Progress. A fuse piece that is partly
  inside the blast is treated exactly as a line clear treats it today; nothing
  explodes because of the blast. Fuses elsewhere keep their counts. The three
  pieces in hand stay the same.
- The score, the stars and the best score carry on as one run. The run is
  counted once, when it finally ends, with its final score and totals; "new
  best" is judged against the best from before the run.
- Undo cannot step back across a continue.
- Closing the game while the run-end panel is open ends the run, as today; the
  offer is not kept for the next start.
- The blast uses the existing big clear effect and sound; nothing new is
  recorded or drawn.
- The saved run remembers that the continue was used, so closing and reopening
  the game cannot give a second one.
- The Daily Puzzle never shows the offer.

### 2. Advertisements between runs

- Only after a normal run has ended, at the moment the player leaves it: on
  PLAY AGAIN (before the new run starts) or on going Home, whether from the
  run-end panel or from the results screen. Opening the results screen is not
  leaving. Never during a run, never after a Daily Puzzle, never at game
  start.
- Also when the player gives up a normal run that counts (owner, 2027-01-01:
  "Count restarted runs"): Pause then Restart, or NEW GAME on Home confirming
  the loss of a saved run. It shows after the player has confirmed and before
  the new run starts, by the same path as PLAY AGAIN, never while a run is
  being played. Pause then Home keeps the run and is not giving up. A Daily
  try, a practice try and the tutorial never count.
- Pace "Standard" (Claude's reading of the owner's pick; the numbers live in
  the settings file): none after a player's very first finished run; then
  after the second, fourth, sixth finished run and so on; and never within two
  minutes of the previous full-screen advertisement. A reward advertisement,
  the continue included, counts as that previous advertisement only when it
  was watched to the end and its reward earned; one closed early changes
  nothing, so the advertisement between runs still shows when due (owner,
  2027-01-01: "Only watched ads count"). Its two minutes start when the reward
  is earned, and start again when it closes, so a game that dies in between
  keeps them.
- A finished run is one that ended because no piece fitted. A continued run
  counts once. A run given up after at least one minute of play counts as a
  finished run, with the same first-run grace; one given up sooner counts for
  nothing. Play is measured from the run's start to its last move, by the
  run's own saved times. The count and the time of the last advertisement are kept on
  the device in their own saved fields, so restarting the game does not reset
  the pace. If the phone's clock has gone backwards, the two minutes count as
  passed.
- If an advertisement is due but none is ready, or the two minutes have not
  passed, the game moves on at once and the advertisement stays due for the
  next time the player leaves a finished run. The game never waits for one.
- The pace never looks at the board, the score or how the run went.
- A player who owns Remove Ads never sees one, and the game does not load one.

### 3. Remove Ads

- One product, bought once, kept forever, tied to the player's Google account.
  Price about $3.99, set by the owner in Play Console.
- Where: a row in Settings, **Remove ads between runs**, with the price taken
  from Google Play; and one quiet line under the results buttons after an
  advertisement between runs has been shown.
- It removes the advertisements between runs. The optional reward
  advertisements (extra Freeze, Defuse, Undo, the continue, streak restore)
  stay, because the player chooses those. The Settings row says so in one
  line before the purchase.
- The game asks Google Play at each start what the account owns, so the
  purchase comes back after a reinstall or on a new phone without a button. A
  **Restore purchase** row in Settings does the same on request.
- The answer is remembered on the device, so the game works offline. Only a
  clear "not owned" answer from Google Play takes the purchase away (a
  refund, for example); a failed or missing answer keeps what was remembered.
- Buying is only possible in a version installed from Google Play. In
  hand-installed test builds the row says so, and a test-only switch lets the
  owner see the game with Remove Ads on.
- Before this can be sold the owner sets up a payments profile in Play Console
  and creates the product there. If Google does not offer a payments profile in
  the owner's country, Remove Ads cannot be sold; parts 1, 2 and 4 are built
  regardless and the owner decides then whether advertisements between runs
  launch without it.

### 4. Sample advertisements in test builds

- Hand-installed test builds stop using the stand-in and run Google's real
  advertisement system with Google's published sample units, for every
  placement: Freeze, Defuse, Undo, streak restore, the continue, and between
  runs.
- Development on the computer and the automated tests keep the stand-in.
- Real units stay limited to the public build, exactly as today, and the
  sample units never enter a public build.
- The reviewer found that this needs no phone-level change, so it can reach
  build 35 over the air. Not yet proven: that Google's consent form works
  under the sample app identity. The builder tries that first, on the test
  phone, before anything else is built on it.

### 5. Consent form

- Today Google's consent form is asked for only when the first reward
  advertisement is loaded. With advertisements between runs it is also asked
  for when the player leaves their first finished run (PLAY AGAIN or Home),
  before the next thing starts, so it never interrupts the tutorial or a run.
  A reward advertisement asked for earlier still asks first, as today.
- No advertisement between runs is loaded before the consent answer is known.
- Settings keeps its existing row to reopen the privacy choices.

### 6. Statistics (needs the owner's yes as a data change)

Three new anonymous events, with no identifier, like all the others:

- continue offered, with the answer (watched, declined, no ad available);
- advertisement between runs shown;
- Remove Ads bought.

No amounts, no prices, no purchase tokens.

### 7. Words that change (each needs the owner's approval before use)

- Privacy policy: purchases are handled by Google Play; the game keeps only
  the fact that Remove Ads is owned; advertisements between runs are named.
  New effective date; the public page is republished.
- Store text: one sentence on the continue, one on the optional purchase. Play
  Console is set to "Contains ads" and "In-app purchases".
- `docs/PRD.md`, `docs/MONETIZATION.md`, `docs/GAME_RULES.md`,
  `docs/ANALYTICS.md`, `docs/PLAYSTORE_DATA_SAFETY.md` and the scope lines in
  `AGENTS.md` are brought in line.

## Constraints

- A purchase library must be downloaded (one new package). Claude names the
  package and version in the build plan and asks the owner before it is added.
- A new package of that kind changes the phone-level part of the game, so
  part 3 needs a new build number. Parts 1, 2, 4 and 5 are built and reviewed
  first and, if they need no phone-level change, reach build 35 over the air.
- A real purchase can only be tried from Google Play's internal testing track,
  with the owner's account marked as a licence tester. Uploading there needs
  the owner's yes. The hand-installed build must be removed first; the owner
  has accepted that the saved data on that phone starts from zero.
- Saved data stays compatible: new saved fields are optional and old saves
  load unchanged.
- The rules stay pure and seeded: the blast is a function of the board and the
  hand, with no randomness.

## Order of building

1. **4a-1:** the continue, advertisements between runs, sample advertisements
   in test builds, the consent timing, the three statistics events. Review,
   then to the owner's phone.
2. **4a-2:** Remove Ads, after the owner's yes to the package and once the
   payments profile exists; and the build type for Google Play (signed for
   Play, Google's sample advertisement units, statistics marked as a closed
   test, no updates over the air). Review, then the internal testing track.
3. The changed words, for the owner's approval, before stage 4b.

## Left to the builder

File layout, names, the exact wording of small labels within the copy rules,
and test structure. The look reuses existing buttons and panels; no new art.

## Not decided here

- Whether advertisements between runs launch if Remove Ads cannot be sold.
- Real advertisement units and their creation in AdMob (before public launch).
