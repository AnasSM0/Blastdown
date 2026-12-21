import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe("styles that name a loaded face", () => {
  // Android looks for `<family>_bold.ttf` at weight 700 and up, and draws the
  // system face when it is missing. Each loaded face is a single file.
  it("never ask for a weight above 400 next to it", () => {
    const offenders: string[] = [];
    for (const file of [...sources(path.join(ROOT, "src")), ...sources(path.join(ROOT, "app"))]) {
      const text = readFileSync(file, "utf8");
      if (!/fontFamily: fonts\./.test(text)) continue;
      for (const match of text.matchAll(/fontWeight: "(\d+)"/g)) {
        if (Number(match[1]) > 400) offenders.push(`${path.relative(ROOT, file)} ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
