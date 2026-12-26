# BlastDown 1.0.0 Google Play Release Checklist

**Overall release classification: NOT READY. Open items are listed under "Open before closed testing".**

Allowed states are **PASS**, **OWNER ACTION REQUIRED**, **BLOCKED**,
**POST-LAUNCH**, **OPEN**, and **DONE**. Update this file with Console links and
test evidence as the owner completes the submission.

## Open before closed testing (added 2026-12-26)

| Item                                                                  | Owner of the item                              | Status   | Next action                                                                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store text approved by the owner (`docs/PLAYSTORE_LISTING.md`)        | Owner                                          | **OPEN** | The owner reads and approves the text before it is pasted into Google Play                                                                                                            |
| Changed privacy text approved by the owner                            | Owner                                          | **OPEN** | The owner reads and approves `docs/PRIVACY_POLICY.md`                                                                                                                                 |
| Privacy page hosted at a public HTTPS address                         | Claude, after the owner's yes                  | **OPEN** | The owner chose GitHub Pages on 2026-12-26; set up only after the owner has seen the final page and said yes                                                                          |
| Contact line in the policy                                            | Owner                                          | **DONE** | The owner chose the address of the earlier page on 2026-12-26                                                                                                                         |
| Final icon picture approved                                           | Owner                                          | **DONE** | The owner picked variant A, "Hero cluster", on 2026-12-26; it goes into the game with build 34                                                                                        |
| Build 34 with the new icon installed and checked on the owner's phone | Owner                                          | **OPEN** | Check the icon on the home screen, the icon in the Daily reminder and the date on the privacy screen                                                                                  |
| Store pictures: feature banner and four screenshots approved          | Owner                                          | **OPEN** | The owner approves each picture                                                                                                                                                       |
| "Offline" in the store text                                           | Owner                                          | **OPEN** | One run and one Daily Puzzle played in aeroplane mode on a real phone first                                                                                                           |
| Real advertisement units for paid Undo and streak restore             | Owner creates them in AdMob; Claude wires them | **OPEN** | Today both would show as unavailable in a public build                                                                                                                                |
| Google's consent form checked on a phone set to a European country    | Owner, with Claude                             | **OPEN** | Check the form on a phone set to a European country                                                                                                                                   |
| Whether closed-test builds show test advertisements                   | Owner                                          | **OPEN** | Decided in the closed-test plan                                                                                                                                                       |
| `kind = release` filter added to the four statistics charts           | Claude                                         | **OPEN** | Add the filter before any public build                                                                                                                                                |
| Twelve testers opted in for fourteen days in a row                    | Owner                                          | **OPEN** | Google's rule for this account; aim for about twenty                                                                                                                                  |
| Child-directed age group in Play Console                              | Owner                                          | **OPEN** | If any child-directed age group is ever chosen, the advertisement settings, Families policy duties, consent signals, store declarations and the privacy policy must be reviewed first |
| Data Safety form reconfirmed against `docs/PLAYSTORE_DATA_SAFETY.md`  | Owner, with Claude                             | **OPEN** | Reconfirm at submission                                                                                                                                                               |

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

| Item                                                                     | Status                    | Evidence / next action                                                                                                                                                   |
| ------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Privacy policy text accurately reflects local data and Google Mobile Ads | **PASS**                  | docs/PRIVACY_POLICY.md is the one source; docs/privacy-policy.html is produced from it and a test keeps the two and the in-game date in step.                            |
| Public privacy-policy URL                                                | **OWNER ACTION REQUIRED** | Host the produced page on GitHub Pages after the owner's yes (row 3 of "Open before closed testing"), check it opens without sign-in, enter the address in Play Console. |
| Data Safety worksheet                                                    | **PASS**                  | `PLAYSTORE_DATA_SAFETY.md`; reconfirm against live SDK Index/form wording                                                                                                |
| Contains-ads, app-access, Advertising ID, and other declarations         | **PASS**                  | Recommended answers in `PLAY_CONSOLE_DECLARATIONS.md`                                                                                                                    |
| Intended target audience                                                 | **OWNER ACTION REQUIRED** | Owner approves actual age groups; do not automatically select child-directed groups                                                                                      |
| Content rating                                                           | **OWNER ACTION REQUIRED** | Complete IARC questionnaire from actual app/ads and accept resulting rating                                                                                              |
| AdMob Privacy & messaging                                                | **OWNER ACTION REQUIRED** | Publish/review applicable EEA/UK/Switzerland and US-state messages, ad partners, consent settings, and app association                                                   |
| App-ads.txt / seller information where applicable                        | **OWNER ACTION REQUIRED** | Complete AdMob/Play account-level requirements shown for this publisher                                                                                                  |
| Production-access eligibility                                            | **OWNER ACTION REQUIRED** | Account/test requirements cannot be determined from repository; follow live Console path                                                                                 |

## Store presentation

| Item                                                         | Status                    | Evidence / next action                                                           |
| ------------------------------------------------------------ | ------------------------- | -------------------------------------------------------------------------------- |
| App name, short description, full description, category/tags | **OWNER ACTION REQUIRED** | New text in PLAYSTORE_LISTING.md (2026-12-26) waits for the owner's approval.    |
| Dedicated 512×512 Play icon                                  | **OWNER ACTION REQUIRED** | Export/review from source icon                                                   |
| 1024×500 feature graphic                                     | **OWNER ACTION REQUIRED** | Create and review final marketing artwork                                        |
| Phone screenshots from release build                         | **OWNER ACTION REQUIRED** | Capture from exact internal-track build; recommended sequence in asset checklist |
| Launcher/adaptive icon and splash source assets              | **PASS**                  | Present and configured; physical visual inspection remains part of smoke test    |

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
