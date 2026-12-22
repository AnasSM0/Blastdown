import { DAILY_TIME_CHECK_TIMEOUT_MS, DAILY_TIME_SOURCE_URL } from "../../../src/config/daily";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { bootCount, uptimeMs } from "../../../modules/candy-stage";
import { createDeviceClock } from "../../../src/services/clock/deviceClock";
import { fetchInternetTime } from "../../../src/services/clock/internetTime";

type Call = { url: string; init: RequestInit | undefined };

function fakeFetch(response: () => Promise<Response>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const impl = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return response();
  }) as unknown as typeof fetch;
  return { fetch: impl, calls };
}

function withDate(date: string | null): Response {
  return {
    ok: true,
    status: 204,
    headers: { get: (name: string) => (name.toLowerCase() === "date" ? date : null) },
  } as unknown as Response;
}

describe("internet time", () => {
  it("reads the instant from the Date header", async () => {
    const { fetch } = fakeFetch(async () => withDate("Tue, 22 Dec 2026 10:00:00 GMT"));
    expect(await fetchInternetTime(fetch)).toBe(Date.UTC(2026, 11, 22, 10, 0));
  });

  it("asks with HEAD, no body and no headers, at a URL with no query string", async () => {
    const { fetch, calls } = fakeFetch(async () => withDate("Tue, 22 Dec 2026 10:00:00 GMT"));
    await fetchInternetTime(fetch);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(DAILY_TIME_SOURCE_URL);
    expect(calls[0].url).toMatch(/^https:\/\//);
    expect(calls[0].url).not.toContain("?");
    expect(calls[0].init?.method).toBe("HEAD");
    expect(calls[0].init?.body).toBeUndefined();
    expect(calls[0].init?.headers).toBeUndefined();
    expect(calls[0].init?.cache).toBeUndefined();
    expect(calls[0].init?.credentials).toBe("omit");
  });

  it.each<[string, () => Promise<Response>]>([
    ["a rejected request", async () => Promise.reject(new Error("offline"))],
    ["a missing header", async () => withDate(null)],
    ["an unreadable header", async () => withDate("not a date")],
  ])("gives null for %s and throws nothing", async (_label, response) => {
    const { fetch } = fakeFetch(response);
    await expect(fetchInternetTime(fetch)).resolves.toBeNull();
  });

  it("gives null when the answer is too slow", async () => {
    jest.useFakeTimers();
    try {
      const { fetch } = fakeFetch(() => new Promise<Response>(() => undefined));
      const pending = fetchInternetTime(fetch);
      jest.advanceTimersByTime(DAILY_TIME_CHECK_TIMEOUT_MS + 1);
      await expect(pending).resolves.toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("the device clock", () => {
  it("asks internet time at most once per interval while the phone stays on", async () => {
    let uptime = 1_000;
    const internetTime = jest.fn(async () => 5_000);
    const clock = createDeviceClock({
      now: () => 9_000,
      uptimeMs: () => uptime,
      bootCount: () => 3,
      utcOffsetMinutes: () => 60,
      internetTime,
    });
    expect(await clock.read()).toEqual({
      wallMs: 9_000,
      uptimeMs: 1_000,
      bootCount: 3,
      utcOffsetMinutes: 60,
      netMs: 5_000,
    });
    uptime += 60_000;
    expect((await clock.read()).netMs).toBeNull();
    uptime += 30 * 60_000;
    expect((await clock.read()).netMs).toBe(5_000);
    expect(internetTime).toHaveBeenCalledTimes(2);
  });

  it("asks every time without an uptime counter, and after a failure", async () => {
    const internetTime = jest.fn(async () => null);
    const clock = createDeviceClock({
      now: () => 1,
      uptimeMs: () => null,
      bootCount: () => null,
      utcOffsetMinutes: () => 0,
      internetTime,
    });
    await clock.read();
    await clock.read();
    expect(internetTime).toHaveBeenCalledTimes(2);
  });

  it("reads the time since switched on from the Android module", () => {
    const kotlin = readFileSync(
      join(
        __dirname,
        "../../../modules/candy-stage/android/src/main/java/com/blastdown/candystage/CandyStageModule.kt",
      ),
      "utf8",
    );
    expect(kotlin).toContain('Function("uptimeMs") { SystemClock.elapsedRealtime().toDouble() }');
  });

  // The internet wait can take seconds: the clock, the time since switched on
  // and the boot count are read together after it, so they describe one moment.
  it("reads the phone's clocks after the internet answer arrives", async () => {
    let wall = 1_000;
    let uptime = 50_000;
    let boot = 4;
    const clock = createDeviceClock({
      now: () => wall,
      uptimeMs: () => uptime,
      bootCount: () => boot,
      utcOffsetMinutes: () => 0,
      internetTime: async () => {
        wall += 4_000;
        uptime += 4_000;
        boot += 1;
        return 77_000;
      },
    });
    expect(await clock.read()).toEqual({
      wallMs: 5_000,
      uptimeMs: 54_000,
      bootCount: 5,
      utcOffsetMinutes: 0,
      netMs: 77_000,
    });
  });

  it("reads the boot count from the Android module, null on any failure", () => {
    const kotlin = readFileSync(
      join(
        __dirname,
        "../../../modules/candy-stage/android/src/main/java/com/blastdown/candystage/CandyStageModule.kt",
      ),
      "utf8",
    );
    expect(kotlin).toContain('Function("bootCount")');
    expect(kotlin).toContain("Settings.Global.BOOT_COUNT");
    expect(bootCount()).toBeNull();
  });

  it("has no uptime counter under test", () => {
    expect(uptimeMs()).toBeNull();
  });
});
