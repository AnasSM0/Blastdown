/** Local reminders for the Daily. Nothing leaves the device: no push token is
 *  requested and no server is involved. */
export interface ReminderService {
  /** Ask the system for permission to show notifications, once. True when allowed. */
  requestPermission(): Promise<boolean>;
  /** Cancel every reminder scheduled earlier, then schedule one at each time. */
  replaceAll(atEpochMs: readonly number[]): Promise<void>;
  /** Call `listener` when the player taps a reminder. Returns the unsubscribe. */
  onOpened?(listener: () => void): () => void;
}
