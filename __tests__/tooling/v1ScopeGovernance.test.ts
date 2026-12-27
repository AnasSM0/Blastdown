/* Node types are intentionally not part of the app tsconfig; keep this
 * repository-governance test on narrowly typed CommonJS seams. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { execFileSync } = require("child_process") as {
  execFileSync(file: string, args: string[], options: { cwd: string; encoding: "utf8" }): string;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { existsSync, readFileSync } = require("fs") as {
  existsSync(path: string): boolean;
  readFileSync(path: string, encoding: "utf8"): string;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path") as {
  resolve(...paths: string[]): string;
  join(...paths: string[]): string;
};

const ROOT = path.resolve(".");
const read = (relativePath: string): string => readFileSync(path.join(ROOT, relativePath), "utf8");

const CANONICAL_DOCS = [
  "docs/PRD.md",
  "docs/TECHNICAL_DESIGN.md",
  "docs/APP_FLOW.md",
  "docs/UI_UX_BRIEF.md",
  "docs/BACKEND_DESIGN.md",
  "docs/ENGINEERING_PLAN.md",
  "docs/CODEBASE_AUDIT.md",
] as const;

describe("V1 scope and repository governance", () => {
  it("has no legacy Themes route in the production route inventory", () => {
    expect(existsSync(path.join(ROOT, "app/themes.tsx"))).toBe(false);
    expect(read("app/index.tsx")).not.toContain('router.push("/themes")');
    expect(read("app/settings.tsx")).not.toContain('router.push("/themes")');
  });

  it("declares the canonical document hierarchy and sole build-agent model", () => {
    const agents = read("AGENTS.md");
    const hierarchy = [
      "docs/PRD.md",
      "docs/TECHNICAL_DESIGN.md",
      "docs/APP_FLOW.md",
      "docs/UI_UX_BRIEF.md",
      "docs/BACKEND_DESIGN.md",
      "docs/ENGINEERING_PLAN.md",
      "docs/GAME_RULES.md",
      "docs/DECISIONS.md",
      "BUILD_SPEC.md",
    ];
    let previous = -1;
    for (const document of hierarchy) {
      const position = agents.indexOf(document);
      expect(position).toBeGreaterThan(previous);
      previous = position;
    }
    expect(agents).toMatch(/Claude Code is the sole engineering agent/i);
    expect(agents).not.toMatch(/Codex is the sole engineering agent/i);
    expect(agents).not.toMatch(/lead engineer|orchestrat/i);
  });

  it("tracks every canonical product document", () => {
    const tracked = execFileSync("git", ["ls-files"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split(/\r?\n/u)
      .map((entry) => entry.replaceAll("\\", "/"));
    for (const document of CANONICAL_DOCS) {
      expect(tracked).toContain(document);
    }
  });

  it("records the approved V2 scope and its owner decision", () => {
    expect(read("AGENTS.md")).toContain("## Approved V2 Scope");
    expect(read("docs/PRD.md")).toContain("## V2 Scope (approved 2026-12-17)");
    expect(read("docs/DECISIONS.md")).toContain("Owner approves the V2 scope");
  });

  it("records the A-04 scope lock in the current product documents", () => {
    for (const document of CANONICAL_DOCS.slice(0, 6)) {
      expect(read(document)).toMatch(/A-04|V1 scope lock/i);
    }
  });

  it("puts the continue and advertisements between runs in scope from stage 4 (owner, 2026-12-27)", () => {
    // AGENTS.md carries the same two lines; its edit waits for the owner
    // (build ledger, Task 8), so only the PRD is pinned here.
    for (const document of ["docs/PRD.md"]) {
      const text = read(document).replace(/\s+/gu, " ");
      expect(text).toContain("Money features, then the closed test on Google Play");
      expect(text).toMatch(/5\.? \|? ?Small public launch/u);
      expect(text).not.toMatch(/rewarded Revive|interstitials? (advertising|between runs)/iu);
      for (const excluded of ["Bolts", "Double Bolts", "accounts", "cloud save", "leaderboards"]) {
        expect(text).toContain(excluded);
      }
      expect(text).toContain("Remove Ads");
    }
    expect(read("docs/PRD.md")).toContain("2026-12-27");
  });
});
