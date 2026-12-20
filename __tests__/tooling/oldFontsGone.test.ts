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

describe("the old lettering is gone", () => {
  // Unused faces would still be packed into the app.
  it("names neither Geist nor JetBrains Mono in the app, its config or its packages", () => {
    const files = [
      ...sources(path.join(ROOT, "src")),
      ...sources(path.join(ROOT, "app")),
      path.join(ROOT, "app.config.ts"),
      path.join(ROOT, "package.json"),
    ];
    const offenders = files.filter((file) => /geist|jetbrains/i.test(readFileSync(file, "utf8")));
    expect(offenders.map((file) => path.relative(ROOT, file))).toEqual([]);
  });
});
