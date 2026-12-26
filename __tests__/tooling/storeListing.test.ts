/* eslint-disable @typescript-eslint/no-require-imports */
import { DAILY_VERSIONS } from "../../src/config/daily";
const { readFileSync } = require("node:fs") as {
  readFileSync: (path: string, encoding: "utf8") => string;
};
const { join } = require("node:path") as { join: (...parts: string[]) => string };

const listing = readFileSync(
  join(__dirname, "..", "..", "docs", "PLAYSTORE_LISTING.md"),
  "utf8",
).replace(/\r\n/g, "\n");

/** The fenced block straight under a `## ` heading, or null when there is none. */
function fencedUnder(heading: string): string | null {
  const section = listing.split(/^## /m).find((part) => part.startsWith(`${heading}\n`));
  const fence = section ? /```[a-z]*\n([\s\S]*?)\n```/.exec(section) : null;
  return fence ? fence[1] : null;
}

describe("the store listing text", () => {
  it("short description fits Google's 80 characters", () => {
    const short = fencedUnder("Short description");
    expect(short).not.toBeNull();
    expect([...(short ?? "")].length).toBeLessThanOrEqual(80);
  });

  it("full description fits Google's 4,000 characters", () => {
    const full = fencedUnder("Full description");
    expect(full).not.toBeNull();
    expect([...(full ?? "")].length).toBeLessThanOrEqual(4000);
  });

  it("says Offline only in its Held back section", () => {
    const outsideHeldBack = listing
      .split(/^## /m)
      .filter((part) => !part.startsWith("Held back"))
      .join("");
    expect(listing).toMatch(/^## Held back/m);
    expect(outsideHeldBack).not.toMatch(/offline/i);
  });

  it("states the Daily piece count the game deals", () => {
    const latest = DAILY_VERSIONS[DAILY_VERSIONS.length - 1];
    const count = latest.handCount * latest.handSize;
    const full = fencedUnder("Full description") ?? "";
    expect(full).toContain("33 pieces");
    expect(full).toContain(`${count} pieces`);
  });
});
