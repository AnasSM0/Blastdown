# Stage 3b, basic anonymous statistics: design

Status: approved by the owner on 2026-12-25, with its privacy text. The owner
then made the PostHog project in the EU region and confirmed that it discards
IP addresses. Built and reviewed on 2026-12-26, and accepted by the owner the same day after real events from the owner's phone were checked in PostHog (see `docs/DECISIONS.md`).

## Why

The owner's bar for success is players who stay: about 30% back the day after
their first day and about 10% back a week later. Today the game cannot tell.
It has a typed list of events that is sent nowhere. Stage 3b sends a small,
anonymous part of that list so these questions have answers:

1. Do players come back on day 1 and day 7?
2. Where do new players stop (tutorial, first run)?
3. Is the Daily Puzzle played, and do streaks hold?
4. Are the advertisement offers used?

## What the owner picked

- **Provider:** PostHog, on its servers in the European Union. Free up to
  1 million events a month, no card, and it stops counting at the limit
  instead of charging.
- **No number at all:** no install or device number, not even a random one.
- **On, with an off switch:** statistics are on from the start, explained in
  the privacy policy, with a switch in the game to turn them off.

## Goals, and what this is not

- Totals, never people. Nothing sent can be tied to a person, an account or a
  device.
- The game plays exactly the same with statistics on, off, or the network
  down.
- Free at the sizes of a closed test and a first launch.
- Not in this stage: crash reporting, purchase statistics, tests of two
  versions against each other, following one player's path, statistics on iOS,
  any advertising use of the data.
- A failure even if it works: statistics that slow a move, lose a run, or send
  something the privacy policy does not name.

## Approaches considered

1. **Our own small sender, speaking to PostHog over plain web requests
   (picked).** The game sends exactly the fields listed in this document and
   nothing else. No new library, so it reaches test phones by push.
2. **PostHog's ready-made library.** Less code, but it creates and stores an
   install number and adds phone details by itself. That is the opposite of
   "no number at all".
3. **Other providers.** Aptabase, Google Analytics and a counter of our own
   were offered and not picked: too small a free limit, an install number and a
   consent question, and the most upkeep, in that order.

## How coming back is measured without a number

The game counts for itself. On its first open it writes down that day's date,
in the game's own saved data. From then on it knows "this is day 0, day 1, day 7 since
first open" and the week of that first open.

Once on each day the game is opened, it records one event, `day_active`, with
two facts: the day number and the first-open week. The come-back rate for a
week's new players is then simple division: day-1 events over day-0 events for
that week. No event says which phone it came from.

- Day numbers above 60 are sent as 61 and the first-open week is then sent as
  `older`, so a long-time player does not stand out. Streak lengths above 100
  are sent as 101 for the same reason.
- `day_active` is checked whenever an event is recorded and whenever the game
  comes back to the front, so a game left open past midnight still counts the
  new day. It is recorded at most once for a calendar date and only for a day
  number higher than the last one recorded; a clock set back records nothing
  and never gives a negative day.
- An install that already existed before this version starts counting from the
  first open of this version.
- Android's own backup can carry the game's saved data to a reinstall or a new
  phone. The day count then carries on, which is right: it is the same player.
- The phone's own date is used. A player who changes the clock only blurs their
  own counts.

## What is sent

Every event carries the same five facts and nothing else beside its own
fields: the day number, the first-open week (as `2026-W52`), the build number,
whether it is a test build or a release, and the time the event happened.

Sent:

| Group        | Events                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------- |
| Coming back  | `day_active` (new)                                                                                                   |
| Sessions     | `session_end` with its length                                                                                        |
| New players  | `tutorial_start`, `tutorial_step`, `tutorial_complete`, `tutorial_skip`                                              |
| Normal runs  | `run_start`, `run_end` with its totals                                                                               |
| Power-ups    | `freeze_offer`, `freeze_result`, `defuse_offer`, `defuse_result`, `undo_offer`, `undo_result` (the Undo pair is new) |
| Daily        | `daily_start`, `daily_finish`, `daily_practice_start`, `daily_try_expired`, `daily_date_doubt`                       |
| Streak       | `streak_milestone`, `streak_broken`, `streak_restore_offer`, `streak_restore_result`                                 |
| Player's own | `reminder_answer`, `settings_changed`                                                                                |

Not sent, though the game still notes them for its own use: every single move
(`piece_selected`, `piece_placed`, `piece_rejected`, `line_clear`,
`piece_defused`, `explosion`, `rubble_cleared`), `app_open`, `session_start`
and `results_view`. `run_end` already carries the totals, and leaving the
per-move events out keeps a player-day at about 20 to 30 events.

Never sent: a name, an email, an account, an advertising or device number, the
phone model, the Android version, the language, the country, a location, or
any text a player typed. The list of events is closed in code: an event that is
not on the list cannot be sent.

### What the provider sees anyway

Any request over the internet shows the sender's IP address to the server that
receives it. The PostHog project is set to throw that address away and not to
work out a place from it, and each event is marked so that no person profile is
made. PostHog needs some identifier on every event; the game makes a fresh
random one for each single event, keeps it only while that event waits to be
sent (so a request tried twice is not counted twice), and then forgets it. Two
events never share one, so they cannot be tied together by it.

## How sending works

- Events wait in a small list saved on the phone, at most 200, oldest dropped
  first, none kept longer than 7 days. Playing offline loses nothing within
  those limits.
- They are sent together in one request when a session starts, when it ends,
  and when 20 are waiting. A request that fails is tried again at the next of
  those moments. Nothing waits on it and nothing is shown.
