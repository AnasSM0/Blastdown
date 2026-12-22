import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";

import {
  REMINDER_BODY,
  REMINDER_CHANNEL_ID,
  REMINDER_CHANNEL_NAME,
  REMINDER_TITLE,
} from "../../config/daily";
import type { ReminderService } from "./ReminderService";

/**
 * Shows the system prompt and gives its answer. On Android 16 the request's
 * promise was seen never to settle after Allow, so the answer is also read
 * again once the app is back in front after the prompt covered it; whichever
 * comes first wins.
 */
function askOnce(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let left = false;
    const finish = (granted: boolean) => {
      if (settled) return;
      settled = true;
      subscription.remove();
      resolve(granted);
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        left = true;
        return;
      }
      if (!left) return;
      Notifications.getPermissionsAsync().then(
        (current) => finish(current.granted),
        () => finish(false),
      );
    });
    Notifications.requestPermissionsAsync().then(
      (asked) => finish(asked.granted),
      () => finish(false),
    );
  });
}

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
      return askOnce();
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
