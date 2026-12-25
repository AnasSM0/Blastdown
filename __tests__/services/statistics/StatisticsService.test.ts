import { STATISTICS } from "../../../src/config/statistics";
import type { AnalyticsEvent } from "../../../src/services/analytics/types";
import { createStatisticsService } from "../../../src/services/statistics/StatisticsService";
import {
  loadStatistics,
  saveStatistics,
  type StatisticsRecord,
} from "../../../src/services/statistics/statisticsStorage";
import {
  createMemoryStorageService,
  type MemoryStorageService,
} from "../../../src/services/storage";
import { STORAGE_KEYS } from "../../../src/services/storage/keys";

const CONFIG = { ...STATISTICS, host: "https://stats.example", projectKey: "phc_dummy" };
const NOON = Date.UTC(2026, 11, 25, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type SentBody = {
  batch: { event: string; uuid: string; timestamp: string; properties: Record<string, unknown> }[];
};
type Answer = (body: SentBody) => Promise<unknown>;

const answer = (status: number, body: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const accept: Answer = async (body) =>
  answer(200, {
    results: Object.fromEntries(body.batch.map((entry) => [entry.uuid, { result: "ok" }])),
  });

/** Lets everything already due run, without moving any clock. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function setup({
  storage = createMemoryStorageService(),
  config = CONFIG,
}: { storage?: MemoryStorageService; config?: typeof STATISTICS } = {}) {
  const world = { now: NOON, offset: 0, respond: accept, requests: [] as SentBody[] };
  const service = createStatisticsService({
    storage,
    config,
    kind: "test",
    build: "34",
    now: () => world.now,
    utcOffsetMinutes: () => world.offset,
    fetch: ((_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as SentBody;
      world.requests.push(body);
      return world.respond(body);
    }) as unknown as typeof fetch,
  });
  const track = (...events: (AnalyticsEvent | AnalyticsEvent["name"])[]) => {
    for (const event of events) {
      service.track(typeof event === "string" ? ({ name: event } as AnalyticsEvent) : event);
    }
  };
  /** Every event sent so far, by name. */
  const sent = () => world.requests.flatMap((body) => body.batch.map((entry) => entry.event));
  const saved = () => loadStatistics(storage);
  const waiting = async () => (await saved()).queue.events.map((event) => event.name);
  return { service, storage, world, track, sent, saved, waiting };
}

async function started(options?: Parameters<typeof setup>[0]) {
  const game = setup(options);
  await game.service.start();
  return game;
}

const sessionEnd = (durationMs: number): AnalyticsEvent => ({ name: "session_end", durationMs });

describe("before the saved choice is known", () => {
  it("holds events with their own time and day, then sends them", async () => {
    const game = setup();
    game.world.now = Date.UTC(2026, 11, 25, 23, 59, 59);
    game.track("run_start", "session_start");
    await settle();
    expect(game.world.requests).toEqual([]);

    game.world.now += 5_000; // past midnight before the choice is read
    await game.service.start();
    await settle();
    expect(game.sent()).toEqual(["day_active", "run_start"]);
    expect(game.world.requests[0].batch[1]).toMatchObject({
      timestamp: "2026-12-25T23:59:59.000Z",
      properties: { dayN: 0 },
    });
    expect((await game.saved()).day?.firstOpenDate).toBe("2026-12-25");
  });

  it("drops them when the saved choice is off", async () => {
    const storage = createMemoryStorageService();
    const off: StatisticsRecord = {
      enabled: false,
      day: null,
      queue: { events: [], heldSessionEnd: null },
    };
    await saveStatistics(storage, off);
    const game = setup({ storage });
    game.track("session_start", "run_start");
    await game.service.start();
    game.track("session_start");
    await settle();
    expect(game.service.isEnabled()).toBe(false);
    expect(game.world.requests).toEqual([]);
    expect(await game.saved()).toEqual(off);
  });

  it("lets a choice made before then win", async () => {
    const game = setup();
    game.track("session_start", "run_start");
    const off = game.service.setEnabled(false);
    expect(game.service.isEnabled()).toBe(false);
    await Promise.all([game.service.start(), off]);
    await settle();
    expect(game.world.requests).toEqual([]);
    expect(await game.saved()).toMatchObject({ enabled: false, queue: { events: [] } });
  });

  it("sends and writes nothing when the choice cannot be read", async () => {
    const storage = createMemoryStorageService();
    storage.getItem = async () => {
      throw new Error("storage");
    };
    const game = setup({ storage });
    game.track("session_start", "run_start");
    await game.service.start();
    game.track("session_start", "run_start");
    await settle();
    expect(game.service.isEnabled()).toBe(false);
    expect(game.world.requests).toEqual([]);
    expect(storage.store.size).toBe(0);
  });
});

describe("the day count", () => {
  it("adds one day_active for each calendar date, also when left open past midnight", async () => {
    const game = await started();
    game.track("run_start", "run_start");
    expect(await settle().then(game.waiting)).toEqual(["day_active", "run_start", "run_start"]);

    game.world.now += DAY;
    game.track("piece_selected"); // not sent itself, but the game is in use
    await settle();
    expect(await game.waiting()).toEqual(["day_active", "run_start", "run_start", "day_active"]);
    expect((await game.saved()).queue.events[3].dayN).toBe(1);
  });

  it("goes by the player's own date", async () => {
    const game = await started();
    game.world.offset = 5 * 60;
    game.track("run_start");
    game.world.now += 7.5 * HOUR; // 19:30 UTC, 00:30 where the player is
    game.track("run_start");
    await settle();
    expect(await game.waiting()).toEqual(["day_active", "run_start", "day_active", "run_start"]);
  });

  it("carries on after a restart and with restored data", async () => {
    const first = await started();
    first.track("run_start");
    await settle();

    const second = await started({ storage: first.storage });
    second.track("run_start");
    await settle();
    expect(await second.waiting()).toEqual(["day_active", "run_start", "run_start"]);

    second.world.now += 7 * DAY - 1;
    second.track("run_start");
    await settle();
    expect((await second.saved()).queue.events.at(-1)?.dayN).toBe(7);
  });

  it("records nothing more when the clock is set back", async () => {
    const game = await started();
    game.track("run_start");
    game.world.now -= 3 * DAY;
    game.track("run_start");
    await settle();
    expect(await game.waiting()).toEqual(["day_active", "run_start", "run_start"]);
    expect((await game.saved()).queue.events[2].dayN).toBe(0);
  });
});

describe("sessions", () => {
  const sessionLengths = (requests: SentBody[]) =>
    requests
      .flatMap((body) => body.batch)
      .filter((entry) => entry.event === "session_end")
      .map((entry) => entry.properties.durationMs);

  async function playWithBreak(breakMs: number) {
    const game = await started();
    game.track("session_start");
    game.world.now += 60_000;
    game.track(sessionEnd(60_000));
    game.world.now += breakMs;
    game.track("session_start");
    game.world.now += 15_000;
    game.track(sessionEnd(15_000));
    game.world.now += HOUR;
    await settle();
    game.track("session_start");
    await settle();
    return game;
  }

  it("are not cut by a 20-second break", async () => {
    expect(sessionLengths((await playWithBreak(20_000)).world.requests)).toEqual([75_000]);
  });

  it("are cut by a 40-second break", async () => {
    expect(sessionLengths((await playWithBreak(40_000)).world.requests)).toEqual([60_000, 15_000]);
  });

  it("add up over several short breaks", async () => {
    const game = await started();
    game.track("session_start");
    for (const length of [10_000, 20_000, 30_000]) {
      game.track(sessionEnd(length));
      game.world.now += 5_000;
      game.track("session_start");
    }
    game.track(sessionEnd(1));
    await settle();
    expect((await game.saved()).queue.heldSessionEnd?.properties).toEqual({ durationMs: 60_001 });
  });

  it("keep a held end over a restart", async () => {
    const first = await started();
    first.track("session_start", sessionEnd(60_000));
    await settle();
    const second = setup({ storage: first.storage });
    second.world.now += HOUR;
    second.track("session_start");
    await second.service.start();
    await settle();
    expect(sessionLengths(second.world.requests)).toEqual([60_000]);
  });
});

describe("sending", () => {
  it("happens at a session's start and end", async () => {
    const game = await started();
    game.track("run_start");
    await settle();
    expect(game.world.requests).toHaveLength(0);
    game.track("session_start");
    await settle();
    expect(game.sent()).toEqual(["day_active", "run_start"]);
    expect(await game.waiting()).toEqual([]);
    game.track("tutorial_start", sessionEnd(5));
    await settle();
    expect(game.sent()).toEqual(["day_active", "run_start", "tutorial_start"]);
  });

  it("happens when 20 are waiting", async () => {
    const game = await started();
    game.track("run_start"); // and day_active
    for (let i = 0; i < 17; i += 1) game.track("run_start");
    await settle();
    expect(game.world.requests).toHaveLength(0);
    game.track("run_start");
    await settle();
    expect(game.world.requests).toHaveLength(1);
    expect(game.world.requests[0].batch).toHaveLength(20);
  });

  it("happens when a day_active carries the list past 20", async () => {
    const game = await started();
    for (let i = 0; i < 18; i += 1) game.track("run_start");
    game.world.now += DAY;
    game.track("run_start"); // 19 waiting becomes 21
    await settle();
    expect(game.world.requests.map((body) => body.batch.length)).toEqual([21]);
  });

  it("has one request on its way at a time and sends no event twice", async () => {
    const game = await started();
    let release = () => {};
    game.world.respond = async (body) => {
      await new Promise<void>((resolve) => (release = resolve));
      return accept(body);
    };
    for (let i = 0; i < 19; i += 1) game.track("run_start");
    game.track(sessionEnd(5));
    void game.service.flush();
    await settle();
    expect(game.world.requests).toHaveLength(1);
    game.track("tutorial_start");
    release();
    await settle();
    expect(await game.waiting()).toEqual(["tutorial_start"]);
    expect((await game.saved()).queue.heldSessionEnd).not.toBeNull();
  });

  it.each<[string, Answer]>([
    ["a 401", async () => answer(401)],
    ["a 500", async () => answer(500)],
    ["a failed connection", async () => Promise.reject(new Error("offline"))],
    [
      "a fetch that throws",
      () => {
        throw new Error("no fetch");
      },
    ],
  ])("keeps the list after %s and waits for the next moment", async (_what, respond) => {
    const game = await started();
    game.world.respond = respond;
    for (let i = 0; i < 25; i += 1) game.track("run_start");
    await settle();
    game.track("run_start");
    await settle();
    expect(game.world.requests).toHaveLength(1);
    expect(await game.waiting()).toHaveLength(27);

    const ids = game.world.requests[0].batch.map((entry) => entry.uuid);
    game.world.respond = accept;
    game.track("session_start");
    await settle();
    expect(game.world.requests).toHaveLength(2);
    expect(game.world.requests[1].batch.slice(0, ids.length).map((entry) => entry.uuid)).toEqual(
      ids,
    );
    expect(await game.waiting()).toEqual([]);
  });

  it.each([400, 402, 413, 415])(
    "drops what was sent after a %i, which PostHog says to never send again",
    async (status) => {
      const game = await started();
      game.world.respond = async () => {
        game.track("tutorial_start"); // recorded while the request was on its way
        return answer(status);
      };
      game.track("run_start", "session_start");
      await settle();
      expect(game.world.requests[0].batch.map((entry) => entry.event)).toEqual([
        "day_active",
        "run_start",
      ]);
      expect(await game.waiting()).toEqual(["tutorial_start"]);
    },
  );

  it.each([401, 404, 408, 429, 503])("tries again later after a %i", async (status) => {
    const game = await started();
    game.world.respond = async () => answer(status);
    game.track("run_start", "session_start");
    await settle();
    expect(await game.waiting()).toEqual(["day_active", "run_start"]);
  });

  it("never holds more than 200 against a server that always refuses", async () => {
    const game = await started();
    game.world.respond = async () => answer(500);
    for (let i = 0; i < 230; i += 1) game.track("run_start");
    await settle();
    expect(await game.waiting()).toHaveLength(200);
    expect(game.world.requests).toHaveLength(1);
    game.world.now += 8 * DAY;
    game.world.respond = accept;
    game.track("session_start");
    await settle();
    expect(game.world.requests[1].batch.map((entry) => entry.event)).toEqual(["day_active"]);
  });

  it("sends again only what the server asks for again", async () => {
    const game = await started();
    game.world.respond = async (body) =>
      answer(200, {
        results: {
          [body.batch[0].uuid]: { result: "retry", details: "not_persisted" },
          [body.batch[1].uuid]: { result: "drop" },
          [body.batch[2].uuid]: { result: "ok" },
        },
      });
    game.track("run_start", "tutorial_start", "session_start");
    await settle();
    expect(await game.waiting()).toEqual(["day_active"]);
  });

  it("counts an accepted request without a readable answer as sent", async () => {
    const game = await started();
    game.world.respond = async () => ({
      ok: true,
      status: 200,
      json: async () => Promise.reject(new Error("not JSON")),
    });
    game.track("run_start", "session_start");
    await settle();
    expect(await game.waiting()).toEqual([]);
  });

  it("gives up on a request without an answer after 8 seconds", async () => {
    jest.useFakeTimers();
    try {
      const game = await started();
      let signal: AbortSignal | undefined;
      const service = createStatisticsService({
        storage: game.storage,
        config: CONFIG,
        kind: "test",
        build: "34",
        now: () => NOON,
        fetch: ((_url: string, init: RequestInit) => {
          signal = init.signal ?? undefined;
          return new Promise(() => {});
        }) as unknown as typeof fetch,
      });
      await service.start();
      service.track({ name: "run_start" });
      const flushed = jest.fn();
      void service.flush().then(flushed);
      await jest.advanceTimersByTimeAsync(7_999);
      expect(flushed).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(flushed).toHaveBeenCalled();
      expect(signal?.aborted).toBe(true);
      expect(await game.waiting()).toEqual(["day_active", "run_start"]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("gives every event its own random id", async () => {
    const game = await started();
    for (let i = 0; i < 19; i += 1) game.track("run_start");
    await settle();
    const ids = game.world.requests[0].batch.map((entry) => entry.uuid);
    expect(new Set(ids).size).toBe(20);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
});

describe("the switch", () => {
  it("stops recording at once and empties the list, but keeps the day count", async () => {
    const game = await started();
    game.track("run_start", sessionEnd(5));
    await settle();
    await game.service.setEnabled(false);
    game.track("run_start", sessionEnd(5), "session_start");
    game.world.requests.length = 0;
    await game.service.flush();
    await settle();
    expect(game.world.requests).toEqual([]);
    expect(await game.saved()).toEqual({
      enabled: false,
      day: { firstOpenDate: "2026-12-25", lastRecordedDay: 0 },
      queue: { events: [], heldSessionEnd: null },
    });
  });

  it("keeps the list empty when an answer arrives after it was turned off", async () => {
    for (const status of [200, 500]) {
      const game = await started();
      let release = () => {};
      game.world.respond = async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return answer(status);
      };
      game.track("run_start", "session_start");
      await settle();
      await game.service.setEnabled(false);
      release();
      await settle();
      expect(await game.saved()).toMatchObject({
        enabled: false,
        queue: { events: [], heldSessionEnd: null },
      });
    }
  });

  it("starts again without telling anyone", async () => {
    const game = await started();
    await game.service.setEnabled(false);
    await game.service.setEnabled(true);
    game.track("session_start");
    await settle();
    expect(game.sent()).toEqual(["day_active"]);
    expect((await game.saved()).enabled).toBe(true);
  });

  it("does not add the length of a session from before it was turned off", async () => {
    const game = await started();
    game.track("session_start", sessionEnd(60_000), "session_start");
    await game.service.setEnabled(false);
    await game.service.setEnabled(true);
    game.track(sessionEnd(7));
    await settle();
    expect((await game.saved()).queue.heldSessionEnd?.properties).toEqual({ durationMs: 7 });
  });
});

describe("a phone that will not save", () => {
  it("never makes the game throw, and saves at the next chance", async () => {
    const game = await started();
    const write = game.storage.setItem;
    game.storage.setItem = async () => {
      throw new Error("full");
    };
    expect(() => game.track("run_start", "session_start")).not.toThrow();
    await expect(game.service.setEnabled(false)).resolves.toBeUndefined();
    await expect(game.service.flush()).resolves.toBeUndefined();
    game.storage.setItem = write;
    game.track("piece_selected");
    await settle();
    expect((await game.saved()).enabled).toBe(false);
  });

  it("writes only when something changed", async () => {
    const game = await started();
    game.track("run_start");
    await settle();
    const write = jest.spyOn(game.storage, "setItem");
    game.track("piece_selected", "piece_placed", "line_clear");
    await settle();
    expect(write).not.toHaveBeenCalled();
  });

  it("does not let an older save land after a newer one", async () => {
    const game = await started();
    const write = game.storage.setItem;
    const releases: (() => void)[] = [];
    game.storage.setItem = async (key, value) => {
      await new Promise<void>((resolve) => releases.push(resolve));
      await write(key, value);
    };
    game.track("run_start");
    const off = game.service.setEnabled(false);
    await settle();
    expect(releases).toHaveLength(1);
    releases[0]();
    await settle();
    releases[1]();
    await off;
    expect(await game.saved()).toMatchObject({ enabled: false, queue: { events: [] } });
  });
});

describe("without a project key", () => {
  it("sends nothing and saves only the choice", async () => {
    const game = await started({ config: { ...CONFIG, projectKey: null } });
    game.track("session_start", "run_start", sessionEnd(5));
    await game.service.flush();
    await settle();
    expect(game.world.requests).toEqual([]);
    expect(game.storage.store.has(STORAGE_KEYS.statistics)).toBe(false);
    expect(game.service.isEnabled()).toBe(true);

    await game.service.setEnabled(false);
    expect(await game.saved()).toEqual({
      enabled: false,
      day: null,
      queue: { events: [], heldSessionEnd: null },
    });
  });
});