- Events recorded before the game has read the switch and the first-open date
  are held in memory and then kept or dropped; nothing is sent before the
  switch is known.
- A break shorter than 30 seconds (value in configuration) does not end a
  session. Without this a rewarded advertisement, which sends the game to the
  background, would cut every session in two.
- Development builds send nothing. Test builds and release builds send to the
  same PostHog project, marked apart, so the owner's own play can be left out
  of the charts.
- The project key sits in the game's configuration. It can only add events,
  cannot read anything, and is the kind of key PostHog expects to be public.

## The switch

The Privacy & Ad Choices screen gains a section, "Anonymous statistics", with a
switch that is on by default and two lines of text:

> Helps us see what works: how often the game is played, how runs end, which
> features are used. No name, account, advertising ID or device number is
> sent.

Turning it off stops recording at once and empties the waiting list. Nothing
is sent to say that it was turned off or on again; this switch is not one of
the `settings_changed` settings. The choice is kept on the phone.

The same screen's text is brought up to date in short form: one line each for
the statistics, the Daily's time check and the reminder. The full wording
lives in the privacy policy.

## Size and cost

About 20 to 30 events a player-day means the free million covers roughly 1,100
to 1,600 players a day. PostHog stops counting at the limit and does not
charge. Before the game nears 1,000 players a day the owner chooses between
sending fewer events and a paid plan. No money is spent in this stage.

## Honest limits

- Totals only. "Of the players who finished the tutorial, how many played a
  Daily" cannot be answered.
- In a very small group, such as a closed test with one new player in a week,
  that player's events can be told apart by their first-open week. It still
  says nothing about who they are.
- Players who turn the switch off, and installs that never go online, are not
  counted.
- `run_end` is also recorded when a part-played run is replaced by a new one,
  with nothing to tell it from a run that ended by itself. `tutorial_start`
  also counts replays from Settings; day 0 separates most of them.
- `undo_offer` and `undo_result` cover only the Undo that asks for an
  advertisement, as with Freeze and Defuse. The free Undo is not counted.
- Anyone who reads the public key from the game could send false events. The
  numbers are for judging the game, not for paying anyone.
- Whether "on, with an off switch" meets every country's rules is a legal
  question. No number is stored for statistics and nothing sent identifies a
  device, which is the strongest position short of asking first. Claude is not
  a lawyer.

## Privacy text for approval

These are drafts. The public policy and the Play Store data form change only
when the owner says yes.

**New section, "Anonymous statistics":**

> BlastDown sends anonymous usage statistics to PostHog, an analytics service
> that stores them in the European Union. They are counts of what happens in
> the game: that the game was opened, how many days after it was first opened
> and in which week that was, how long a session lasted, how a run or a Daily
> Puzzle ended with its score and totals, how long a Daily streak is, whether
> the tutorial was finished, whether an optional advertisement offer was used,
> and which settings were changed. Each count carries the time it happened and
> the game's build number. BlastDown does not send a name, an account, an
> advertising ID, a device identifier, the device model, a location or any
> text you enter, and it does not give an installation a number of its own.
> Your IP address reaches PostHog as part of the request, as with any internet
> request; PostHog is set to discard it. The statistics are used only to
> improve the game. You can turn them off at any time under Privacy & Ad
> Choices.

**Three sentences already waiting from stage 3a:**

> To confirm today's date for the Daily Puzzle, the game asks a Google server
> for the current time. This request contains no information about you or your
> play.

> If you turn on the Daily reminder, the game schedules a notification on your
> device. No reminder data leaves your device.

> If you choose to restore a Daily streak, the game shows a rewarded
> advertisement from Google AdMob, under the same terms as other
> advertisements in the game.

**Also to bring up to date:** the list of what is stored on the device (Daily
results and streak, the reminder choice, the first-open date, the statistics
choice), the "Third-party service" section (PostHog beside Google), and the
Play Store data form (App activity, app interactions: collected, not shared,
for analytics, optional because of the switch).

## What the owner does

1. Sign up at PostHog, choosing the EU region. Free, no card.
2. In the project's settings, turn on the option to discard client IP data.
3. Give Claude the project key (it starts with `phc_`).

Charts for the four questions are set up after the first events arrive, in the
owner's PostHog account, with the owner signed in.

## Decided here by Claude, for the owner to overrule

- Per-move events are not sent.
- No country, phone model or Android version, although they would help
  judging markets and slow phones. The Play Console already shows installs by
  country.
- Test builds send too, marked apart.
- Turning the switch off sends nothing, so the number of players who turn it
  off is not known.
- The switch lives on the Privacy & Ad Choices screen, not in Settings.
- A break under 30 seconds does not end a session.
- The setting named in `settings_changed` becomes a closed list in code. Today
  it is typed as any text, which the promise of a closed list does not allow.
- Long-time players and long streaks are capped as described above.

## Left to the builder

The exact PostHog address and field names, confirmed against PostHog's current
documentation; how the waiting list is stored beside the game's other saved
data; the wording of test names. Any change to what is sent is not the
builder's to make.

## Proof wanted before the owner is told it works

- Tests: only listed events leave; every sent event has exactly the allowed
  fields; the day count across midnight, with the game left open, with the clock set
  back, and with saved data restored; the caps at 61 and 101; no session cut by
  a 20-second break; the 200 and 7-day limits; the switch empties the list; a failing
  network never throws.
- On the emulator, with the requests captured: the contents of real requests
  match this document field for field.
- In PostHog: a stored event shows no IP address, no place and no person
  profile.
- The game opens and plays the same with the network off.
