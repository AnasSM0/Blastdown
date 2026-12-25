# Stage 3b Anonymous Statistics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send a small, closed, identifier-free part of the game's typed event
list to PostHog so come-back rates, new-player drop-off, Daily use and
advertisement use can be read as totals.

**Architecture:** A new `AnalyticsService` implementation sits behind the
existing seam. It filters events to a closed list, stamps each with the day
number and first-open week that the game counts for itself, keeps them in a
small saved queue and sends them in batches over plain `fetch`. Pure rules
(day counting, filtering, caps, queue limits, session merging) live in
`src/domain/statistics/` and are tested without React or the network.

**Tech Stack:** TypeScript strict, React 19, React Native 0.86, Jest. No new
library.

**Spec:** `docs/superpowers/specs/2026-12-25-v2-stage-3b-statistics-design.md`
(approved by the owner on 2026-12-25). Read it first; where this plan and the
spec disagree, the spec wins.

## Global Constraints

- **No new dependency.** `fetch`, AsyncStorage (through `StorageService`) and
  `expo-application` are already present. If something else seems needed, stop
  and tell the planner.
- **Nothing is sent that the spec does not list.** Envelope on every event:
  day number, first-open week, build number, `test` or `release`, the event's
  time. Never a device, install or advertising identifier, model, OS version,
  language, country or free text. Do not use PostHog's own library.
- **Closed list.** An event not named in `SENT_EVENT_NAMES` cannot leave. The
  test for this must fail when a new event is added to `AnalyticsEvent`
  without a decision.
- All limits and timings in `src/config/statistics.ts`: queue 200, age 7 days,
  send at 20 waiting, session break 30,000 ms, day cap 60 (sent as 61, week as
  `older`), streak cap 100 (sent as 101), request timeout 8,000 ms.
- **Development builds send nothing** (`isDevelopmentBuild()`), and so does any
  build whose project key is `null`. Test builds send `test`, production
  `release`.
- Statistics never throw into the game and are never awaited by it.
- `AGENTS.md` applies: no `any`, a failing test first for every behaviour
  change, no edits to existing rules tests, commits `type(scope): summary`.
  The Fabric trap and the font weight 400 rule apply to the privacy screen.
- Branch `feat/v2-stage-3b-statistics`, cut from the tip of
  `feat/v2-stage-3-daily-puzzle`. Do not push it, do not merge, do not run the
  over-the-air push: the planner pushes after review.
- **The project key and host are not known yet.** The owner's key belongs to
  PostHog's US region while the approved text says EU; the owner is deciding.
  Build with `projectKey: null` and `host` as a config value, and prove real
  sending with a local capture server. The planner supplies key and host later.

## Review Focus

1. Saved queue or day-count data that is corrupt or of an older shape: treated
   as empty or first open, never a throw, never a crash at launch.
2. Phone clock set back or far forward: never a negative day, never more than
   one `day_active` for a calendar date, cap respected.
3. The switch turned off while a request is in flight: the queue stays empty
   afterwards; the answer of the old request must not write events back.
4. A server that always refuses (wrong key, 4xx, 5xx, timeout): the queue stays
   within 200 and 7 days and requests happen only at the flush moments, never
   in a loop.
5. Two flush moments at once (session end and the 20th event): one request in
   flight, no event sent twice.

---

### Task 1: Day counting and the sent-event rules (pure)

**Files:**

- Create: `src/config/statistics.ts`
- Create: `src/domain/statistics/dayCount.ts`, `src/domain/statistics/sentEvents.ts`, `src/domain/statistics/index.ts`
- Modify: `src/services/analytics/types.ts` (add `undo_offer`, `undo_result`; type `settings_changed.setting` as `SettingToggleKey`, moving that type somewhere both can import without a cycle)
- Test: `__tests__/domain/statistics/dayCount.test.ts`, `__tests__/domain/statistics/sentEvents.test.ts`

**Interfaces (produces):**

