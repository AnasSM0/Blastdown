import type { ClockReading } from "../../domain/daily/dateGuard";

/** Reads the clocks the Daily's date guard needs. `netMs` is null when
 *  offline, timed out or failed; reading never throws. */
export interface ClockService {
  read(): Promise<ClockReading>;
}
