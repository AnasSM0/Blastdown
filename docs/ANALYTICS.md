# Analytics

BlastDown's analytics are **privacy-conscious by construction**. Every event is
a closed, typed shape (`src/services/analytics/types.ts`): a `name` literal plus
a small, fixed set of **aggregate** properties. There is deliberately nowhere to
attach free text, a device identifier, precise location, or raw game/board
state — the type system is the first line of the privacy contract.

## Architecture

- **`AnalyticsService`** (`src/services/analytics/types.ts`) — the seam every
  screen and hook talks to. `track(event)` is fire-and-forget and must never
  throw. Screens/components never call a vendor SDK directly.
- **`NoopAnalyticsService`** — the default (no provider mounted) and the safe
  offline fallback: it drops events and never touches the network, so gameplay
  is unaffected whether analytics is wired or not.
- **`createMemoryAnalyticsService`** — records events for tests, with
  `byName` / `count` / `reset` helpers. `throwOnTrack` proves a failing backend
  can't crash gameplay.
- **`AnalyticsServiceProvider` + `useAnalytics`** — DI provider and hook. The
  hook wraps `track` in a guard (swallows any thrown error) and defaults to
  no-op when no provider is mounted.
- **`StatisticsProvider`** (`src/state/StatisticsProvider.tsx`) — in the root
  layout; puts the statistics service behind the seam and holds the player's
  choice. See "What leaves the phone".
- **`useGameAnalytics`** — derives turn-scoped gameplay events **once per turn**
  from the domain event stream (same dedup key as `useGameAudio`), so a remount
  or re-render can't re-log a placement.
- **`AnalyticsSessionTracker`** — a null component in the root layout that owns
  the app/session lifecycle events.

## Event taxonomy

Properties are numbers, booleans, or **enumerated ids** only (`setting` from
the settings keys). No free text.

| Event                            | Properties                                                                                                                 | When                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `app_open`                       | —                                                                                                                          | App tree mounts                                                  |
| `session_start`                  | —                                                                                                                          | Foreground session begins                                        |
| `session_end`                    | `durationMs`                                                                                                               | App backgrounded / tree unmounts                                 |
| `tutorial_start`                 | —                                                                                                                          | Tutorial route entered                                           |
| `tutorial_step`                  | `step`                                                                                                                     | Advancing to a new step (not the first)                          |
| `tutorial_complete`              | —                                                                                                                          | Tutorial finished                                                |
| `tutorial_skip`                  | `step`                                                                                                                     | Skipped, at which step                                           |
| `run_start`                      | —                                                                                                                          | Play / Play Again                                                |
| `piece_selected`                 | —                                                                                                                          | A tray piece is selected                                         |
| `piece_placed`                   | `turn`, `combo`                                                                                                            | A placement resolves (per turn)                                  |
| `piece_rejected`                 | —                                                                                                                          | An invalid placement attempt                                     |
| `line_clear`                     | `lineCount`, `combo`                                                                                                       | Lines cleared this turn                                          |
| `piece_defused`                  | `bonus`                                                                                                                    | A timed piece defused by a clear                                 |
| `explosion`                      | —                                                                                                                          | A timed piece exploded                                           |
| `rubble_cleared`                 | `cellCount`                                                                                                                | Rubble removed                                                   |
| `freeze_offer` / `freeze_result` | `result` on result                                                                                                         | Freeze ad requested / resolved                                   |
| `defuse_offer` / `defuse_result` | `result` on result                                                                                                         | Defuse ad requested / resolved                                   |
| `undo_offer` / `undo_result`     | `result` on result                                                                                                         | Undo ad requested / resolved; the free Undo is not logged        |
| `continue_offer`                 | —                                                                                                                          | A run-end panel appears with CONTINUE on it (once per panel)     |
| `continue_result`                | `result`                                                                                                                   | The continue advertisement resolved                              |
| `between_runs_ad`                | —                                                                                                                          | An advertisement between runs was shown                          |
| `run_end`                        | `score`, `turn`, `bestCombo`, `linesCleared`, `piecesPlaced`, `piecesDefused`, `explosions`, `rubbleCleared`, `durationMs` | Run settled (once)                                               |
| `results_view`                   | —                                                                                                                          | Results screen shown (once)                                      |
| `settings_changed`               | `setting`, `value` (0/1)                                                                                                   | A settings toggle changes                                        |
| `daily_start`                    | `verified` (false when no candidate passed the test player)                                                                | A scored Daily try starts                                        |
| `daily_finish`                   | `score`, `stars`, `allPlaced`, `freezeUsed`, `defuseUsed`, `undoUsed`                                                      | A scored Daily try is recorded (once)                            |
| `daily_practice_start`           | —                                                                                                                          | A Daily practice try starts                                      |
| `daily_try_expired`              | —                                                                                                                          | An unfinished try closed after 03:00                             |
| `streak_milestone`               | `days` (7, 30 or 100)                                                                                                      | The streak reaches a milestone                                   |
| `streak_broken`                  | `days`, `missedDays`                                                                                                       | A Daily finished after missed days                               |
| `daily_date_doubt`               | —                                                                                                                          | The Daily's date is in doubt (once/launch)                       |
| `streak_restore_offer`           | —                                                                                                                          | A streak restore offer is first seen (once per offer per launch) |
| `streak_restore_result`          | `outcome` (`earned` / `closed` / `unavailable` / `failed`)                                                                 | The streak restore ad resolved                                   |
| `reminder_answer`                | `answer` (`on` / `off` / `denied`)                                                                                         | The player answers the reminder question or changes it           |

