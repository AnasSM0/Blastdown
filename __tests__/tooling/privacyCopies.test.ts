/* eslint-disable @typescript-eslint/no-require-imports */
import { PRIVACY_EFFECTIVE_DATE } from "../../src/config/privacyPolicy";
const { readFileSync } = require("node:fs") as {
  readFileSync: (path: string, encoding: "utf8") => string;
};
const { join } = require("node:path") as { join: (...parts: string[]) => string };
const { renderPrivacyPage } = require("../../scripts/build-privacy-page.cjs") as {
  renderPrivacyPage: (markdown: string) => string;
};

const ROOT = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const markdown = read("docs/PRIVACY_POLICY.md");
const page = read("docs/privacy-policy.html");

const DEVELOPER_INSTRUCTION = /OWNER ACTION|Replace the|must approve|must remain consistent/;

describe("one privacy text, kept in step", () => {
  it("markdown states the shared effective date", () => {
    expect(markdown).toContain(`**Effective date:** ${PRIVACY_EFFECTIVE_DATE}`);
  });

  it("page on disk is what the script produces", () => {
    expect(renderPrivacyPage(markdown).replace(/\r\n/g, "\n")).toBe(page);
  });

  it("page has every section of the markdown", () => {
    const sections = [...markdown.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    const decode = (text: string) =>
      text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    const headings = [...page.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map((match) =>
      decode(match[1].replace(/\s+/g, " ").trim()),
    );
    expect(sections.length).toBeGreaterThan(0);
    expect(headings).toEqual(sections);
  });

  it("page states the shared effective date", () => {
    expect(page).toContain(PRIVACY_EFFECTIVE_DATE);
  });

  it("no developer instruction is public", () => {
    expect(markdown).not.toMatch(DEVELOPER_INSTRUCTION);
    expect(page).not.toMatch(DEVELOPER_INSTRUCTION);
  });

  it("stored-data list names the lifetime totals", () => {
    expect(markdown).toContain("lifetime totals for normal runs");
  });
});

describe("the privacy page script", () => {
  it("special characters are escaped", () => {
    expect(renderPrivacyPage("# T\n\nA & B < C")).toContain("A &amp; B &lt; C");
  });

  it("an unknown construct stops the script", () => {
    expect(() => renderPrivacyPage("# T\n\n| a | b |\n| - | - |\n")).toThrow();
  });

  it("a nested list stops the script", () => {
    expect(() => renderPrivacyPage("# T\n\n- one\n  - nested\n")).toThrow();
  });

  it("an ordered list stops the script", () => {
    expect(() => renderPrivacyPage("# T\n\n1. one\n2. two\n")).toThrow();
  });

  it("a third-level heading stops the script", () => {
    expect(() => renderPrivacyPage("# T\n\n### Deep\n")).toThrow();
  });

  it.each([
    ["a link with a bracket in its address", "# T\n\nSee [x](https://e.com/a_(b)).\n"],
    ["an inline image", "# T\n\nSee ![alt](https://e.com/x.png) here.\n"],
    ["underscore emphasis", "# T\n\nSome _emphasis_ here.\n"],
    ["strike-through", "# T\n\nSome ~~gone~~ text.\n"],
    ["an inline HTML comment", "# T\n\nText <!-- note --> more.\n"],
    ["an inline HTML tag", "# T\n\nText<br>more.\n"],
    ["a backslash hard break", "# T\n\nLine one\\\nline two.\n"],
    ["a trailing-space hard break", "# T\n\nLine one  \nline two.\n"],
    ["a short setext underline", "# T\n\nHeading\n--\n"],
    ["a spaced rule", "# T\n\n- - -\n"],
    ["a lazy list continuation", "# T\n\n- item\nlazy line\n"],
    ["a link that is neither https nor mailto", "# T\n\n[x](javascript:alert)\n"],
  ])("%s stops the script", (_name, input) => {
    expect(() => renderPrivacyPage(input)).toThrow();
  });

  it("a plain less-than sign in text is still escaped, not refused", () => {
    expect(renderPrivacyPage("# T\n\n3 < 4 > 2\n")).toContain("3 &lt; 4 &gt; 2");
  });
});
