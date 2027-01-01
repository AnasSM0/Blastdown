# Monetization

The PRD is authoritative. BlastDown uses optional rewarded advertising for
Freeze, Defuse, Undo, the streak restore and the continue, and paced
advertisements between runs (stage 4a, owner 2026-12-27). Core gameplay remains
available offline and no reward is required to complete or restart a run.

## Approved placements

- `rewarded_freeze`
- `rewarded_defuse`
- `rewarded_undo` — the paid Undo after the free one
- `rewarded_streak_restore` — restores a Daily streak broken by one or two
  missed days (approved: owner, 2026-12-21)
- `rewarded_continue` — CONTINUE on the run-end panel of a normal run, once per
  run (`docs/GAME_RULES.md`, "Continue")
- The advertisement between runs (an interstitial), described below

Bolts, Double Bolts and repair-blast offers stay excluded. They must not appear
in the placement catalog, production UI, analytics event requirements, or
persistence/settlement behavior. Remove Ads (one-time purchase, removes only the
advertisements between runs) is approved and follows in stage 4a-2.

## Advertisements between runs

Never during a run, never around a Daily Puzzle, never before the first
finished run. The pace ("Standard", `src/config/ads.ts`, kept in the profile by
`src/domain/adPace.ts`):

- A finished run is a normal run that ended because no piece fitted; a
  continued run counts once. A normal run the player gives up (Pause then
  Restart, or NEW GAME on Home over a saved run) after at least one minute of
  play counts as one too (`GIVEN_UP_RUN_MIN_PLAY_MS`; owner, 2027-01-01);
  under a minute it counts for nothing. Play runs from the run's start to its
  last move.
- The first is due after the second finished run, then after every second
  finished run.
- None within two minutes of the previous full-screen advertisement; a reward
  advertisement counts only when it was watched to the end (its reward
  earned). One closed early changes nothing (owner, 2027-01-01).
- Shown only when the player leaves a finished run: PLAY AGAIN on the run-end
  panel, PLAY AGAIN or HOME on the results screen; or gives up a run that
  counts: after confirming Restart (pause menu) or NEW GAME (Home), before the
  new run starts. Not when the results open, not from Pause then Home (the run
  is kept), never while a run is being played. A given-up run ended by game
  over (Restart during its ending) is counted as before but shows none.
- Google's consent form is asked the first time the player leaves a finished
  run, never at start and never during a run; once shown, it waits for the
  player's answer. Leaving waits at most two seconds for Google's consent
  information, and only once a session: after that it never waits for it.
- A reward advertisement starts loading as soon as the button that costs one
  can be seen, never asking the form and only once Google's consent answer
  already allows it: CONTINUE as the run ends, RESTORE STREAK when it is
  offered, Freeze, Defuse and Undo once their next use costs one. One closed
  early is followed by the next load. So a tap usually shows it straight away.
- If an advertisement between runs never reports that it closed, it counts as
  closed three seconds after the game is back in front.
- One that is not loaded is skipped and stays due; the player is never held.
  So it is loaded ahead: at start once a run has finished, when a finished
  run is left, and in each normal run at its start and again a minute into
  play, never asking the form (retest, 2027-01-01).
- Sound and music pause while it is on screen.

## Reward contract

For each approved placement:

1. Explain the reward before the player requests the ad.
2. Flush the newest active-run snapshot before native ad UI opens.
3. Grant nothing on close, unavailable, error, or background interruption.
4. Apply the domain action only after an earned callback.
5. Apply it at most once per request.
6. Return safely to the same run on every non-earned outcome.

The ad network determines whether a reward was earned. The pure game domain
determines whether and how the approved action applies.

## Consent, privacy, and production configuration

Production release requires approved consent handling, a published privacy
policy, correct audience classification, Play Data Safety declarations, and
production advertisement identifiers. Development and automated tests use the
mock adapter. Production native builds use `GoogleMobileAdsService` with the
real unit ids below; `preview` (test) builds on a phone use the same service
with Google's sample unit ids, so testers see Google's test advertisements.
Sample ids never reach a production bundle (`metro.config.js` swaps them out,
and `__tests__/tooling/adMobProductionConfig.test.ts` checks it). All requests
ask for non-personalized advertisements.

### EAS production environment

Configure these Android values in the EAS `production` environment with
**sensitive** visibility. They are client identifiers embedded in the app, not
server credentials; EAS must be able to resolve them while evaluating the
dynamic app config locally.

| Variable                                        | Requirement                            | Missing behavior                                           |
| ----------------------------------------------- | -------------------------------------- | ---------------------------------------------------------- |
| `ADMOB_ANDROID_APP_ID`                          | Mandatory for Android production build | Config fails before upload; Google test IDs are rejected   |
| `ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID`         | Required to serve Freeze ads           | Freeze ad request returns `unavailable`; no reward         |
| `ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID`         | Required to serve Defuse ads           | Defuse ad request returns `unavailable`; no reward         |
| `ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID`       | Required to serve Continue ads         | CONTINUE shows "no ad"; the run ends as before             |
| `ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID`           | Required to serve paid Undo ads        | The paid Undo returns `unavailable`; the free one works    |
| `ADMOB_ANDROID_REWARDED_STREAK_RESTORE_UNIT_ID` | Required to serve streak restore ads   | The restore returns `unavailable`; the streak stays broken |
| `ADMOB_ANDROID_INTERSTITIAL_UNIT_ID`            | Required to serve ads between runs     | No advertisement between runs; play goes on                |

Every unit is optional for the build itself, but a production config names
every missing unit in one warning on stderr when it is evaluated (playtest
finding F3, 2027-01-01). The code reads all six; the units themselves still
have to be created in AdMob and set in the EAS `production` environment.

`EXPO_PUBLIC_APP_ENV` must be `development`, `preview` or `production` (unset
means `development`); any other value stops the config (playtest finding F2).
A release bundle for Android or iOS that is neither `production` nor `preview`
gets no advertisements at all; the stand-in service that grants every reward is
used only in development bundles (`__DEV__`) and on other platforms (tests).

Future iOS production uses the equivalent `ADMOB_IOS_APP_ID`,
`ADMOB_IOS_REWARDED_FREEZE_UNIT_ID`, `ADMOB_IOS_REWARDED_DEFUSE_UNIT_ID`,
`ADMOB_IOS_REWARDED_CONTINUE_UNIT_ID`, `ADMOB_IOS_REWARDED_UNDO_UNIT_ID`,
`ADMOB_IOS_REWARDED_STREAK_RESTORE_UNIT_ID` and `ADMOB_IOS_INTERSTITIAL_UNIT_ID`.
Android generation does not read or require those iOS values. Production never
falls back to Google's sample App IDs or unit IDs.

## Governance

Codex is the sole engineering agent. Any proposal to add a placement or ad
format changes product scope, service interfaces, analytics, and QA obligations;
it must be surfaced explicitly and approved in the PRD before implementation.
