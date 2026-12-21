import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "build" ? [] : sources(full);
    return /\.(ts|tsx|kt)$/.test(name) ? [full] : [];
  });
}

describe("the old lettering is gone", () => {
  // Unused faces would still be packed into the app.
  it("names neither Geist nor JetBrains Mono in the app, its modules, config or packages", () => {
    const files = [
      ...sources(path.join(ROOT, "src")),
      ...sources(path.join(ROOT, "app")),
      // The candy stage draws fuse numbers itself; a missing face there falls
      // back to the system bold without any error.
      ...sources(path.join(ROOT, "modules")),
      path.join(ROOT, "app.config.ts"),
      path.join(ROOT, "package.json"),
    ];
    const offenders = files.filter((file) => /geist|jetbrains/i.test(readFileSync(file, "utf8")));
    expect(offenders.map((file) => path.relative(ROOT, file))).toEqual([]);
  });
});
