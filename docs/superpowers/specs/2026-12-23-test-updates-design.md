# Test updates over the air: design

Status: approach picked by the owner on 2026-12-23. Technical calls below are
Claude's.

## Why

Every change so far has meant a new file to install by hand. The owner wants a
reviewed change to reach the phone by itself, the way a store update does.

## What the owner picked

- **Method:** Expo's update service now; Play Store testing joins at the
  closed-test stage as already planned. This pick is also the owner's yes to
  downloading the free `expo-updates` library and to test builds contacting
  Expo's servers when they start.
- **Pick-up:** the launch screen waits a short time for a new version, then
  opens it. One open is enough.
- **Push rule:** once a change is built, tested and reviewed, Claude pushes it
  to the test channel without asking each time, and says what changed. Test
  builds only. A public release still needs the owner's yes every time.
- A Play Console developer account exists and is ready to use.

## Approaches considered

1. **Expo's update service (picked).** One last hand install. After that a
   push reaches the phone the next time the game opens. Free up to 1,000
   players a month with no automatic charge above that. Cannot carry a change
   to the phone-level parts of the app (a new permission, a new library, the
   candy-stage module); those still need a new file.
2. **Play Store internal testing.** Carries every kind of change, but an
   update shows after minutes to hours, the present test app would have to be
   removed once (saved data lost), and each build must be uploaded to Google.
   Right for the closed test, slow for day-to-day work.
3. **A phone cable or wireless link from this PC.** No outside service, but
   only works while the phone is near the PC with developer settings on.

## How it works

- Only **test builds** (`EXPO_PUBLIC_APP_ENV=preview`) check for updates.
  Development builds do not, and **production builds do not**: whether a public
  release should use over-the-air updates is a later owner decision, and it
  would need a sentence in the privacy policy.
- Test builds listen to one channel, named `test`. Nothing else is ever
  published.
- At launch the game asks Expo for a newer version and waits at most 4 seconds
  (value in configuration). If the download finishes in time the new version
  opens; if not, the version already on the phone opens and the new one is used
  at the next open. With no internet the game opens at once on what it has.
- If a pushed version fails to start, the library goes back to the last one
  that worked.
- **Settings shows which version is running**: the build number, and for a
  pushed version its date, time and a short note. Without this there is no way
  to tell whether an update arrived.

### Never send an update the installed app cannot run

A pushed version contains only the game's script, pictures and sounds. If it
expects a phone-level part that the installed app does not have, it would
crash. Two guards, both required:

1. **Runtime version.** Every build carries a runtime version, and an update is
   delivered only to builds with the same one. It changes whenever a
   phone-level part changes.
2. **Push guard.** The push script compares the project's phone-level
   fingerprint with the one recorded when the installed test build was made,
   and refuses to publish when they differ. The answer then is a new build to
   install, with a new runtime version, and Claude tells the owner so.

### Pushing

One script, kept beside the build script, does the whole push: it refuses a
tree with uncommitted changes, runs the push guard, sets the same environment
the test build uses (so the pushed version keeps test advertisements and the
preview behaviour), publishes to the `test` channel with the commit's summary
as the note, and prints what was published. It cannot publish to any other
channel.

## Not included

- Updates for public release builds.
- Signing of updates with a key of our own. Expo's delivery over HTTPS is
  accepted for test builds.
- Play Store internal testing (closed-test stage).

## Honest limits

- A phone-level change still needs a file installed by hand. So far that has
  been about one build in six.
- A large update on a slow connection may take longer than the wait, and then
  shows at the second open.
- The pushed game files are stored on Expo's servers. The source is already
  public on GitHub.
- When a test build starts, Expo receives the app's identifier, its runtime
  version and a random number for the installation. Nothing about the player
  or their play.

## Build steps

All work on `feat/v2-stage-3-daily-puzzle`, so that the first build with
updates is also the stage 3 build the owner is waiting to play.

1. Add `expo-updates` at the version Expo 57 asks for, and configure it in
   `app.config.ts` as above: on for the preview environment only, the `test`
   channel, check at launch, the launch wait from `src/config/`. Follow the
   Expo 57 documentation for the exact option names and for how a build that
   is not made by Expo's build service is told its channel. Mirror what
   prebuild would write into the git-ignored `android/` folder by hand, as for
   the permissions.
2. Runtime version and push guard as above. Choose between Expo's fingerprint
   policy and a hand-kept version string with a recorded fingerprint, whichever
   is reliable with a hand-kept `android/` folder; record the choice and why.
   Test: the guard refuses when the fingerprint differs and passes when it
   matches.
3. The version line in Settings, with tests: build without a pushed version,
   build running a pushed version, and updates turned off.
4. The push script and a short section in `docs/TEST_PLAN.md` or the nearest
   fitting document on how a push is made and when a new file is needed
   instead.
5. Build 33, installed on the emulator over build 32 with saved data kept.
6. Prove it on the emulator, with captures:
   - a pushed version arrives within one open, and Settings shows it;
   - with the network off the game opens without the wait and without a fault;
   - a second push replaces the first;
   - the push guard refuses after a deliberate phone-level change (then undo
     the change);
   - a production-environment configuration has updates off.
7. Permission list of build 33 compared with build 32. Anything new that the
   game does not use is blocked.
