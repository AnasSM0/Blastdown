# Before-Testing Package, Part B (Release Materials) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the game ready to be listed for closed testing: one privacy
text with its three copies in step, store text that describes the game as it
is now, an honest release checklist, and then the new icon in every place it
shows plus the store pictures.

**Architecture:** Two stages. Stage 1 is text only (script, documents, one
screen's wording) and can reach the owner's phone as a test update. Stage 2
changes phone-level parts (icon pictures, `app.config.ts`, the hand-kept
`android/` folder), so it needs build 34 and one install; it starts only when
the planner says the owner has approved the icon picture. Pictures are made by
script from one approved master, never drawn by hand per size.

**Tech Stack:** TypeScript strict, Jest 29, Node scripts (`.cjs`) for the
privacy page, Python 3 with Pillow (`/c/python312/python.exe`, already on this
PC) for pictures. No new library in `package.json`.

**Spec:** `docs/superpowers/specs/2026-12-26-before-testing-package-design.md`
(approved by the owner on 2026-12-26), Part B. Read it first; where this plan
and the spec disagree, the spec wins. Part A is built and accepted.

## Global Constraints

- **Branch:** `feat/v2-before-testing-package`. Check
  `git branch --show-current` before every commit. No merge, no force-push, no
  test update push (`scripts/test-updates.cjs push`); the planner pushes after
  review.
- **Stage 2 waits.** Do Tasks 1 to 3, run the whole-suite check, report, and
  stop. Do not start Task 4 until the planner writes that the icon is approved
  and names the master files.
- **Nothing public.** Paste nothing into Google Play, host no page, enable no
  GitHub Pages, upload nothing. This plan only prepares files in the repository.
- **The repository is public.** Commit no personal details except the contact
  line this plan gives (the owner chose it). No budget or revenue figures.
  Stage named files only; never `git add -A`.
- **Exact wording.** Store text, privacy text, captions and checklist rows in
  this plan are approved wording or wording going to the owner for approval.
  Write them as given. If a sentence is untrue of the code, stop and tell the
  planner; do not reword it yourself.
- **No change to play.** No game rule, saved field, statistics event or
  `SENT_EVENT_NAMES` changes anywhere in this part.
- **No new dependency.** Nothing added to `package.json`. The privacy page is
  produced by our own small script.
- **Tests first** for every behaviour change, watched failing before the code
  (project rule in `AGENTS.md`). Commits are `type(scope): summary`.

## Review Focus

Things the spec implies that are easy to miss; each has a test in its task:

- A markdown construct the page script does not know (a table, a nested list)
  must stop the script with an error, never be dropped silently from the public
  page.
- `&`, `<` and `>` in the policy text must reach the page escaped.
- The page on disk must be byte-for-byte what the script produces from the
  markdown today, whatever the line endings of the checkout (compare after
  normalising `\r\n` to `\n`).
- No developer instruction ("OWNER ACTION", "Replace the", "must approve") may
  appear in the markdown, the page or the in-game screen.
- The short store description must stay within Google's 80 characters and the
  full description within 4,000.

---

## Stage 1: text (start now)

### Task 1: One privacy text, three copies in step

**Files:**

- Create: `src/config/privacyPolicy.ts`
- Create: `scripts/build-privacy-page.cjs`
- Create: `__tests__/tooling/privacyCopies.test.ts`
- Modify: `docs/PRIVACY_POLICY.md`
- Modify: `docs/privacy-policy.html` (produced by the script, not by hand)
- Modify: `app/privacy.tsx`
- Modify: `__tests__/integration/privacyFlow.test.tsx`

**Interfaces:**

- Produces: `PRIVACY_EFFECTIVE_DATE: string` exported from
  `src/config/privacyPolicy.ts`, value `"December 26, 2026"`.
- Produces: `renderPrivacyPage(markdown: string): string` exported from
  `scripts/build-privacy-page.cjs`. Run as a command it writes
  `docs/privacy-policy.html` from `docs/PRIVACY_POLICY.md`; with `--check` it
  writes nothing and exits 1 when the file on disk differs.

**The markdown changes (exact):**

1. The header block becomes:

   ```markdown
   # BlastDown Privacy Policy

   **Effective date:** December 26, 2026
   **App:** BlastDown (`com.blastdown.app`)
   **Developer:** Naxum Games

   This policy describes the Android version of BlastDown.
   ```

   The two sentences telling the developer to replace the placeholder and
   publish the policy are removed (they move to the release checklist, Task 3).

2. In "Information stored on your device", the line
   `- best score and tutorial-completion status;` becomes two lines:

   ```markdown
   - best score, tutorial-completion status and which first-use hints have been
     shown;
   - lifetime totals for normal runs, such as runs played, pieces placed and
     lines cleared;
   ```

3. "Children and target audience" becomes, whole:

   ```markdown
   ## Children and target audience

   BlastDown is made for adults and is not directed at children. It does not
   knowingly ask anyone for a name, contact details or other direct personal
   information.
   ```

4. In "Deletion and contact", the placeholder sentence becomes:

   ```markdown
   Questions or privacy requests: **Naxum Games**,
   [info@naxumsol.com](mailto:info@naxumsol.com).
   ```

5. The last paragraph becomes one sentence:
   `Material changes to this policy will update its effective date.`

Nothing else in the policy changes.

**The in-game screen (exact):** in `app/privacy.tsx` the "ON THIS DEVICE" body
becomes `BlastDown stores your active run, settings, tutorial status, best score, play totals, Daily Puzzle results and streak locally. BlastDown has no account system or cloud save.`
and the footer reads `Effective ${PRIVACY_EFFECTIVE_DATE}`.

**The page:** keep the present page's look (its `<style>` block, `<main>`
wrapper, title and footer line "© 2026 Naxum Games."). The body is the
markdown's content in order: every `## ` heading an `<h2>`, paragraphs, bullet
lists, bold, inline code and links. The old page's section numbers, summary box
and "Last updated" line go; the markdown is the one source.

