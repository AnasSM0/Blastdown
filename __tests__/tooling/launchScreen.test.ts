/* eslint-disable @typescript-eslint/no-require-imports */
import { existsSync } from "node:fs";
import path from "node:path";

import type { ExpoConfig } from "expo/config";

import { resolveTheme } from "../../src/ui/themes";

describe("launch screen", () => {
  it("opens on the game's own dark colour with a picture that exists", () => {
    const config = (require("../../app.config") as { default: ExpoConfig }).default;
    const entry = config.plugins?.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === "expo-splash-screen",
    ) as [string, { backgroundColor: string; image: string }];
    expect(entry[1].backgroundColor).toBe(resolveTheme(undefined).appBackground);
    // Android resources do not link without a picture.
    expect(existsSync(path.resolve(__dirname, "../..", entry[1].image))).toBe(true);
  });
});
