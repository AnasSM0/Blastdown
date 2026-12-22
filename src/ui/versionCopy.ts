import type { RunningVersion } from "../services/updates";
import { MONTHS } from "./dailyCopy";

const twoDigits = (value: number): string => String(value).padStart(2, "0");

/** `23 Dec 2026, 14:05`, in the phone's own time. */
function dateAndTime(date: Date): string {
  const day = `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`;
  return `${day}, ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

/** What Settings says about the running version, one entry a line. */
export function versionLines(version: RunningVersion): string[] {
  const build = `Build ${version.build ?? "unknown"}`;
  switch (version.source) {
    case "updates-off":
      return [build];
    case "installed":
      return [build, "As installed, no update yet"];
    case "pushed": {
      const { publishedAt, note } = version;
      return [
        build,
        publishedAt ? `Updated ${dateAndTime(publishedAt)}` : "Updated",
        ...(note ? [note] : []),
      ];
    }
  }
}