- [ ] **Step 1: Write the failing tests** in
      `__tests__/tooling/privacyCopies.test.ts`:
  - `markdown states the shared effective date`: the markdown contains
    `**Effective date:** ${PRIVACY_EFFECTIVE_DATE}`.
  - `page on disk is what the script produces`:
    `renderPrivacyPage(markdown)` equals the file, both with `\r\n` normalised
    to `\n`.
  - `page has every section of the markdown`: each `## ` heading text appears
    in an `<h2>` of the page, in the same order.
  - `page states the shared effective date`.
  - `no developer instruction is public`: neither the markdown nor the page
    matches `/OWNER ACTION|Replace the|must approve|must remain consistent/`.
  - `stored-data list names the lifetime totals`: the markdown contains
    `lifetime totals for normal runs`.
  - `special characters are escaped`: `renderPrivacyPage("# T\n\nA & B < C")`
    contains `A &amp; B &lt; C`.
  - `an unknown construct stops the script`: `renderPrivacyPage` throws for a
    markdown table (`"# T\n\n| a | b |\n| - | - |\n"`).
  - In `privacyFlow.test.tsx`: the screen shows
    `Effective ${PRIVACY_EFFECTIVE_DATE}` and the text `play totals`.
- [ ] **Step 2: Run them and watch them fail.**
      Run: `npx jest __tests__/tooling/privacyCopies.test.ts __tests__/integration/privacyFlow.test.tsx`
      Expected: FAIL (module not found, then the assertions above).
- [ ] **Step 3: Add `src/config/privacyPolicy.ts`** and use it in
      `app/privacy.tsx`; change the "ON THIS DEVICE" wording.
- [ ] **Step 4: Make the five markdown changes.**
- [ ] **Step 5: Write `scripts/build-privacy-page.cjs`** and run it to produce
      the page. Run `npx prettier --check docs/privacy-policy.html`; if
      prettier would reformat the page, make the script's output already
      match prettier's form, so the file never fights the formatter.
- [ ] **Step 6: Run the tests.** Same command as Step 2. Expected: PASS.
      Also run `node scripts/build-privacy-page.cjs --check`. Expected: exit 0.
- [ ] **Step 7: Commit.**
      `git add src/config/privacyPolicy.ts scripts/build-privacy-page.cjs __tests__/tooling/privacyCopies.test.ts __tests__/integration/privacyFlow.test.tsx docs/PRIVACY_POLICY.md docs/privacy-policy.html app/privacy.tsx`
      then `git commit -m "feat(privacy): one policy text, with the page and the in-game date kept in step"`.

