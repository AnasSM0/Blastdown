import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import {
  REMINDER_BODY,
  REMINDER_CHANNEL_ID,
  REMINDER_CHANNEL_NAME,
  REMINDER_TITLE,
} from "../../config/daily";
import type { ReminderService } from "./ReminderService";

/** Local notifications through expo-notifications. Only scheduled reminders
 *  are used: no push token is requested, so nothing is sent anywhere. */
export function createExpoReminderService(): ReminderService {
  let channel: Promise<unknown> | null = null;
  const ensureChannel = (): Promise<unknown> => {
    if (Platform.OS !== "android") return Promise.resolve();
    channel ??= Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: REMINDER_CHANNEL_NAME,
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    return channel;
  };

  return {
    async requestPermission() {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return true;
      if (!current.canAskAgain) return false;
      // Android 13+ asks only once a channel exists.
      await ensureChannel();
      const asked = await Notifications.requestPermissionsAsync();
      return asked.granted;
    },
    async replaceAll(atEpochMs) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (atEpochMs.length === 0) return;
      await ensureChannel();
      for (const date of atEpochMs) {
        await Notifications.scheduleNotificationAsync({
          content: { title: REMINDER_TITLE, body: REMINDER_BODY },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date,
            channelId: REMINDER_CHANNEL_ID,
          },
        });
      }
    },
    onOpened(listener) {
      const subscription = Notifications.addNotificationResponseReceivedListener(() => listener());
      return () => subscription.remove();
    },
  };
}
