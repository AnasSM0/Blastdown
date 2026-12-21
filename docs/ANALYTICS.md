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
  no-op when no provider is mounted. A real vendor adapter (production phase)
  implements `AnalyticsService`, queues events, and drops safely when the SDK or
  network is unavailable; the app never awaits it.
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

Daily events (`daily_*`, `streak_*`) are typed and logged like every other
event, so they reach no outside service until the stage 3b analytics work sends
them anywhere. A Daily try never logs `run_start` or `run_end`, and never
settles into the profile; its gameplay events (`piece_placed`, clears,
power-ups) still log as in a normal run.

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

Production analytics/crash SDK wiring, ad-unit ids, and consent UI are the
next phase (6B / production ads). The seam and taxonomy are ready for that
adapter to drop in behind `AnalyticsService`.

Bolts, Themes/economy, Double Bolts, rewarded Revive, and interstitials are
excluded from V1 and therefore have no current analytics events or required
properties.
