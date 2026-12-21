import { uptimeMs as nativeUptimeMs } from "../../../modules/candy-stage";
import { DAILY_TIME_CHECK_INTERVAL_MS } from "../../config/daily";
import type { ClockService } from "./ClockService";
import { fetchInternetTime } from "./internetTime";

export type DeviceClockDeps = {
  now: () => number;
  uptimeMs: () => number | null;
  utcOffsetMinutes: () => number;
  internetTime: () => Promise<number | null>;
};

const DEVICE: DeviceClockDeps = {
  now: () => Date.now(),
  uptimeMs: nativeUptimeMs,
  utcOffsetMinutes: () => -new Date().getTimezoneOffset(),
  internetTime: () => fetchInternetTime(),
};

/**
 * The phone's clocks. Internet time is asked for at most once per
 * `DAILY_TIME_CHECK_INTERVAL_MS` while the phone stays switched on; in
 * between, `netMs` is null and the date guard counts on from its last
 * confirmed time. Without a time-since-switched-on counter it asks every time.
 */
export function createDeviceClock(deps: DeviceClockDeps = DEVICE): ClockService {
  let lastCheckUptime: number | null = null;
  return {
    async read() {
      const uptime = deps.uptimeMs();
      const recent =
        uptime !== null &&
        lastCheckUptime !== null &&
        uptime >= lastCheckUptime &&
        uptime - lastCheckUptime < DAILY_TIME_CHECK_INTERVAL_MS;
      const netMs = recent ? null : await deps.internetTime();
      if (netMs !== null) {
        lastCheckUptime = uptime;
      }
      return {
        wallMs: deps.now(),
        uptimeMs: uptime,
        utcOffsetMinutes: deps.utcOffsetMinutes(),
        netMs,
      };
    },
  };
}