### Task 2: Store text

**Files:**

- Modify: `docs/PLAYSTORE_LISTING.md` (whole file replaced by the text below)
- Create: `__tests__/tooling/storeListing.test.ts`

The file's first line under the title is:
`Status: written 2026-12-26; waits for the owner's approval before it is pasted into Google Play.`

**Short description (exact, 67 characters):**

```text
Place blocks, clear lines and defuse the countdown before it blows.
```

**Full description (exact):**

```text
BlastDown is a block puzzle with a fuse. Fit shapes onto an 8×8 board, complete rows and columns to clear them, and keep the board open as your score climbs.

Some blocks carry a lit fuse and a number. Every move counts it down. Clear the block in time and it is defused. Let it reach zero and it blows, leaving rubble that you have to clear away.

A NEW PUZZLE EVERY DAY
The Daily Puzzle gives every player the same board and the same 33 pieces. Place them all, chase three stars and build your streak one day at a time. An optional daily reminder helps you keep it going.

HELP WHEN THE BOARD GETS TIGHT
• Freeze stops every fuse for your next move.
• Defuse makes the most urgent fuse safe.
• Undo takes back your last move, even a blast.
A normal run gives you one Freeze, one Defuse and one Undo without an advertisement; further uses are unlocked by an optional video advertisement. The Daily Puzzle gives you one of each, with no advertisement.

A FAIR DEAL
The pieces you are dealt never depend on your score or on advertisements. The Fair Play page in the game says exactly how dealing works.

ADVERTISEMENTS
Advertisements never interrupt a run and are never required to play.

FEATURES
• Endless runs on an 8×8 board
• Fuse blocks, blasts and rubble
• A Daily Puzzle with stars and a streak
• My Progress: your streak, a calendar of your Daily results and your lifetime totals
• Freeze, Defuse and Undo
• A hands-on tutorial you can replay at any time
• Pick up a run where you left it
• Sound, music, vibration and reduced-motion settings
• No account needed

Place carefully. Watch the number. Keep the board alive.
```

**Category and tags:** category Game, Puzzle. Tags, subject to the live Play
Console list: Block puzzle, Single player. Audience: adults.

**Held back on purpose (write this section into the file):** the word
"Offline" and the Offline tag return only after the owner has played one run
and one Daily Puzzle in aeroplane mode on a real phone (spec B3).

- [ ] **Step 1: Check every sentence against the code** before writing: the
      Daily piece count (`DAILY_VERSIONS` hand count times hand size), what
      Freeze, Defuse and Undo do and how many are free per run
      (`src/config/balance.ts`, `src/domain/powerUpLimits.ts`), the reminder,
      the Fair Play page's own promise (`src/ui/fairPlayCopy.ts`). If any
      sentence is untrue, stop and tell the planner.
- [ ] **Step 2: Write the failing test** `__tests__/tooling/storeListing.test.ts`:
      the short description (the fenced block under "## Short description") is
      at most 80 characters; the full description is at most 4,000; the file
      does not contain the word `Offline` outside its "Held back" section; the
      full description contains `33 pieces` and the number equals the current
      Daily version's hand count times hand size.
- [ ] **Step 3: Run it.** Expected: FAIL against the September file.
- [ ] **Step 4: Replace the file** with title, status line, the sections above.
- [ ] **Step 5: Run the test.** Expected: PASS.
- [ ] **Step 6: Commit.** `docs(store): listing text for the game as it is now`.

### Task 3: Release checklist

**Files:**

- Modify: `docs/PLAYSTORE_RELEASE_CHECKLIST.md`

No test; documentation only. Run `npx prettier --write` on the file.

