# BlastDown 1.0.0 Google Play Release Checklist

**Overall release classification: NOT READY. Open items are listed under "Open before closed testing".**

Allowed states are **PASS**, **OWNER ACTION REQUIRED**, **BLOCKED**,
**POST-LAUNCH**, **OPEN**, and **DONE**. Update this file with Console links and
test evidence as the owner completes the submission.

## Open before closed testing (added 2026-12-26)

| Item                                                                  | Owner of the item                                | Status   | Next action                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------- | ------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store text approved by the owner (`docs/PLAYSTORE_LISTING.md`)        | Owner                                            | **DONE** | Approved by the owner on 2026-12-27; pasted into Google Play in the closed-testing step                                                                                                                                                                             |
| Changed privacy text approved by the owner                            | Owner                                            | **DONE** | Approved by the owner on 2026-12-27                                                                                                                                                                                                                                 |
| Privacy page hosted at a public HTTPS address                         | Claude, after the owner's yes                    | **DONE** | Live since 2026-12-27 at https://anassm0.github.io/Blastdown/privacy-policy.html (branch `gh-pages`, which holds only the page). Whenever `docs/PRIVACY_POLICY.md` changes, the produced page must be put on that branch again                                      |
| Contact line in the policy                                            | Owner                                            | **DONE** | The owner chose the address of the earlier page on 2026-12-26                                                                                                                                                                                                       |
| Final icon picture approved                                           | Owner                                            | **DONE** | The owner picked variant A, "Hero cluster", on 2026-12-26; it is in the game since build 35                                                                                                                                                                         |
| Build 35 with the new icon installed and checked on the owner's phone | Owner                                            | **DONE** | Installed over build 33 on 2026-12-27; the owner reports the icon, the build number and the kept streak, best score and progress as all good                                                                                                                        |
| Store pictures: feature banner and four screenshots approved          | Owner                                            | **OPEN** | Banner, 512 icon and screenshots 1 and 2 approved by the owner on 2026-12-27. Screenshots 3 and 4 wait for the owner's Home and My Progress captures, then need the owner's approval                                                                                |
| "Offline" in the store text                                           | Owner                                            | **OPEN** | One run and one Daily Puzzle played in aeroplane mode on a real phone first                                                                                                                                                                                         |
| Real advertisement units for paid Undo and streak restore             | Owner creates them in AdMob; Claude wires them   | **OPEN** | Wired 2027-01-01: the code reads both units and a production config warns when one is missing. Still open: the owner creates them in AdMob and sets them in EAS `production`; until then both show as unavailable                                                   |
| Google's consent form checked on a phone set to a European country    | Owner, with Claude                               | **OPEN** | Check the form on a phone set to a European country                                                                                                                                                                                                                 |
| Whether closed-test builds show test advertisements                   | Owner                                            | **DONE** | Decided 2026-12-27: the closed test uses Google's sample advertisements (a `preview` build, profile `closed-test`), so it earns nothing                                                                                                                             |
| Closed-test build and its own update channel                          | Owner builds; Claude set it up                   | **OPEN** | Set up 2027-01-01 (channel `closed`, runtime `play-36`, `docs/TEST_PLAN.md`); the cloud build, its record and upload to Play are still to do                                                                                                                        |
| `kind = release` filter added to the four statistics charts           | Claude                                           | **OPEN** | Add the filter before any public build                                                                                                                                                                                                                              |
| Twelve testers opted in for fourteen days in a row                    | Owner                                            | **OPEN** | Google's rule for this account; aim for about twenty                                                                                                                                                                                                                |
| Child-directed age group in Play Console                              | Owner                                            | **OPEN** | If any child-directed age group is ever chosen, the advertisement settings, Families policy duties, consent signals, store declarations and the privacy policy must be reviewed first                                                                               |
| Data Safety form reconfirmed against `docs/PLAYSTORE_DATA_SAFETY.md`  | Owner, with Claude                               | **OPEN** | Reconfirm at submission                                                                                                                                                                                                                                             |
| Payments profile set up in Play Console (needed to sell Remove Ads)   | Owner                                            | **OPEN** | Play Console, Payments profile page. The business location cannot be changed later, and the link between the profile and the developer account is permanent. If Google does not offer it in the owner's country, Remove Ads cannot be sold                          |
| Money features built and accepted (stage 4a)                          | Claude plans and reviews; builder session builds | **OPEN** | Design approved 2026-12-27: `docs/superpowers/specs/2026-12-27-stage-4a-money-features-design.md`. Stage 4a-1 (continue, advertisements between runs) built and reviewed 2026-12-27, waits for the owner's play; stage 4a-2 (Remove Ads, Play build type) not built |
| Changed privacy and store words for the money features approved       | Owner                                            | **DONE** | Approved by the owner on 2027-01-01 and applied; public page republished                                                                                                                                                                                            |

## Engineering qualification

