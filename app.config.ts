import type { ExpoConfig } from "expo/config";

import testUpdates from "./src/config/testUpdates.json";

/** The three build kinds. Any other name is refused: a misspelt one used to
 *  make a development config, whose stand-in advertisements grant every
 *  reward with nothing shown (playtest finding F2, 2027-01-01). Unset is a
 *  local development build. */
const APP_ENVS = ["development", "preview", "production"] as const;
const APP_ENV = process.env.EXPO_PUBLIC_APP_ENV ?? "development";
if (!(APP_ENVS as readonly string[]).includes(APP_ENV)) {
  throw new Error(
    `EXPO_PUBLIC_APP_ENV must be one of ${APP_ENVS.join(", ")} (or unset for development), not ${JSON.stringify(APP_ENV)}.`,
  );
}
const IS_PRODUCTION = APP_ENV === "production";
/** The builds installed by hand for testing. Only they take updates over the
 *  air; see docs/superpowers/specs/2026-12-23-test-updates-design.md. */
const IS_TEST_BUILD = APP_ENV === "preview";
/** Which update track a test build follows. Unset: the owner's phone's track
 *  (channel `test`). `closed`: the Google Play closed test's own track, so a
 *  pushed version reaches its testers only when pushed there (the owner's
 *  choice of 2027-01-01, "Yes, own channel"). Anything else stops the config,
 *  as does the track on a build that is not a test build. */
const UPDATE_TRACK = process.env.BLASTDOWN_UPDATE_TRACK;
if (UPDATE_TRACK !== undefined && (UPDATE_TRACK !== "closed" || !IS_TEST_BUILD)) {
  throw new Error(
    `BLASTDOWN_UPDATE_TRACK may only be "closed", and only with EXPO_PUBLIC_APP_ENV=preview; got ${JSON.stringify(UPDATE_TRACK)} with ${JSON.stringify(APP_ENV)}.`,
  );
}
const IS_CLOSED_TRACK = UPDATE_TRACK === "closed";
// Read only for the closed track: Expo's fingerprint counts every file the
// configuration loads, so a test-track configuration that loaded this file
// would no longer match the phone-level parts of build 35.
const updateTrack: typeof testUpdates = IS_CLOSED_TRACK
  ? (require("./src/config/closedTestUpdates.json") as typeof testUpdates)
  : testUpdates;
const BUILD_PLATFORM = process.env.BLASTDOWN_BUILD_PLATFORM;

if (BUILD_PLATFORM !== undefined && BUILD_PLATFORM !== "android" && BUILD_PLATFORM !== "ios") {
  throw new Error("BLASTDOWN_BUILD_PLATFORM must be either android or ios when set.");
}

// Google's published sample AdMob app IDs. Safe to use in development and
// preview builds. Production builds must supply real IDs via environment
// configuration (see docs/DECISIONS.md and BUILD_SPEC.md section 11.6).
const TEST_ADMOB_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const TEST_ADMOB_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";
const GOOGLE_TEST_ADMOB_PUBLISHER = "ca-app-pub-3940256099942544";

