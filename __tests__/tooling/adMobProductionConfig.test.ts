/* eslint-disable @typescript-eslint/no-require-imports */
import type { ExpoConfig } from "expo/config";

const ENV_NAMES = [
  "EXPO_PUBLIC_APP_ENV",
  "BLASTDOWN_BUILD_PLATFORM",
  "ADMOB_ANDROID_APP_ID",
  "ADMOB_IOS_APP_ID",
  "ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID",
  "ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID",
  "ADMOB_IOS_REWARDED_FREEZE_UNIT_ID",
  "ADMOB_IOS_REWARDED_DEFUSE_UNIT_ID",
  "ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID",
  "ADMOB_ANDROID_INTERSTITIAL_UNIT_ID",
  "ADMOB_IOS_REWARDED_CONTINUE_UNIT_ID",
  "ADMOB_IOS_INTERSTITIAL_UNIT_ID",
  "ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID",
  "ADMOB_ANDROID_REWARDED_STREAK_RESTORE_UNIT_ID",
  "ADMOB_IOS_REWARDED_UNDO_UNIT_ID",
  "ADMOB_IOS_REWARDED_STREAK_RESTORE_UNIT_ID",
] as const;

const ANDROID_APP_ID = "ca-app-pub-1111111111111111~2222222222";
const IOS_APP_ID = "ca-app-pub-3333333333333333~4444444444";
const FREEZE_UNIT_ID = "ca-app-pub-1111111111111111/5555555555";
const DEFUSE_UNIT_ID = "ca-app-pub-1111111111111111/6666666666";
const CONTINUE_UNIT_ID = "ca-app-pub-1111111111111111/7777777777";
const INTERSTITIAL_UNIT_ID = "ca-app-pub-1111111111111111/8888888888";
const UNDO_UNIT_ID = "ca-app-pub-1111111111111111/9999999999";
const STREAK_UNIT_ID = "ca-app-pub-1111111111111111/1212121212";

function loadConfig(environment: Partial<Record<(typeof ENV_NAMES)[number], string>>): ExpoConfig {
  for (const name of ENV_NAMES) delete process.env[name];
  Object.assign(process.env, environment);
  jest.resetModules();
  return (require("../../app.config") as { default: ExpoConfig }).default;
}

function adMobPlugin(config: ExpoConfig): Record<string, string> {
  const plugin = config.plugins?.find(
    (entry) => Array.isArray(entry) && entry[0] === "react-native-google-mobile-ads",
  );
  if (!Array.isArray(plugin) || typeof plugin[1] !== "object" || plugin[1] === null) {
    throw new Error("AdMob plugin configuration missing");
  }
  return plugin[1] as Record<string, string>;
}

/** Added by the reminder library and its dependencies and not used: push
 *  messages (firebase-messaging), the install referrer (expo-application, never
 *  called) and launcher badges (ShortcutBadger). The ads SDK declares none of
 *  them. */
const REMINDER_LIBRARY_EXTRAS = [
  "com.google.android.c2dm.permission.RECEIVE",
  "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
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
];

// Playtest finding F2 (2027-01-01): a misspelt environment name used to
// build a development config, whose stand-in advertisements grant every reward.
describe("the environment name", () => {
  afterEach(() => {
    for (const name of ENV_NAMES) delete process.env[name];
    jest.resetModules();
  });

  it.each(["", "prod", "Production", "production ", "staging", "dev"])("%p is refused", (name) => {
    expect(() => loadConfig({ EXPO_PUBLIC_APP_ENV: name })).toThrow(/EXPO_PUBLIC_APP_ENV/);
  });

  it.each(["development", "preview"])("%p is accepted", (name) => {
    expect(loadConfig({ EXPO_PUBLIC_APP_ENV: name }).extra?.appEnv).toBe(name);
  });

  it("unset means development", () => {
    expect(loadConfig({}).extra?.appEnv).toBe("development");
  });
});

