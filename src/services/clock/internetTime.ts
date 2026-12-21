import { DAILY_TIME_CHECK_TIMEOUT_MS, DAILY_TIME_SOURCE_URL } from "../../config/daily";

/**
 * Ask the public time source what time it is, from its answer's Date header.
 * The request is a bare HEAD: no body, no headers of the game's own, no
 * cookies, no query string. Null when offline, slow, failed or unreadable;
 * it never throws.
 */
export async function fetchInternetTime(fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve(null);
    }, DAILY_TIME_CHECK_TIMEOUT_MS);
  });
  const request = (async (): Promise<number | null> => {
    try {
      const response = await fetchImpl(DAILY_TIME_SOURCE_URL, {
        method: "HEAD",
        credentials: "omit",
        ...(controller ? { signal: controller.signal } : {}),
      });
      const header = response.headers.get("date");
      if (!header) {
        return null;
      }
      const ms = Date.parse(header);
      return Number.isFinite(ms) ? ms : null;
    } catch {
      return null;
    }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
