import {
  loadStatistics,
  saveStatistics,
  type StatisticsRecord,
} from "../../../src/services/statistics/statisticsStorage";
import { createMemoryStorageService } from "../../../src/services/storage";
import { STORAGE_KEYS } from "../../../src/services/storage/keys";

const DEFAULTS: StatisticsRecord = {
  enabled: true,
  day: null,
  queue: { events: [], heldSessionEnd: null },
};
const event = {
  id: "11111111-1111-4111-8111-111111111111",
  at: 1_700_000_000_000,
  name: "streak_broken",
  properties: { days: 3, missedDays: 1 },
  dayN: 4,
  cohortWeek: "2026-W52",
};
const FULL: StatisticsRecord = {
  enabled: true,
  day: { firstOpenDate: "2026-12-25", lastRecordedDay: 4 },
  queue: {
    events: [event],
    heldSessionEnd: {
      ...event,
      id: "22222222-2222-4222-8222-222222222222",
      name: "session_end",
      properties: { durationMs: 5 },
    },
  },
};

async function savedText(record: StatisticsRecord): Promise<string> {
  const storage = createMemoryStorageService();
  await saveStatistics(storage, record);
  return storage.store.get(STORAGE_KEYS.statistics) as string;
}

const load = (raw: string) =>
  loadStatistics(createMemoryStorageService({ [STORAGE_KEYS.statistics]: raw }));

type Loose = Record<string, unknown>;
type LooseEvent = Loose & { properties: Loose };
type Saved = Loose & { queue: { events: unknown[] } };

/** The full record's saved form with one part changed. */
async function loadChanged(change: (saved: Saved) => void) {
  const saved = JSON.parse(await savedText(FULL)) as Saved;
  change(saved);
  return load(JSON.stringify(saved));
}

describe("statistics storage", () => {
  it("loads what was saved", async () => {
    expect(await load(await savedText(FULL))).toEqual(FULL);
    const off = { ...DEFAULTS, enabled: false };
    expect(await load(await savedText(off))).toEqual(off);
  });

  it("starts with statistics on and nothing counted", async () => {
    expect(await loadStatistics(createMemoryStorageService())).toEqual(DEFAULTS);
  });

  it.each(["", "not json {", "null", "7", "[]", '"text"', "{}"])(
    "treats %j as a first open",
    async (raw) => {
      expect(await load(raw)).toEqual(DEFAULTS);
    },
  );

  it("treats a record of another version as a first open", async () => {
    expect(await loadChanged((saved) => (saved.schemaVersion = 99))).toEqual(DEFAULTS);
  });

  it.each<[string, (event: LooseEvent) => unknown]>([
    ["a non-event", () => 5],
    ["an event that is not on the closed list", (event) => ({ ...event, name: "other" })],
    [
      "an event with an extra field",
      (event) => ({ ...event, properties: { ...event.properties, phone: "x" } }),
    ],
    ["an event without an id", ({ id: _id, ...event }) => event],
    ["an event whose id PostHog would refuse", (event) => ({ ...event, id: "a" })],
    ["an event with no time", (event) => ({ ...event, at: null })],
    ["an event with an odd value", (event) => ({ ...event, properties: { days: {} } })],
  ])("empties a waiting list that holds %s", async (_what, change) => {
    const loaded = await loadChanged((saved) => {
      saved.queue.events.push(change(event));
    });
    expect(loaded).toEqual({ ...FULL, queue: DEFAULTS.queue });
  });

  it.each([
    ["a date that is none", { firstOpenDate: "2026-13-40", lastRecordedDay: 1 }],
    ["a day number that is none", { firstOpenDate: "2026-12-25", lastRecordedDay: -1 }],
    ["text", "yesterday"],
  ])("counts from today when the day count is %s", async (_what, day) => {
    expect((await loadChanged((saved) => (saved.day = day))).day).toBeNull();
  });

  it.each<[string, Loose]>([
    ["the waiting list is broken", { queue: "x" }],
    ["the day count is broken", { day: "x" }],
    ["the version is another", { schemaVersion: 99 }],
  ])("stays off when %s", async (_what, broken) => {
    const loaded = await loadChanged((saved) => Object.assign(saved, { enabled: false }, broken));
    expect(loaded.enabled).toBe(false);
  });
});
