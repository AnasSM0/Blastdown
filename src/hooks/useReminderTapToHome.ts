import { useRouter } from "expo-router";
import { useEffect } from "react";

import type { ReminderService } from "../services/reminder/ReminderService";

/** Tapping a Daily reminder opens the app at Home, wherever it was left. */
export function useReminderTapToHome(service: ReminderService): void {
  const router = useRouter();
  useEffect(() => service.onOpened?.(() => router.navigate("/")), [router, service]);
}
