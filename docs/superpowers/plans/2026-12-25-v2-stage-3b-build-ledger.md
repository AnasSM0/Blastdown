# Stage 3b build ledger

The builder session's own record of the stage 3b statistics build: rulings with
their cost if wrong, review fixes and deferred small points, kept as written.
The summary for the owner is in `docs/DECISIONS.md`.

```text
# SDD ledger — plan: docs/superpowers/plans/2026-12-25-v2-stage-3b-statistics.md
Branch feat/v2-stage-3b-statistics from 2059910.
Pre-flight:
- T1→T2: SentEvent/DayStamp/STATISTICS consumed as produced; no conflict.
- T2→T3: takeBatch may contain the held session_end; removeSent must clear it from its own slot. Noted, not a conflict.
- T3→T4: null key: service keeps no queue, provider passes no-op but the choice is saved. Consistent.
- Plan "2xx removes the sent ids" vs PostHog v1 per-event results: see ruling.
- Plan "corrupt → defaults (enabled true)" vs spec "the choice is kept on the phone": see ruling.
Docs read 2026-12-25: posthog.com/docs/api/capture, /capture-v1, /product-analytics/privacy; GeoIP step source nodejs/src/cdp/templates/_transformations/geoip/geoip.template.ts (PostHog/posthog master) skips an event whose properties.$geoip_disable is set.
Ruling: PostHog Capture v1 (POST {host}/i/v1/analytics/events) and not the older /batch — PostHog recommends it and plans to retire the older one; v1 documents the event uuid and the no-person option, the older page documents no uuid — cost if wrong: one file (postHogRequest.ts) to rewrite; released games would need a store update.
Ruling: v1 requires headers beyond the plan's list: User-Agent and PostHog-Sdk-Info (both "blastdown/<build>", PostHog stores it as $lib/$lib_version), a random PostHog-Request-Id made per request and forgotten, attempt number, send time; body created_at = send time. All say only facts already sent plus when the request was made — cost if wrong: PostHog refuses requests without them, so the alternative is the older API.
Ruling: a later try is a new request (new request id, attempt 1) and not a numbered retry — the batch may differ by then, and keeping an id would mean saving it; each event keeps its own uuid, which is what stops double counting — cost if wrong: PostHog's retry diagnostics are less exact.
Ruling: $geoip_disable goes in properties, though the v1 page does not list it — PostHog's current GeoIP source reads exactly that — cost if wrong: harmless extra property; the project's IP-discard setting is the main guard.
Ruling: requests omit cookies (credentials: "omit") — a cookie from the server would be a number that comes back with every request — cost if wrong: none.
Task 1: note: the first test run was so slow that the code landed before jest loaded it, so it did not show the failure; checked again with the module moved away: 2 suites failed "Cannot find module", then 51 passed.
Task 1: Ruling: SENT_FIELDS lists each event's fields, not only its name — "nothing else beside its own fields" (spec); an unlisted extra field is cut off and a new field on a listed event is a type error until decided — cost if wrong: none.
Task 1: complete (commits 2059910..8b2b73f, tests: npx jest __tests__/domain/statistics → Ran all test suites matching /__tests__\\domain\\statistics/i.)
Task 2: Ruling: each unreadable part of the saved record falls back by itself (bad list → empty list, bad day count → first open) and a readable "off" is kept even when the rest is broken or of another version; the plan said everything goes to defaults — the spec says the choice is kept on the phone, and resetting a good day count would count an old player as new — cost if wrong: none seen; a wholly unreadable record is still on, as the plan says.
Task 2: Ruling: saved events are checked against today's closed list when loaded, and a list with anything else in it is emptied — nothing off the list may leave, even from an older version's save — cost if wrong: an update that removes an event loses that phone's waiting events, at most 200.
Task 2: Ruling: a held session_end counts in the 200, and a second one arriving pushes the first into the list — "at most 200" (spec) — cost if wrong: none.
Task 2: complete (commits 8b2b73f..7451eb5, tests: npx jest __tests__/domain/statistics __tests__/services/statistics → Ran all test suites matching /__tests__\\domain\\statistics|__tests__\\services\\statistics/i.)
Task 3: Correction to the retry ruling: PostHog documents dropping a repeated uuid only within one request, so the kept id makes a double count unlikely, not impossible — cost: an event whose answer was lost on the way may be counted twice.
Task 3: Ruling: on a 2xx answer every sent event leaves the list except the ones PostHog marks "retry"; an answer without results counts as accepted — PostHog v1's own rule ("resend only these"; SDKs do not resend after a 2xx without results) — cost if wrong: a few events lost or tried again.
Task 3: Ruling: "20 are waiting" means passing from below 20 to 20 or more, not every event above it — otherwise a refusing server would be asked again with each event (Review Focus 4) — cost if wrong: more than 20 can wait until the session's end.
Task 3: Ruling: if the phone's storage cannot be read at launch, statistics stay off for that launch and nothing is written — the choice is unknown — cost if wrong: that launch is not counted.
Task 3: Ruling: with no project key only the choice is saved, not the day count — else day 0 would be used up before anything can be sent — cost if wrong: players on a version pushed without a key start at day 0 on the first version with one, as the design says for old installs.
Task 3: Ruling: build number and test/release are read when a request is made, as the plan's buildRequest has it, not stamped on each waiting event — cost if wrong: events that waited over an update count for the new build.
Task 3: note for the planner: a player's last session_end is only sent when they come back (spec: sent at start/end/20, and an end is held 30 s), so the last session of a player who leaves for good is missing.
Task 3: complete (commits 7451eb5..0c8b681, tests: npx jest __tests__/domain/statistics __tests__/services/statistics → Ran all test suites matching /__tests__\\domain\\statistics|__tests__\\services\\statistics/i.)
Task 4: Ruling: with no key, in a development build and on iOS the provider passes the same service with a null key, not NoopAnalyticsService — one gate instead of two, and the switch still saves; tests show no request and nothing saved — cost if wrong: none.
Task 4: Ruling: phones other than Android send nothing — the spec leaves iOS out of this stage — cost if wrong: one condition to remove for iOS.
Task 4: Ruling: any environment but "production" counts as "test" — a build of unknown origin must not mix into the players' numbers — cost if wrong: a wrongly configured store build would be marked test.
Task 4: note for the planner: the exact in-app copy does not mention that the first-open date and the choice are stored on the device, and the footer still says "Effective September 14, 2026"; both left as the plan has them.
Task 4: complete (commits 0c8b681..71466e3, tests: npx jest __tests__/state __tests__/integration/undoFlow __tests__/integration/privacyFlow → Ran all test suites matching /__tests__\\state|__tests__\\integration\\undoFlow|__tests__\\integration\\privacyFlow/i.)
Task 5: push-only check at 71466e3: test-updates.cjs before-build → "Building runtime version test-33, 154 phone-level parts", exit 0: every phone-level part equals build 33's record.
Task 5: Ruling: proof build is a release build in the preview environment with three local, uncommitted changes: statistics.ts host/key, and in the git-ignored Android manifest cleartext allowed (Android blocks plain http in release builds) and updates off (so a pushed version cannot run instead) — nearest to a real test build that can reach a local server — cost if wrong: https to PostHog itself is not proven by it.
Final review: fresh reviewer (Fable), range 2059910..71466e3: no Critical, 2 Important, 8 Minor; all five Review Focus points hold.
Final: fixed "final refusals retried with the whole list" — "drops what was sent after a 400/402/413/415" RED→GREEN (service file 42/42; whole suite in the last check).
Final: Ruling: 401 stays "keep and try at the next moment" although the reviewer and PostHog say not to retry — the plan names 401 for that, and keeping lets a corrected key still deliver up to 7 days — cost if wrong: with a wrong key each phone posts at most 200 events in vain at each session's start and end.
Final: Ruling: 400, 402, 413 and 415 drop the sent events, against the spec's plain "a request that fails is tried again" — PostHog stores nothing for them however often they are sent, and one bad event would block the list for 7 days — cost if wrong: in a month past the free limit those events are lost instead of waiting up to 7 days.
Final: Ruling: "key of the wrong region loses everything silently" is not changed in code beyond a warning beside the two values — the plan fixes the config's shape and the planner sets both — cost if wrong: charts stay empty with no error; so check that one real event shows in PostHog before relying on it.
Final: minor (deferred): switching on after a launch whose storage could not be read saves an empty day count over a good one (player counted as new).
Final: minor (deferred): a saved event's time, dayN, week text and the list's length are not range-checked on load.
Final: minor (deferred): start() could reject if replaying early events threw; nothing known does.
Final: minor (deferred): switching off does not abort a request already on its way.
Final: minor (deferred): streak_broken.missedDays is sent uncapped; the spec caps only day number and streak length. The owner's call.
Final: minor (deferred): if the phone can never save but is online, each launch counts as a new day 0.
Final: minor (deferred): comment in AnalyticsSessionTracker.tsx still says no timestamps are sent.
Final: minor (deferred): the "decision for every event" test reads names by pattern; a name with a digit would slip past it (and still not be sent).
Task 5: proof on emulator BD2_FIX_001, release build at 71466e3 with the local changes above (made before 3dcaadb, whose refusal rule is unit-tested only). 7 requests, 23 events accepted, all distinct. Script check (.local/tmp/3b/check.py): only listed events, only their own fields plus dayN, cohortWeek, build, kind, $geoip_disable; uuid == distinct_id, a fresh v4 each; process_person_profile false everywhere. Headers: Accept-Encoding, Authorization, Connection, Content-Length, Content-Type, Host, PostHog-*, User-Agent "blastdown/33"; no cookie sent back although the server set one; no language header. First open 23:59:47 local: day_active 0, and day_active 1 at 00:00:28 with the game left open. 10 s break: one session_end 221,065 ms (214 s + 7 s). 40 s break: separate. Airplane mode: cold open 1.4 s, plays, events survive a force-stop and all arrive at the next return. Server answering 500: same event, same id, sent again at the next moment and accepted once. Switch off: no request over a 33 s break, a cold start and a played run; still off after a restart; on: requests resume. Tutorial, normal run (ended by Restart), Daily, Freeze and Undo offers played.
Task 5: local changes undone before the emulator run: statistics.ts from git, Android manifest checksum equal to before; build 33 put back on the emulator (its saved play data was cleared for the first-open test).
Last check at 3dcaadb: suite 213 suites, 1,933 tests; tsc 0; eslint 0; prettier 0; push-only compare: 154 parts equal build 33.
Final: minor (deferred): after the switch goes off and on again within one session, that session's session_end length includes the time it was off (seen in the capture: 27,682 ms).
Note: emulator BD2_FIX_001 still holds the proof run's saved statistics (first open 2026-12-25). Clear the app's data there before the first check with a real key, or leftover proof events could reach the real project.
After the report: planner supplied the EU host and key (2026-12-26); set as the last commit, config test RED (null key) → GREEN. Whole suite run with a network spy (control call seen): no test makes any request. 214 suites, 1,934 tests; tsc, eslint 0; 154 phone-level parts equal build 33. Nothing sent to PostHog.
Final: Ruling: the provider test now uses a made-up address as well as a made-up key — with the real host in the config a teardown slip could otherwise have reached PostHog — cost if wrong: none.
Planner's fix pass (2026-12-26): missedDays capped at 61 (test for 300 RED→GREEN; 60 and 61 unchanged), tracker comment corrected, ANALYTICS.md updated: 0e4c887, 7889618. The two deferred minors about missedDays and the comment are closed. Drop on 400/402/413/415 and keep on 401: accepted by the planner. Emulator BD2_FIX_001: the first two `pm clear` calls answered "Failed": closing the emulator seconds after putting build 33 back had lost the installed files while its saved data stayed. Build 33 reinstalled with the network off, `pm clear` then answered "Success", install still there after a restart of Android, app never opened, clean shutdown. The data folder itself cannot be read without root. The earlier note about the emulator is settled.
Last check at 7889618: 214 suites, 1,938 tests; tsc, eslint, prettier 0; 154 phone-level parts equal build 33.

```
