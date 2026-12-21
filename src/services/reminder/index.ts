import { Platform } from "react-native";

import { createNoopReminderService } from "./NoopReminderService";
import type { ReminderService } from "./ReminderService";

export { planReminders } from "./planReminders";
export { createNoopReminderService } from "./NoopReminderService";
export type { ReminderService } from "./ReminderService";

let shared: ReminderService | null = null;

/** The app's one reminder service: local notifications on Android and iOS,
 *  nothing elsewhere. The native module is loaded only when first asked for. */
export function getDefaultReminderService(): ReminderService {
  if (shared) return shared;
  if (Platform.OS === "android" || Platform.OS === "ios") {
    const expo =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("./ExpoReminderService") as typeof import("./ExpoReminderService");
    shared = expo.createExpoReminderService();
  } else {
    shared = createNoopReminderService();
  }
  return shared;
}