```ts
// src/config/statistics.ts
export const STATISTICS: {
  host: string; // no trailing slash
  projectKey: string | null;
  maxQueued: 200;
  maxAgeMs: number;
  sendAtCount: 20;
  sessionBreakMs: 30_000;
  dayCap: 60;
  streakCap: 100;
  requestTimeoutMs: 8_000;
};

// src/domain/statistics/dayCount.ts
export type DayCountState = { firstOpenDate: DailyDate; lastRecordedDay: number | null };
export type DayStamp = { dayN: number; cohortWeek: string }; // capped: 61 and "older" past dayCap
export function firstOpenWeek(date: DailyDate): string; // ISO week, "2026-W52"
export function stampFor(state: DayCountState, today: DailyDate): DayStamp;
/** First open when `state` is null. `record` is true at most once per calendar
 *  date and only for a day number above lastRecordedDay. */
export function advanceDay(
  state: DayCountState | null,
  today: DailyDate,
): { state: DayCountState; stamp: DayStamp; record: boolean };

// src/domain/statistics/sentEvents.ts
export const SENT_EVENT_NAMES: readonly string[]; // the spec's "Sent" table + "day_active"
export type SentEvent = { name: string; properties: Record<string, number | boolean | string> };
/** Null for an event that is not sent. Applies the streak cap. */
export function toSentEvent(event: AnalyticsEvent): SentEvent | null;
```

- [ ] **Step 1: failing tests** for `dayCount`: first open is day 0 and records; same date again does not record; next date is day 1 and records; a jump of 7 days is day 7; `today` before `firstOpenDate` gives day 0 and no record; a date earlier than the last recorded day does not record; day 60 is sent as 60 with its week, day 61 and day 900 as 61 with `older`; `firstOpenWeek("2026-12-28")` is `2026-W53` and `firstOpenWeek("2027-01-03")` is `2026-W53`, `firstOpenWeek("2027-01-04")` is `2027-W01`.
- [ ] **Step 2: run, expect FAIL** (module missing). `npx jest __tests__/domain/statistics`
- [ ] **Step 3: implement** `dayCount.ts` with `daysBetween` from `src/domain/daily/dailyDate.ts`.
- [ ] **Step 4: failing tests** for `sentEvents`: every name in the spec's Sent table maps to itself with its own fields; each name in the spec's "Not sent" sentence gives `null`; `streak_broken` with `days: 250` sends `days: 101`, `streak_milestone` with `days: 100` sends 100; **every member of `AnalyticsEventName` is either in `SENT_EVENT_NAMES` or in an explicit `NOT_SENT` list in the test** (so a new event forces a decision).
- [ ] **Step 5: implement**, run both files, expect PASS. Run `npx tsc --noEmit`.
- [ ] **Step 6: commit** `feat(statistics): day counting and the closed list of sent events`

### Task 2: The saved queue and session merging (pure + storage)

**Files:**

- Create: `src/domain/statistics/queue.ts`
- Create: `src/services/statistics/statisticsStorage.ts`
- Test: `__tests__/domain/statistics/queue.test.ts`, `__tests__/services/statistics/statisticsStorage.test.ts`

**Interfaces:**

- Consumes: `SentEvent`, `DayStamp`, `STATISTICS`.
- Produces:

```ts
export type QueuedEvent = SentEvent & {
  id: string; // random, one per event, forgotten once sent
  at: number; // epoch ms the event happened
  dayN: number;
  cohortWeek: string;
};
export type StatisticsQueue = { events: QueuedEvent[]; heldSessionEnd: QueuedEvent | null };
export function enqueue(queue: StatisticsQueue, event: QueuedEvent, now: number): StatisticsQueue; // applies 200 and 7-day limits, oldest dropped
/** A `session_end` is held, not queued. */
export function holdSessionEnd(queue: StatisticsQueue, event: QueuedEvent): StatisticsQueue;
/** On a session start: within sessionBreakMs of the held end, the held end is
 *  dropped and its duration returned as carry; otherwise it joins the queue. */
export function resumeSession(
  queue: StatisticsQueue,
  startedAt: number,
): { queue: StatisticsQueue; carriedMs: number };
export function takeBatch(queue: StatisticsQueue, now: number): QueuedEvent[]; // sendable now; a held end only once sessionBreakMs has passed
export function removeSent(queue: StatisticsQueue, ids: readonly string[]): StatisticsQueue;

// statisticsStorage.ts — typed module over StorageService, versioned like the other *Storage modules
export type StatisticsRecord = {
  enabled: boolean;
  day: DayCountState | null;
  queue: StatisticsQueue;
};
export function loadStatistics(storage: StorageService): Promise<StatisticsRecord>; // corrupt or old shape → defaults (enabled true, day null, empty queue)
export function saveStatistics(storage: StorageService, record: StatisticsRecord): Promise<void>;
```

