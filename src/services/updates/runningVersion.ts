import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Updates from "expo-updates";

/** Which version of the game is running. `build` is the installed file's build
 *  number; a pushed version runs inside that same build. */
export type RunningVersion =
  /** Updates are off: development and production builds. */
  | { build: string | null; source: "updates-off" }
  /** A test build running what it was installed with. */
  | { build: string | null; source: "installed" }
  /** A test build running a version that arrived over the air. */
  | { build: string | null; source: "pushed"; publishedAt: Date | null; note: string | null };

export function readRunningVersion(): RunningVersion {
  const build = Application.nativeBuildVersion ?? null;
  if (!Updates.isEnabled) return { build, source: "updates-off" };
  if (Updates.isEmbeddedLaunch) return { build, source: "installed" };
  // Expo does not hand the push's message to the app, so the push script puts
  // it in the pushed configuration (see app.config.ts).
  const note: unknown = Constants.expoConfig?.extra?.testUpdateNote;
  return {
    build,
    source: "pushed",
    publishedAt: Updates.createdAt ?? null,
    note: typeof note === "string" && note !== "" ? note : null,
  };
}