function requireProductionAppId(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Production ${BUILD_PLATFORM ?? "multi-platform"} config requires ${name}.`);
  }
  if (value.startsWith(GOOGLE_TEST_ADMOB_PUBLISHER) || !/^ca-app-pub-\d{16}~\d{10}$/.test(value)) {
    throw new Error(`${name} must be a valid non-test AdMob App ID in production.`);
  }
  return value;
}

function optionalProductionUnitId(name: string, value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith(GOOGLE_TEST_ADMOB_PUBLISHER) || !/^ca-app-pub-\d{16}\/\d{10}$/.test(value)) {
    throw new Error(`${name} must be a valid non-test AdMob ad unit ID in production.`);
  }
  return value;
}

let androidAppId: string | undefined;
let iosAppId: string | undefined;
let rewardedFreezeUnitId: string | null = null;
let rewardedDefuseUnitId: string | null = null;
let rewardedContinueUnitId: string | null = null;
let rewardedUndoUnitId: string | null = null;
let rewardedStreakRestoreUnitId: string | null = null;
let interstitialUnitId: string | null = null;
/** Unit variables a production build was made without: each such
 *  advertisement is unavailable in that build. */
const missingUnitIds: string[] = [];
function productionUnitId(name: string): string | null {
  const unitId = optionalProductionUnitId(name, process.env[name]);
  if (unitId === null) missingUnitIds.push(name);
  return unitId;
}
if (IS_PRODUCTION) {
  if (BUILD_PLATFORM !== "ios") {
    androidAppId = requireProductionAppId("ADMOB_ANDROID_APP_ID", process.env.ADMOB_ANDROID_APP_ID);
    rewardedFreezeUnitId = productionUnitId("ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID");
    rewardedDefuseUnitId = productionUnitId("ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID");
    rewardedContinueUnitId = productionUnitId("ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID");
    rewardedUndoUnitId = productionUnitId("ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID");
    rewardedStreakRestoreUnitId = productionUnitId("ADMOB_ANDROID_REWARDED_STREAK_RESTORE_UNIT_ID");
    interstitialUnitId = productionUnitId("ADMOB_ANDROID_INTERSTITIAL_UNIT_ID");
  }
  if (BUILD_PLATFORM !== "android") {
    iosAppId = requireProductionAppId("ADMOB_IOS_APP_ID", process.env.ADMOB_IOS_APP_ID);
    rewardedFreezeUnitId = productionUnitId("ADMOB_IOS_REWARDED_FREEZE_UNIT_ID");
    rewardedDefuseUnitId = productionUnitId("ADMOB_IOS_REWARDED_DEFUSE_UNIT_ID");
    rewardedContinueUnitId = productionUnitId("ADMOB_IOS_REWARDED_CONTINUE_UNIT_ID");
    rewardedUndoUnitId = productionUnitId("ADMOB_IOS_REWARDED_UNDO_UNIT_ID");
    rewardedStreakRestoreUnitId = productionUnitId("ADMOB_IOS_REWARDED_STREAK_RESTORE_UNIT_ID");
    interstitialUnitId = productionUnitId("ADMOB_IOS_INTERSTITIAL_UNIT_ID");
  }
  // Each stays optional (a missing one is unavailable, never a test unit), but
  // the build says which are missing (playtest finding F3, 2027-01-01). To
  // stderr, so tools that read the config from stdout are not disturbed.
  if (missingUnitIds.length > 0) {
    console.warn(
      `Production ${BUILD_PLATFORM ?? "multi-platform"} config has no AdMob unit for: ${missingUnitIds.join(", ")}. Those advertisements will be unavailable in this build.`,
    );
  }
} else {
  androidAppId = process.env.ADMOB_ANDROID_APP_ID ?? TEST_ADMOB_ANDROID_APP_ID;
  iosAppId = process.env.ADMOB_IOS_APP_ID ?? TEST_ADMOB_IOS_APP_ID;
}

const adMobPluginConfig: Record<string, string> = {};
if (androidAppId) adMobPluginConfig.androidAppId = androidAppId;
if (iosAppId) adMobPluginConfig.iosAppId = iosAppId;

/** The EAS project this repository builds as: `@anassm0/blastdown`. Written by
 *  hand because `eas init` cannot edit a dynamic `app.config.ts` — it creates
 *  the project remotely and then asks for the link to be made here. Changing it
 *  points builds at a different EAS project, so it is a constant, not an env
 *  var. */
const EAS_PROJECT_ID = "12dff6d2-1121-40b4-bc34-e0b481285266";

/** The runtime version is written by hand rather than taken from Expo's
 *  fingerprint policy: `android/` is git-ignored here, so that policy treats it
 *  as generated and leaves it out, and a hand-made change to it would not be
 *  noticed. `scripts/test-updates.cjs` compares the phone-level parts instead. */
const updatesConfig: Pick<ExpoConfig, "updates" | "runtimeVersion"> = IS_TEST_BUILD
  ? {
      runtimeVersion: updateTrack.runtimeVersion,
      updates: {
        enabled: true,
        url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
        checkAutomatically: "ON_LOAD",
        fallbackToCacheTimeout: updateTrack.launchWaitMs,
        requestHeaders: { "expo-channel-name": updateTrack.channel },
      },
    }
  : { updates: { enabled: false } };

/** Set by the push script only, so Settings can say what a pushed version is. */
const testUpdateNote = IS_TEST_BUILD ? process.env.BLASTDOWN_TEST_UPDATE_NOTE : undefined;

const config: ExpoConfig = {
  ...updatesConfig,
  name: "BlastDown",
  slug: "blastdown",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "blastdown",
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.blastdown.app",
  },
  android: {
    package: "com.blastdown.app",
    // BlastDown only plays packaged audio. These permissions are contributed
    // by broad Expo library manifests but are not used by the release app.
    blockedPermissions: [
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.RECORD_AUDIO",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      // Added by the reminder library (expo-notifications) and its
      // dependencies and not used: the Daily reminder is local and needs only
      // POST_NOTIFICATIONS and RECEIVE_BOOT_COMPLETED. Push messages
      // (firebase-messaging):
      "com.google.android.c2dm.permission.RECEIVE",
      // Install referrer (expo-application; never called):
      "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
      // Launcher badges (ShortcutBadger):
      "android.permission.READ_APP_BADGE",
      "com.anddoes.launcher.permission.UPDATE_COUNT",
      "com.htc.launcher.permission.READ_SETTINGS",
      "com.htc.launcher.permission.UPDATE_SHORTCUT",
      "com.huawei.android.launcher.permission.CHANGE_BADGE",
      "com.huawei.android.launcher.permission.READ_SETTINGS",
      "com.huawei.android.launcher.permission.WRITE_SETTINGS",
      "com.majeur.launcher.permission.UPDATE_BADGE",
      "com.oppo.launcher.permission.READ_SETTINGS",
      "com.oppo.launcher.permission.WRITE_SETTINGS",
      "com.sec.android.provider.badge.permission.READ",
      "com.sec.android.provider.badge.permission.WRITE",
      "com.sonyericsson.home.permission.BROADCAST_BADGE",
      "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
      "me.everything.badger.permission.BADGE_COUNT_READ",
      "me.everything.badger.permission.BADGE_COUNT_WRITE",
    ],
    adaptiveIcon: {
      // The approved icon's corner colour, measured by scripts/make-icons.py.
      backgroundColor: "#01094E",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: "./assets/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-asset",
    [
      "expo-audio",
      {
        recordAudioAndroid: false,
        enableBackgroundRecording: false,
        enableBackgroundPlayback: false,
      },
    ],
    [
      "expo-font",
      // Built in, not loaded at start: the first screen is measured before a
      // loaded font arrives, and its labels then lose their last word.
      {
        fonts: [
          "./node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf",
          "./node_modules/@expo-google-fonts/nunito/700Bold/Nunito_700Bold.ttf",
          "./node_modules/@expo-google-fonts/nunito/800ExtraBold/Nunito_800ExtraBold.ttf",
        ],
      },
    ],
    "expo-status-bar",
    [
      "expo-splash-screen",
      // The plugin removes its default picture once it is configured, and the
      // Android build then fails without one, so colour and picture go together.
      { backgroundColor: "#2B3BB5", image: "./assets/blocks/amber.png", imageWidth: 56 },
    ],
    ["react-native-google-mobile-ads", adMobPluginConfig],
    // Local Daily reminders only; no push service is configured. The white
    // reminder icon is drawn by scripts/make-icons.py; the colour is the game's
    // amber (colors.accent in src/ui/theme.ts).
    ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#FFC24B" }],
    // The closed track is made by Expo's cloud build from a fresh prebuild, so
    // what the hand-kept android/ holds must come from here. Only that track:
    // the test track's configuration stays exactly as build 35's.
    ...(IS_CLOSED_TRACK ? ["./plugins/withGradleMetaspace"] : []),
  ],
  extra: {
    appEnv: APP_ENV,
    ...(testUpdateNote ? { testUpdateNote } : {}),
    adMobRewardedUnitIds: {
      rewarded_freeze: rewardedFreezeUnitId,
      rewarded_defuse: rewardedDefuseUnitId,
      rewarded_continue: rewardedContinueUnitId,
      rewarded_undo: rewardedUndoUnitId,
      rewarded_streak_restore: rewardedStreakRestoreUnitId,
    },
    // The advertisement between runs (stage 4a). Test builds use Google's
    // sample unit instead (src/services/ads/defaultAdService.ts).
    adMobInterstitialUnitId: interstitialUnitId,
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
};

export default config;