| Item                                                                                               | Status                    | Evidence / next action                                                                                                                                       |
| -------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Production Android environment values exist and match AdMob formats                                | **PASS**                  | Validated without exposing complete identifiers                                                                                                              |
| Production uses real ad identifiers; development uses Google's official test configuration         | **PASS**                  | Dynamic config and service tests                                                                                                                             |
| Missing production rewarded units fail closed; reward is exactly once                              | **PASS**                  | Service and reward-flow tests                                                                                                                                |
| Version 1.0.0 signed AAB built by EAS production profile                                           | **PASS**                  | Record final build ID, version code, SHA-256, and URL in release report                                                                                      |
| Package, SDK levels, portrait mode, ABIs, permissions, debug/dev absence inspected from actual AAB | **PASS**                  | Artifact qualification report; target SDK must be at least 36                                                                                                |
| Raw AAB and packaged contributors measured                                                         | **PASS**                  | Artifact size analysis; Play download/installed estimates require Play or bundletool                                                                         |
| Automated quality gate and clean production export                                                 | **PASS**                  | Typecheck, lint, formatting, two Jest runs, coverage, audit, diff check, Graphify                                                                            |
| Physical test of exact Play-delivered version                                                      | **OWNER ACTION REQUIRED** | Execute every manual row in `V1_RELEASE_SMOKE_TEST.md` from the internal track                                                                               |
| Production analytics and crash reporting                                                           | **POST-LAUNCH**           | Anonymous statistics go to PostHog (EU) since stage 3b; see docs/ANALYTICS.md. Crash reporting is still not built: use Android vitals for the first release. |

## Policy and Console readiness

| Item                                                                     | Status                    | Evidence / next action                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Privacy policy text accurately reflects local data and Google Mobile Ads | **PASS**                  | docs/PRIVACY_POLICY.md is the one source; docs/privacy-policy.html is produced from it and a test keeps the two and the in-game date in step.                  |
| Public privacy-policy URL                                                | **OWNER ACTION REQUIRED** | The page is live at https://anassm0.github.io/Blastdown/privacy-policy.html and opens without sign-in (checked 2026-12-27). Enter the address in Play Console. |
| Data Safety worksheet                                                    | **PASS**                  | `PLAYSTORE_DATA_SAFETY.md`; reconfirm against live SDK Index/form wording                                                                                      |
| Contains-ads, app-access, Advertising ID, and other declarations         | **PASS**                  | Recommended answers in `PLAY_CONSOLE_DECLARATIONS.md`                                                                                                          |
| Intended target audience                                                 | **OWNER ACTION REQUIRED** | Owner approves actual age groups; do not automatically select child-directed groups                                                                            |
| Content rating                                                           | **OWNER ACTION REQUIRED** | Complete IARC questionnaire from actual app/ads and accept resulting rating                                                                                    |
| AdMob Privacy & messaging                                                | **OWNER ACTION REQUIRED** | Publish/review applicable EEA/UK/Switzerland and US-state messages, ad partners, consent settings, and app association                                         |
| App-ads.txt / seller information where applicable                        | **OWNER ACTION REQUIRED** | Complete AdMob/Play account-level requirements shown for this publisher                                                                                        |
| Production-access eligibility                                            | **OWNER ACTION REQUIRED** | Account/test requirements cannot be determined from repository; follow live Console path                                                                       |

## Store presentation

| Item                                                         | Status                    | Evidence / next action                                                                                                     |
| ------------------------------------------------------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| App name, short description, full description, category/tags | **OWNER ACTION REQUIRED** | Text in PLAYSTORE_LISTING.md approved by the owner on 2026-12-27; paste it into Play Console and choose category and tags. |
| Dedicated 512×512 Play icon                                  | **OWNER ACTION REQUIRED** | `assets/store/icon-512.png`, approved by the owner on 2026-12-27; upload it in Play Console.                               |
| 1024×500 feature graphic                                     | **OWNER ACTION REQUIRED** | Create and review final marketing artwork                                                                                  |
| Phone screenshots from release build                         | **OWNER ACTION REQUIRED** | Capture from exact internal-track build; recommended sequence in asset checklist                                           |
| Launcher/adaptive icon and splash source assets              | **PASS**                  | Present and configured; physical visual inspection remains part of smoke test                                              |

## Rollout

| Item                                                 | Status                    | Evidence / next action                                                                                                                         |
| ---------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Internal-test upload and automated Play checks       | **OWNER ACTION REQUIRED** | Upload exact qualified AAB; resolve Console errors and review every warning                                                                    |
| Internal tester smoke sign-off                       | **OWNER ACTION REQUIRED** | Attach completed device matrix and rewarded-ad/consent evidence                                                                                |
| Closed/production release submission                 | **OWNER ACTION REQUIRED** | Choose the path allowed by the account and submit only after preceding owner actions                                                           |
| Crash/ANR, ad-fill, consent, and review monitoring   | **POST-LAUNCH**           | Use Android vitals and Play Console crash/ANR reporting initially; monitor AdMob after staged release and evaluate third-party telemetry later |
| Store-listing/asset experiments and low-value polish | **POST-LAUNCH**           | Must not delay a compliant, stable release                                                                                                     |

## Exact Play Console order

1. Create or select **BlastDown** in Play Console and verify package ownership.
2. Complete the Main store listing with approved text and final assets.
3. Publish the HTTPS Privacy Policy and enter its URL.
4. Complete App access: all functionality is available without special access.
5. Declare that the app contains ads.
6. Complete the content-rating questionnaire.
7. Approve and declare the intended target audience.
8. Complete Data Safety from the audited worksheet.
9. Complete remaining App Content declarations, including Advertising ID and
   any live-console forms applicable to the account.
10. Upload the exact SHA-verified production AAB to Internal testing.
11. Resolve all automated Play errors; review every warning against the AAB.
12. Distribute to internal testers.
13. Run and record the full physical release smoke test on the delivered build.
14. Promote through closed testing or production according to the account's
    eligibility and current Play requirements.

The repository cannot determine the Play developer account's production-access
eligibility, identity-verification state, tester thresholds, or Console policy
deadlines.