- [ ] **Step 1: Correct what is no longer true.**
  - The first line under the title becomes
    `**Overall release classification: NOT READY. Open items are listed under "Open before closed testing".**`
  - The row "Production analytics and crash reporting": status stays
    **POST-LAUNCH** for crash reporting only; its text becomes
    `Anonymous statistics go to PostHog (EU) since stage 3b; see docs/ANALYTICS.md. Crash reporting is still not built: use Android vitals for the first release.`
  - The row "Privacy policy text accurately reflects…": evidence becomes
    `docs/PRIVACY_POLICY.md is the one source; docs/privacy-policy.html is produced from it and a test keeps the two and the in-game date in step.`
  - The closing paragraph that calls the build "READY WITH OWNER ACTIONS" is
    removed.
  - The "Allowed states" line also names **OPEN** and **DONE**.
  - The row "Public privacy-policy URL": next action becomes
    `Host the produced page on GitHub Pages after the owner's yes (row 3 of "Open before closed testing"), check it opens without sign-in, enter the address in Play Console.`
  - The row "App name, short description, full description, category/tags":
    status becomes **OWNER ACTION REQUIRED**, text
    `New text in PLAYSTORE_LISTING.md (2026-12-26) waits for the owner's approval.`
- [ ] **Step 2: Add a section "Open before closed testing (added 2026-12-26)"**
      as a table with columns Item, Owner of the item, Status, Next action,
      and these rows, all **OPEN** unless said:
  1. Store text approved by the owner (`docs/PLAYSTORE_LISTING.md`). Owner.
  2. Changed privacy text approved by the owner. Owner.
  3. Privacy page hosted at a public HTTPS address: the owner chose GitHub
     Pages on 2026-12-26; set up only after the owner has seen the final page
     and said yes. Claude, after the owner's yes.
  4. Contact line in the policy: **DONE**, the owner chose the address of the
     earlier page on 2026-12-26.
  5. Final icon picture approved. Owner.
  6. Build 34 with the new icon installed and checked on the owner's phone:
     icon on the home screen, icon in the Daily reminder, date on the privacy
     screen. Owner.
  7. Store pictures: feature banner and four screenshots approved. Owner.
  8. "Offline" in the store text: one run and one Daily Puzzle played in
     aeroplane mode on a real phone first. Owner.
  9. Real advertisement units for paid Undo and streak restore; today both
     would show as unavailable in a public build. Owner creates them in AdMob;
     Claude wires them.
  10. Google's consent form checked on a phone set to a European country.
      Owner, with Claude.
  11. Whether closed-test builds show test advertisements: decided in the
      closed-test plan. Owner.
  12. `kind = release` filter added to the four statistics charts before any
      public build. Claude.
  13. Twelve testers opted in for fourteen days in a row (Google's rule for
      this account); aim for about twenty. Owner.
  14. If any child-directed age group is ever chosen in Play Console, the
      advertisement settings, Families policy duties, consent signals, store
      declarations and the privacy policy must be reviewed first. Owner.
  15. Data Safety form reconfirmed against `docs/PLAYSTORE_DATA_SAFETY.md` at
      submission. Owner, with Claude.
- [ ] **Step 3: Commit.** `docs(release): open items before closed testing`.

### Stage 1 check

- [ ] Run `npx jest --silent`, `npx tsc --noEmit`,
      `npx eslint src app __tests__ scripts`,
      `npx prettier --check docs/PRIVACY_POLICY.md docs/privacy-policy.html docs/PLAYSTORE_LISTING.md docs/PLAYSTORE_RELEASE_CHECKLIST.md`.
      Read every output. Expected: all clean.
- [ ] `git diff 445ee83 HEAD --stat -- android app.config.ts package.json src/domain src/config/balance.ts src/config/daily.ts`
      Expected: no change.
- [ ] Push the branch (no force) and report: commit ids, test count, any
      sentence you could not confirm, and every ruling. Then stop.

---

## Stage 2: icon, build 34, store pictures (waits for the planner's go)

The owner approved the icon on 2026-12-26: variant A, "Hero cluster". The one
master is the approved picture as a whole, `.local/tmp/icon-v2/icon-v2-a.png`
(1024 x 1024, no transparency). A split into a cut-out subject and a separate
background was tried with the image tool and rejected: the tool redrew the
blocks, and only the approved drawing may ship. So every picture below is made
from the whole approved picture by scaling, padding and cropping only.

### Task 4: The icon everywhere

**Files:**

- Create: `assets/store/source/icon-approved.png` (the master, copied in unchanged)
- Create: `scripts/make-icons.py`
- Create: `assets/notification-icon.png`, `assets/store/icon-512.png`
- Modify: `assets/icon.png`, `assets/android-icon-foreground.png`,
  `assets/android-icon-background.png`, `assets/android-icon-monochrome.png`
