import type { ReminderService } from "./ReminderService";

/** For platforms without notifications: never allowed, schedules nothing. */
export function createNoopReminderService(): ReminderService {
  return {
    async requestPermission() {
      return false;
    },
    async replaceAll() {},
  };
}