- [ ] **Step 1: failing tests** for the queue: the 201st event drops the oldest; events older than 7 days are dropped on enqueue and on `takeBatch`; a held `session_end` followed by a start 20,000 ms later is dropped with `carriedMs` equal to its `durationMs`; followed by a start 30,000 ms or more later it joins the queue with `carriedMs` 0; `takeBatch` leaves a held end younger than 30,000 ms and includes an older one; `removeSent` removes exactly the given ids.
- [ ] **Step 2: failing tests** for storage: round trip; corrupt JSON, a wrong version and a queue holding a non-event all load as defaults without throwing (Review Focus 1).
- [ ] **Step 3: implement, run, expect PASS.**
- [ ] **Step 4: commit** `feat(statistics): saved queue with limits and session merging`

### Task 3: The sender and the service

**Files:**

- Create: `src/services/statistics/postHogRequest.ts`, `src/services/statistics/StatisticsService.ts`, `src/services/statistics/index.ts`
- Test: `__tests__/services/statistics/postHogRequest.test.ts`, `__tests__/services/statistics/StatisticsService.test.ts`

**Interfaces:**

- Consumes: everything from Tasks 1 and 2.
- Produces:

```ts
// postHogRequest.ts — confirm address and field names against PostHog's current documentation
export function buildRequest(
  events: readonly QueuedEvent[],
  facts: { build: string | null; kind: "test" | "release" },
  config: { host: string; projectKey: string },
): { url: string; init: RequestInit };

// StatisticsService.ts
export type StatisticsService = AnalyticsService & {
  /** Loads the saved record. Events tracked before this resolves are held in memory, then kept or dropped. */
  start(): Promise<void>;
  isEnabled(): boolean;
  setEnabled(enabled: boolean): Promise<void>; // off: stop, empty the queue, save
  /** For tests and for the flush moments. Never rejects. */
  flush(): Promise<void>;
};
export function createStatisticsService(deps: {
  storage: StorageService;
  config: typeof STATISTICS;
  kind: "test" | "release";
  build: string | null;
  now?: () => number;
  utcOffsetMinutes?: () => number;
  fetch?: typeof fetch;
  randomId?: () => string;
}): StatisticsService;
```

Each event in the request carries: the event name; `id` as both PostHog's
event id and its distinct id; the event time; the person-profile switch off;
the GeoIP switch off; and the properties `dayN`, `cohortWeek`, `build`, `kind`
plus the event's own. Nothing else. `randomId` defaults to a version 4 id from
`Math.random` (it is a de-duplication id, not a secret).

Service rules: `track` runs `advanceDay` first and queues a `day_active` when
`record` is true, then queues the event if `toSentEvent` gives one;
`session_start` (not sent) calls `resumeSession` and adds `carriedMs` to the
next `session_end`; `session_end` is held. Flush moments: `session_start`,
`session_end`, and the queue reaching 20. One request in flight at a time; a
2xx answer removes the sent ids; anything else leaves them. With `projectKey`
null the service keeps no queue and sends nothing.

- [ ] **Step 1: failing tests** for `buildRequest`: exact body for two events (snapshot the object, not a string); no key in the body other than those listed above; URL built from `host`.
- [ ] **Step 2: failing tests** for the service, with a fake `fetch`, memory storage and a controllable clock:
  - events tracked before `start()` resolves are sent after it when enabled, and dropped when the saved choice is off;
  - the first event of a calendar date adds one `day_active`; a second run that day adds none; the game left open past midnight adds the new day's at the next event;
  - a 20-second background gap produces one `session_end` whose duration is the sum of both parts; a 40-second gap produces two;
  - the 20th waiting event triggers one request; two flush moments together produce one request (Review Focus 5);
  - a 401, a 500 and a rejected `fetch` leave the queue intact and do not trigger another request until the next flush moment (Review Focus 4);
  - `setEnabled(false)` during a request leaves an empty saved queue after the answer arrives (Review Focus 3); `track` afterwards saves nothing; `setEnabled(true)` starts again without sending a `settings_changed`;
  - a `fetch` that throws synchronously and a storage that rejects never make `track` throw;
  - `projectKey: null` makes no request and saves no queue.