- Modify: `app.config.ts`, `src/config/testUpdates.json`
- Modify by hand (git-ignored, kept on this PC): `android/app/build.gradle`,
  `android/app/src/main/res/values/strings.xml`, `values/colors.xml`,
  every `mipmap-*` launcher picture, new `drawable-*/notification_icon.png`,
  `android/app/src/main/AndroidManifest.xml`
- Test: `__tests__/tooling/iconFiles.test.ts`

**What `scripts/make-icons.py` writes, all from the master:**

| File                                 | Size | Content                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assets/icon.png`                    | 1024 | the approved picture exactly as approved (`icon-approved.png`), unchanged; no transparency                                                                                                                                                                                                         |
| `assets/android-icon-background.png` | 1024 | one flat colour: the average colour of the approved picture's four corners (deep navy)                                                                                                                                                                                                             |
| `assets/android-icon-foreground.png` | 1024 | no transparency: the approved picture scaled to two thirds of the width and centred, the ring around it filled by carrying the picture's own edge outward and blurring it, with a soft seam. Android shows the middle two thirds of this layer, so the launcher shows exactly the approved picture |
| `assets/android-icon-monochrome.png` | 1024 | a simple one-colour sign drawn by the script, not a cut-out of the cluster (which would read as a blob): one rounded block with the number 3 cut out of it and a short curved fuse with a spark, flat white on transparency, inside the safe middle                                                |
| `assets/notification-icon.png`       | 96   | the same sign, filling the square with a 6-pixel margin                                                                                                                                                                                                                                            |
| `assets/store/icon-512.png`          | 512  | `assets/icon.png` scaled down; no transparency                                                                                                                                                                                                                                                     |

**Settings:** in `app.config.ts`, `adaptiveIcon.backgroundColor` becomes the
same flat colour as the background picture, and the reminder plugin becomes
`["expo-notifications", { icon: "./assets/notification-icon.png", color: "<the game's amber, from src/ui/theme>" }]`.
`src/config/testUpdates.json` `runtimeVersion` becomes `test-34`.

**The hand-kept `android/` folder:** it is not regenerated; do not run
`expo prebuild`. Read
`node_modules/expo-notifications/plugin/build/withNotificationsAndroid.js` and
the Expo icon plugin under `node_modules/@expo/prebuild-config` to see exactly
which files, names, sizes and manifest entries a prebuild would write for
these settings, and write those by hand: the five launcher pictures in each
`mipmap-*` folder, `iconBackground` in `colors.xml`, the notification pictures
and colour, and the two notification `meta-data` entries. Then `versionCode 34`
in `build.gradle` and `test-34` in `strings.xml` (`expo_runtime_version`), as
`docs/TEST_PLAN.md` describes.

- [ ] **Step 1: Write the failing test** `__tests__/tooling/iconFiles.test.ts`
      (read PNG headers with Node's `fs`; no picture library): each file in
      the table exists with the stated width and height; `app.config.ts`
      no longer contains `#E6F4FE`; the config names
      `./assets/notification-icon.png`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Copy the masters in, write the script, run it.**
- [ ] **Step 4: Look at every output picture** (open each one). The number
      must read in `assets/store/icon-512.png` scaled to 48 pixels; the
      one-colour sign must read as a block with a 3 and a fuse at 24 pixels. Save a contact
      sheet to `qa-evidence/V2-BEFORE-TESTING/icon-files-sheet.png`.
- [ ] **Step 5: Change the settings and the `android/` folder.**
- [ ] **Step 6: Run the test.** Expected: PASS. Run the whole suite.
- [ ] **Step 7: Commit** the tracked files:
      `feat(icon): the approved icon in every size, and a reminder icon`.

### Task 5: Build 34 and the check on the test phone

- [ ] **Step 1: Build.** Close the emulator. Run
      `.local/tools/build-test-apk.ps1` in the background (about 12 minutes;
      `android/gradle.properties` must still say `MaxMetaspaceSize=1024m`).
      Expected: `gradle exit 0`, and `scripts/test-update-build.json` now
      says version code 34 and `test-34`.
- [ ] **Step 2: Copy the result** to
      `qa-evidence/V2-BEFORE-TESTING/BlastDown-build34-test.apk`.
