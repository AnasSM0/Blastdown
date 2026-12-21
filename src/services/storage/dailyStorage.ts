import { STORAGE_KEYS } from "./keys";
import { parseDaily, pruneDailyResults, type PersistedDaily } from "./schemas";
import type { StorageService } from "./StorageService";

/** Load the Daily record, always returning a valid one. */
export async function loadDaily(storage: StorageService): Promise<PersistedDaily> {
  return parseDaily(await storage.getItem(STORAGE_KEYS.daily));
}

/** Persist the whole Daily record, dropping results older than the keep window. */
export async function saveDaily(storage: StorageService, daily: PersistedDaily): Promise<void> {
  await storage.setItem(
    STORAGE_KEYS.daily,
    JSON.stringify({ ...daily, results: pruneDailyResults(daily.results) }),
  );
}
