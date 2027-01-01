# Test Plan

Governed by the current product-document hierarchy in `AGENTS.md`. No task is
complete until its applicable commands pass. Codex owns implementation,
integration, and verification across all test layers.

## Required verification commands

```bash
npm run typecheck
npm run lint
npm run test
npm run test:coverage
npm run format:check
npx expo-doctor
```

## Unit tests (`__tests__/domain/`)

Required coverage once the domain engine exists (Phase 1–2):

- Valid placement, out-of-bounds placement, overlap prevention
- Row clearing, column clearing, simultaneous row+column clearing
- Rubble clearing
- Timer assignment; new piece not decrementing immediately; existing timer
  decrement
- Freeze behavior
- Partial piece clear; full piece defuse; saving a timer at one
- Single explosion; multiple simultaneous explosions; adjacent-rubble cap;
  deterministic explosion cells
- Defuse power-up; dormant legacy recovery helpers where retained
- Hand refill
- Seeded sequence reproducibility
- Game-over detection
- Score calculation; combo reset
- Persistence migration

## Component tests (`__tests__/components/`)

Required areas: piece selection, placement preview, invalid-placement
feedback, timer-badge state, rewarded-action loading state, canonical game-over
state, results screen, settings persistence, and absence of excluded V1 UI.

Phase 0 seeds this layer with `__tests__/components/HomeScreen.test.tsx`,
which renders the real home screen and asserts the logo and Play affordance
exist. Note for RNTL v14+: `render()` is `async` — always `await render(...)`
before using the returned queries.

## Integration tests (`__tests__/integration/`)

Required scenarios: complete a normal row; defuse a timer at one; allow a
timer to explode; clear rubble after an explosion; freeze timers for two
placements; defuse the lowest timer; reach game over; resume a saved run;
finalize to Results; restart without stale state; preserve deprecated stored
fields without exposing legacy routes or monetization.

## Manual device matrix (pre-release)

Small Android screen; medium Android screen; low-memory Android device or
emulator; current Android version; one older supported Android version;
offline mode; slow network; ad unavailable; ad closed; ad error; app
backgrounded during an ad; app backgrounded during a run.

## Test builds that update over the air

Test builds (`EXPO_PUBLIC_APP_ENV=preview`) ask Expo's update service for a
newer version when they open, on the `test` channel. Development and production
builds do not. Settings shows the build number and, for a pushed version, its
date, time and note. Design:
`docs/superpowers/specs/2026-12-23-test-updates-design.md`.

**To push a reviewed change:** commit it, then run

```
node scripts/test-updates.cjs push
```

The commit's summary becomes the note; `--note "..."` gives another. The script
stops on uncommitted changes, compares the phone-level parts with the installed
build, exports the game as a test version, publishes it, and then asks the
server for it the way a phone does. It takes no channel: `test` is the only one.

A phone waits at most 4 seconds for a new version when the game opens. A slower
download finishes behind the game and shows at the next open.

**When a new file is needed instead:** the script refuses if any phone-level
part differs from the installed build: a library with Android code, a
permission, the candy-stage module's Android code, the app icon or launch
screen, the app configuration, or anything in `android/`. Then:

1. Raise `versionCode` in `android/app/build.gradle`.
2. Give the build a new `runtimeVersion` in `src/config/testUpdates.json` and
   the same value in `android/app/src/main/res/values/strings.xml`
   (`expo_runtime_version`). The build script refuses to reuse the old one.
3. Run the build script `.local/tools/build-test-apk.ps1`, install the file by
   hand, and commit `scripts/test-update-build.json`, which the build rewrites.

**A build must not reuse an older embedded update.** Gradle treats the embedded
update it made for an earlier build
(`android/app/build/generated/assets/createReleaseUpdatesResources/app.manifest`)
as up to date, so a new build can carry the old build's update id and asset
list. Installed over a phone that has taken a pushed update, such a build cannot
launch its own update and starts in expo-updates' fallback: Settings then says
"Updated" instead of "As installed, no update yet". Builds 34 and the first 35
did this. The build script now deletes that folder (and the merged assets) before
Gradle runs. After a build, check that the embedded update id in the APK's
`assets/app.manifest` differs from the previous build's.

`android/` is git-ignored and kept by hand, so its update settings are written
there by hand too. A production build must be made from a fresh prebuild with
the production environment, never from this folder: it is set up as a test build.

## The Google Play closed-test build and its own update channel

The closed test on Google Play runs a build of its own, made in Expo's cloud,
on an update channel of its own (`closed`, runtime version `play-36`, in
`src/config/closedTestUpdates.json`), so nothing reaches its testers until it
is pushed there. It is otherwise a test build: `EXPO_PUBLIC_APP_ENV=preview`,
Google's sample advertisements, statistics marked as test. It is chosen by
`BLASTDOWN_UPDATE_TRACK=closed`, which only a test build accepts.

Play takes only files signed with the upload key kept at Expo, so this build is
made by Expo's build service from the `closed-test` profile in `eas.json` (an
app bundle, its own build numbers). That service makes `android/` afresh from
`app.config.ts`; what the hand-kept folder adds (Gradle's memory setting) comes
from `plugins/withGradleMetaspace.js`, used by the closed track only.

**To make the build:** set Expo's build counter so the next build is the one
wanted (`eas build:version:set --platform android --profile closed-test`), then
from a clean, committed tree run

```
node scripts/test-updates.cjs closed-build
```

It checks the tree and prints the cloud build it would start; `--run` starts
it. When the build has finished, from the same commit, record it:

```
node scripts/test-updates.cjs closed-record --version-code 36 --commit <the commit>
```

and commit `scripts/closed-test-build.json`. It holds the build's version code,
runtime version, commit and phone-level parts: Expo's fingerprint under the
closed-test environment (libraries, the candy-stage module, the configuration).
The hand-kept `android/` folder is not part of it: the cloud never sees it.
The file is uploaded to Play by hand; there is no submit profile.

**To push to the closed channel:**

```
node scripts/test-updates.cjs push --track closed
```

The same guards as a `test` push: a clean tree, a one-line note of 1 to 120
characters, the runtime version and parts equal to the recorded closed-test
build, and a check of what Expo hands out afterwards. A push without `--track`
still goes to `test` only, and no command sends one export to both channels.
A pushed version shows in Settings as for the owner's test build: the build
number, then its date, time and note.

## Phase 0 status

- `npm run test` currently runs one passing component test
  (`HomeScreen.test.tsx`) that exercises the Jest + `jest-expo` +
  React Native Testing Library pipeline end to end.
- `__tests__/domain/` and `__tests__/integration/` are scaffolded empty
  (tracked via `.gitkeep`) and will be populated starting Phase 1, alongside
  the domain engine they test.
