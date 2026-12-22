import {
  bootCount as nativeBootCount,
  uptimeMs as nativeUptimeMs,
} from "../../../modules/candy-stage";
import { DAILY_TIME_CHECK_INTERVAL_MS } from "../../config/daily";
import type { ClockService } from "./ClockService";
import { fetchInternetTime } from "./internetTime";

export type DeviceClockDeps = {
  now: () => number;
  uptimeMs: () => number | null;
  bootCount: () => number | null;
  utcOffsetMinutes: () => number;
  internetTime: () => Promise<number | null>;
};

const DEVICE: DeviceClockDeps = {
  now: () => Date.now(),
  uptimeMs: nativeUptimeMs,
  bootCount: nativeBootCount,
  utcOffsetMinutes: () => -new Date().getTimezoneOffset(),
  internetTime: () => fetchInternetTime(),
};

/**
 * The phone's clocks. Internet time is asked for at most once per
 * `DAILY_TIME_CHECK_INTERVAL_MS` while the phone stays switched on; in
 * between, `netMs` is null and the date guard counts on from its anchor.
 * Without a time-since-switched-on counter it asks every time. The clock, the
 * time since switched on and the boot count are read together after the
 * internet answer, so they describe one moment.
 */
export function createDeviceClock(deps: DeviceClockDeps = DEVICE): ClockService {
  let lastCheckUptime: number | null = null;
  return {
    async read() {
      const before = deps.uptimeMs();
      const recent =
        before !== null &&
        lastCheckUptime !== null &&
        before >= lastCheckUptime &&
        before - lastCheckUptime < DAILY_TIME_CHECK_INTERVAL_MS;
      const netMs = recent ? null : await deps.internetTime();
      const uptime = deps.uptimeMs();
      if (netMs !== null) {
        lastCheckUptime = uptime;
      }
      return {
        wallMs: deps.now(),
        uptimeMs: uptime,
        bootCount: deps.bootCount(),
        utcOffsetMinutes: deps.utcOffsetMinutes(),
        netMs,
      };
    },
  };
}