- [ ] **Step 3: implement, run, expect PASS.** Then the whole suite: `npx jest --silent`, `npx tsc --noEmit`, `npx eslint src app __tests__ scripts`.
- [ ] **Step 4: commit** `feat(statistics): sender and service behind the analytics seam`

### Task 4: Wire it in, the Undo events and the switch

**Files:**

- Create: `src/state/StatisticsProvider.tsx` (creates the service from `useStorageService`, calls `start()`, renders `AnalyticsServiceProvider` with it, exposes `useStatisticsChoice(): { enabled: boolean; setEnabled(on: boolean): void }`)
- Modify: `app/_layout.tsx` (replace the bare `AnalyticsServiceProvider` with `StatisticsProvider`, same position), `app/game.tsx` (the rewarded Undo path near the `REWARD_PLACEMENTS.undo` call: `undo_offer` when the advertisement is requested, `undo_result` from the promise, exactly as Freeze does), `app/privacy.tsx`
- Modify: `docs/ANALYTICS.md` (what is sent, what is not, the envelope, the switch; the Undo pair in the table)
- Test: `__tests__/state/StatisticsProvider.test.tsx`, additions to the existing privacy screen and game screen tests

In a development build, or with a null key, `StatisticsProvider` passes the
no-op service and the switch still shows and saves the choice.

Privacy screen copy (exact):

- `ON THIS DEVICE`: "BlastDown stores your active run, settings, tutorial status, best score, Daily Puzzle results and streak locally. BlastDown has no account system or cloud save."
- `REWARDED ADS`: change "Optional Freeze and Defuse ads" to "Optional Freeze, Defuse, Undo and streak restore ads"; the rest of the sentence unchanged.
- New section `DAILY PUZZLE`: "To confirm today's date the game asks a Google server for the time. The request says nothing about you. The optional reminder is scheduled on this device only."
- New section `ANONYMOUS STATISTICS`: "Helps us see what works: how often the game is played, how runs end, which features are used. No name, account, advertising ID or device number is sent." followed by a switch labelled "Share anonymous statistics", on by default, built from the same switch component Settings uses.

- [ ] **Step 1: failing tests**: the switch shows on, turning it off calls `setEnabled(false)` and the saved record has `enabled: false` and an empty queue; the choice survives a remount; the four copy changes render; a rewarded Undo logs `undo_offer` then one `undo_result` with the mapped outcome, and the free Undo logs neither; in a development build nothing is fetched.
- [ ] **Step 2: implement, run, expect PASS**; whole suite, types, lint.
- [ ] **Step 3: commit** `feat(statistics): switch on the privacy screen and Undo advertisement events`, then `docs: what the game's statistics send`

### Task 5: Proof

- [ ] **Step 1:** A small local capture server (a node script under `.local/tmp/`, not committed) that saves each request body. Point `host` at it and set a dummy key through a local, uncommitted change, in a preview-environment run on the emulator.
- [ ] **Step 2:** Play: first open, tutorial, one normal run, one Daily, a rewarded Freeze with the stand-in ad, background for 10 seconds and return, background for 40 seconds and return. Save the captured bodies to `qa-evidence/V2-STAGE-3B/requests.json`.
- [ ] **Step 3:** Check the bodies field by field against the spec: only listed events, only listed keys, one `day_active`, the 10-second break merged, the 40-second one not. Record the check in the ledger.
- [ ] **Step 4:** Network off: the game opens and plays; events wait; network on: they arrive at the next flush moment.
- [ ] **Step 5:** Turn the switch off: no further request; turn it on: requests resume.
- [ ] **Step 6:** Undo the local host and key change; confirm `git status` is clean and `projectKey` is `null`.
- [ ] **Step 7:** Report to the planner: commits, suite, type and lint results, rulings with their cost if wrong, the capture file, what could not be checked. Whether the change is push-only (no phone-level part touched) according to `node scripts/test-updates.cjs`'s comparison, without publishing.