- [ ] **Step 3: Install it on the emulator `BD2_FIX_001`** over the installed
      build (no uninstall: saved data must survive) and capture to
      `qa-evidence/V2-BEFORE-TESTING/`: the home screen with the new icon; the
      icon with a round mask launcher if the image offers one; the Daily
      reminder in the notification shade showing the white icon (turn the
      reminder on, then move the clock with `adb shell cmd alarm set-time`);
      the privacy screen's footer date.
- [ ] **Step 4: Commit** `scripts/test-update-build.json`:
      `chore(build): record test build 34`.

If the build fails, use superpowers:systematic-debugging and the notes in
`docs/TEST_PLAN.md`; do not change app code to get a build through.

### Task 6: Store pictures

**Files:**

- Create: `scripts/make-store-pictures.py`
- Create: `assets/store/feature-graphic.png` (1024 x 500, no transparency)
- Create: `assets/store/screenshot-1-fuse.png`, `screenshot-2-clear.png`,
  `screenshot-3-daily.png`, `screenshot-4-progress.png` (1080 x 1920, no
  transparency)
- Modify: `docs/PLAYSTORE_ASSET_CHECKLIST.md`
- Test: add to `__tests__/tooling/iconFiles.test.ts`

**Feature banner:** the approved icon picture, 500 pixels high, at the right
end; the rest filled by carrying the picture's left edge outward and blurring
it, with a soft seam; and the word `BlastDown` on the left in Lilita One (the game's
own lettering; the font file is in
`node_modules/@expo-google-fonts/lilita-one/400Regular/`), white with a dark
blue edge. Nothing else: no claims, no price words, no device frames.

**Screenshots:** each is a 1080 x 1920 picture: a night-blue band 300 pixels
high at the top carrying the caption in Lilita One, white, centred; below it
the real capture scaled to fit the rest, centred, with the phone's status bar
and navigation bar cropped away (no clock, carrier or notifications in any
store picture). Captions (exact):

1. `Clear the fuse before it blows`: a normal run with a fuse block on the
   board and its number showing.
2. `Big clears, big points`: the frame where a clear of two or more lines
   shows its praise word.
3. `A new puzzle every day`: Home, with the Daily card and the week's dots.
4. `Watch your streak grow`: My Progress.

Captures 1 and 2 are taken by you from build 34 on the emulator
(`ANDROID_AVD_HOME` set to `.local/android-avd`). Record with
`adb shell screenrecord --time-limit N /sdcard/x.mp4` and pull the frame with
`ffmpeg`; a single `screencap` is too slow to catch an effect. Reading the
screen with uiautomator fails while a fuse glows, so tap and drag by position.
In Git Bash put `MSYS_NO_PATHCONV=1` before `adb` commands that name device
paths. Captures 3 and 4 come
from the owner's own phone: the planner puts them at
`.local/tmp/store-raw/home.png` and `.local/tmp/store-raw/progress.png`. If
they are not there, make pictures 1 and 2 and the banner, and report 3 and 4
as waiting. Never draw, edit or fake what a capture shows; only crop, scale and
caption it. Keep the raw captures in `qa-evidence/V2-BEFORE-TESTING/store/raw/`.

- [ ] **Step 1: Extend the test:** each store picture that exists has its
      stated size; the banner and the 512 icon exist.
- [ ] **Step 2: Capture, write the script, run it, look at every picture.**
- [ ] **Step 3: Update `docs/PLAYSTORE_ASSET_CHECKLIST.md`:** correct the file
      names it lists and mark each asset "made, waits for the owner's
      approval" or "waiting for the owner's capture".
- [ ] **Step 4: Commit:** `feat(store): feature banner and captioned screenshots`.

### Stage 2 check

- [ ] Whole suite, type check, lint, as in the Stage 1 check.
- [ ] `git status --short` shows nothing uncommitted except the untracked
      folders that were already there.
- [ ] Push the branch (no force). Report: commit ids, test count, the build's
      path, what was and was not seen on the emulator, pictures still waiting,
      and every ruling. A contact sheet of all store pictures goes to
      `qa-evidence/V2-BEFORE-TESTING/store/sheet.png` for the planner to show
      the owner.
