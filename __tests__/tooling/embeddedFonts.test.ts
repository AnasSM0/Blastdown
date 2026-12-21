/* eslint-disable @typescript-eslint/no-require-imports */
import { existsSync } from "node:fs";
import path from "node:path";

import type { ExpoConfig } from "expo/config";

import { fonts } from "../../src/ui/theme";

describe("fonts built into the app", () => {
  // A font that arrives after the first screen is measured is drawn wider than
  // its box, and Android then drops the last word of every short label.
  it("has every font the app names, under the name it uses", () => {
    const config = (require("../../app.config") as { default: ExpoConfig }).default;
    const entry = config.plugins?.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === "expo-font",
    ) as [string, { fonts: string[] }] | undefined;
    const files = entry?.[1].fonts ?? [];
    expect(files.map((file) => path.basename(file, ".ttf")).sort()).toEqual(
      Object.values(fonts).sort(),
    );
    for (const file of files) {
      expect(existsSync(path.resolve(__dirname, "../..", file))).toBe(true);
    }
  });
});