Reward `result` ∈ `earned` / `closed` / `unavailable` / `failed`
(`rewardOutcome` maps the ad service's `error` → `failed`).

A Daily try never logs `run_start` or `run_end`, and never settles into the
profile; its gameplay events (`piece_placed`, clears, power-ups) still log as in
a normal run.

## What leaves the phone

A small, closed part of these events goes to PostHog as anonymous statistics
(design: `docs/superpowers/specs/2026-12-25-v2-stage-3b-statistics-design.md`).
The list is `SENT_FIELDS` in `src/domain/statistics/sentEvents.ts`: an event, or
a field of an event, that is not in it cannot be sent. **Changing that list
changes what the privacy policy promises, so it is the owner's decision.** A
test fails when a new event is neither sent nor named as not sent.

**Sent:** `session_end`, the `tutorial_*` events, `run_start`, `run_end`, the
Freeze, Defuse and Undo offers and results, `continue_offer`, `continue_result`,
`between_runs_ad`, the `daily_*` and `streak_*` events,
`reminder_answer`, `settings_changed`, and `day_active`, which the statistics
service records itself, once for each calendar date the game is used.

**Not sent:** `piece_selected`, `piece_placed`, `piece_rejected`, `line_clear`,
`piece_defused`, `explosion`, `rubble_cleared`, `app_open`, `session_start`,
`results_view`.

**On every sent event**, beside its own fields above:

| Fact         | Meaning                                                                    |
| ------------ | -------------------------------------------------------------------------- |
| `dayN`       | Days since this phone first opened the game; 61 for anything above 60      |
| `cohortWeek` | ISO week of that first open, as `2026-W52`; `older` once `dayN` is past 60 |
| `build`      | The installed build number                                                 |
| `kind`       | `test` or `release`                                                        |
| `timestamp`  | When the event happened                                                    |

Streak lengths above 100 are sent as 101, and `missedDays` above 60 as 61. No device, install, account or
advertising number is sent, nor the phone's model, Android version, language or
country.

What PostHog's request format needs besides (Capture v1,
`src/services/statistics/postHogRequest.ts`):

- `uuid` and `distinct_id`: one random id for that single event, forgotten once
  it is sent. No two events share one.
- `options.process_person_profile: false` and `$geoip_disable: true`: make no
  person profile, work out no place.
- Headers: the public project key, a random id for that one request, when it was
  sent, `PostHog-Attempt: 1`, and `blastdown/<build>` as the sender's name.
  Setting `User-Agent` also replaces the phone's own. No cookies.

**How it is sent.** `createStatisticsService`
(`src/services/statistics/StatisticsService.ts`) keeps waiting events in
`blastdown/statistics/v1`: at most 200, none older than 7 days. It sends them in
one request when a session starts or ends and when 20 are waiting; a request
that fails is tried again at the next of those moments, unless PostHog says it
never will be accepted (400, 402, 413, 415): those events are dropped. A `session_end` is held
for 30 seconds: a shorter break, such as a rewarded advertisement, does not end
the session, and the lengths are added up. Limits and timings are in
`src/config/statistics.ts`.

**Nothing is recorded or sent** by development builds, on iOS, or while
`projectKey` is null. The player turns it off with "Share anonymous statistics"
on the Privacy & Ad Choices screen: that empties the waiting list at once, and
nothing is sent to say so. The choice and the first-open date stay on the phone.

## Deduplication and safety

- **One logical action → one event.** Turn-scoped events are keyed on the turn
  counter (`useGameAnalytics`); UI moments (select/reject) are logged
  imperatively at the single call site.
- **Reward callbacks never double-log.** `*_result` is logged from the promise
  resolution, never inside the earn callback.
- **Terminal events log once.** `run_end` and `results_view` are folded into the
  same once-per-run / once-per-mount guards as settlement, so restart, Back,
  remount, and restore can't duplicate them.
- **Analytics failures never affect gameplay.** `useAnalytics().track` swallows
  errors; the Noop service drops safely offline.

## Not in this phase

Crash reporting, purchase statistics, and statistics on iOS.

Bolts, Themes/economy and Double Bolts are excluded and therefore have no
current analytics events or required properties. The continue and the
advertisement between runs (stage 4a) have the events above; Remove Ads has
none yet (stage 4a-2).