describe("platform-scoped production AdMob config", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    // A production config names its missing units on stderr (F3).
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    for (const name of ENV_NAMES) delete process.env[name];
    jest.resetModules();
  });

  it("resolves Android production without an iOS App ID", () => {
    const config = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "android",
      ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
      ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID: FREEZE_UNIT_ID,
      ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID: DEFUSE_UNIT_ID,
    });

    expect(adMobPlugin(config)).toEqual({ androidAppId: ANDROID_APP_ID });
    expect(config.extra?.adMobRewardedUnitIds).toEqual({
      rewarded_freeze: FREEZE_UNIT_ID,
      rewarded_defuse: DEFUSE_UNIT_ID,
      rewarded_continue: null,
      rewarded_undo: null,
      rewarded_streak_restore: null,
    });
    expect(config.android?.blockedPermissions).toEqual(
      expect.arrayContaining([
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.RECORD_AUDIO",
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        ...REMINDER_LIBRARY_EXTRAS,
      ]),
    );
    // The local reminder needs only these two.
    expect(config.android?.blockedPermissions).not.toContain(
      "android.permission.POST_NOTIFICATIONS",
    );
    expect(config.android?.blockedPermissions).not.toContain(
      "android.permission.RECEIVE_BOOT_COMPLETED",
    );
    expect(config.plugins).toContainEqual([
      "expo-audio",
      {
        recordAudioAndroid: false,
        enableBackgroundRecording: false,
        enableBackgroundPlayback: false,
      },
    ]);
  });

  it("resolves iOS production without an Android App ID", () => {
    const config = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "ios",
      ADMOB_IOS_APP_ID: IOS_APP_ID,
    });

    expect(adMobPlugin(config)).toEqual({ iosAppId: IOS_APP_ID });
  });

  it("requires the selected platform App ID and rejects Google's test publisher", () => {
    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_IOS_APP_ID: IOS_APP_ID,
      }),
    ).toThrow("ADMOB_ANDROID_APP_ID");

    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_ANDROID_APP_ID: "ca-app-pub-3940256099942544~3347511713",
      }),
    ).toThrow("non-test AdMob App ID");
  });

  it("rejects malformed and Google-sample production rewarded unit IDs", () => {
    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
        ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID: "ca-app-pub-3940256099942544/5224354917",
      }),
    ).toThrow("non-test AdMob ad unit ID");

    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
        ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID: "not-an-ad-unit",
      }),
    ).toThrow("non-test AdMob ad unit ID");
  });

  it("keeps missing rewarded units null so production fails closed at runtime", () => {
    const config = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "android",
      ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
    });

    expect(config.extra?.adMobRewardedUnitIds).toEqual({
      rewarded_freeze: null,
      rewarded_defuse: null,
      rewarded_continue: null,
      rewarded_undo: null,
      rewarded_streak_restore: null,
    });
    expect(config.extra?.adMobInterstitialUnitId).toBeNull();
  });

  it("reads the continue and between-runs units when they are set", () => {
    const android = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "android",
      ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
      ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID: CONTINUE_UNIT_ID,
      ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: INTERSTITIAL_UNIT_ID,
    });
    expect(android.extra?.adMobRewardedUnitIds).toEqual({
      rewarded_freeze: null,
      rewarded_defuse: null,
      rewarded_continue: CONTINUE_UNIT_ID,
      rewarded_undo: null,
      rewarded_streak_restore: null,
    });
    expect(android.extra?.adMobInterstitialUnitId).toBe(INTERSTITIAL_UNIT_ID);

    const ios = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "ios",
      ADMOB_IOS_APP_ID: IOS_APP_ID,
      ADMOB_IOS_REWARDED_CONTINUE_UNIT_ID: CONTINUE_UNIT_ID,
      ADMOB_IOS_INTERSTITIAL_UNIT_ID: INTERSTITIAL_UNIT_ID,
    });
    expect(ios.extra?.adMobRewardedUnitIds).toEqual({
      rewarded_freeze: null,
      rewarded_defuse: null,
      rewarded_continue: CONTINUE_UNIT_ID,
      rewarded_undo: null,
      rewarded_streak_restore: null,
    });
    expect(ios.extra?.adMobInterstitialUnitId).toBe(INTERSTITIAL_UNIT_ID);
  });

  it("rejects Google's sample units for the continue and between-runs advertisements", () => {
    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
        ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID: "ca-app-pub-3940256099942544/5224354917",
      }),
    ).toThrow("ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID");

    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
        ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: "ca-app-pub-3940256099942544/1033173712",
      }),
    ).toThrow("ADMOB_ANDROID_INTERSTITIAL_UNIT_ID");

    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "ios",
        ADMOB_IOS_APP_ID: IOS_APP_ID,
        ADMOB_IOS_INTERSTITIAL_UNIT_ID: "ca-app-pub-3940256099942544/4411468910",
      }),
    ).toThrow("ADMOB_IOS_INTERSTITIAL_UNIT_ID");
  });

  // Playtest finding F3 (2027-01-01): paid Undo and the streak restore had no
  // unit a production build could read.
  it("reads the Undo and streak restore units when they are set", () => {
    const android = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "android",
      ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
      ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID: UNDO_UNIT_ID,
      ADMOB_ANDROID_REWARDED_STREAK_RESTORE_UNIT_ID: STREAK_UNIT_ID,
    });
    expect(android.extra?.adMobRewardedUnitIds).toMatchObject({
      rewarded_undo: UNDO_UNIT_ID,
      rewarded_streak_restore: STREAK_UNIT_ID,
    });

    const ios = loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "ios",
      ADMOB_IOS_APP_ID: IOS_APP_ID,
      ADMOB_IOS_REWARDED_UNDO_UNIT_ID: UNDO_UNIT_ID,
      ADMOB_IOS_REWARDED_STREAK_RESTORE_UNIT_ID: STREAK_UNIT_ID,
    });
    expect(ios.extra?.adMobRewardedUnitIds).toMatchObject({
      rewarded_undo: UNDO_UNIT_ID,
      rewarded_streak_restore: STREAK_UNIT_ID,
    });

    expect(() =>
      loadConfig({
        EXPO_PUBLIC_APP_ENV: "production",
        BLASTDOWN_BUILD_PLATFORM: "android",
        ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
        ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID: "ca-app-pub-3940256099942544/5224354917",
      }),
    ).toThrow("ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID");
  });

  it("warns once, naming every advertisement without a production unit", () => {
    loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "android",
      ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
      ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID: FREEZE_UNIT_ID,
      ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID: CONTINUE_UNIT_ID,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0][0]);
    for (const missing of [
      "ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID",
      "ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID",
      "ADMOB_ANDROID_REWARDED_STREAK_RESTORE_UNIT_ID",
      "ADMOB_ANDROID_INTERSTITIAL_UNIT_ID",
    ]) {
      expect(message).toContain(missing);
    }
    expect(message).not.toContain("FREEZE");
    expect(message).not.toContain("CONTINUE");

    warn.mockClear();
    loadConfig({
      EXPO_PUBLIC_APP_ENV: "production",
      BLASTDOWN_BUILD_PLATFORM: "android",
      ADMOB_ANDROID_APP_ID: ANDROID_APP_ID,
      ADMOB_ANDROID_REWARDED_FREEZE_UNIT_ID: FREEZE_UNIT_ID,
      ADMOB_ANDROID_REWARDED_DEFUSE_UNIT_ID: DEFUSE_UNIT_ID,
      ADMOB_ANDROID_REWARDED_CONTINUE_UNIT_ID: CONTINUE_UNIT_ID,
      ADMOB_ANDROID_REWARDED_UNDO_UNIT_ID: UNDO_UNIT_ID,
      ADMOB_ANDROID_REWARDED_STREAK_RESTORE_UNIT_ID: STREAK_UNIT_ID,
      ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: INTERSTITIAL_UNIT_ID,
    });
    expect(warn).not.toHaveBeenCalled();
    loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" });
    expect(warn).not.toHaveBeenCalled();
  });

  it("a test build carries no production unit", () => {
    const config = loadConfig({
      EXPO_PUBLIC_APP_ENV: "preview",
      ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: INTERSTITIAL_UNIT_ID,
    });
    expect(config.extra?.adMobInterstitialUnitId).toBeNull();
  });
});
