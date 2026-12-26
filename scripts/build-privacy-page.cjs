#!/usr/bin/env node
/* Build docs/privacy-policy.html from docs/PRIVACY_POLICY.md, the one source of
 * the privacy text. Run with no argument to write the page, or with --check to
 * write nothing and exit 1 when the page on disk is not what the markdown makes.
 *
 * Only the markdown the policy uses is understood: one `# ` title, `## `
 * headings, paragraphs, flat `- ` lists, bold, inline code and links. Anything
 * else stops the script, so nothing is ever dropped from the public page
 * without notice.
 *
 * The page is passed through the repository's own Prettier (already a dev
 * dependency) so the file never fights the formatter. A Prettier upgrade that
 * formats HTML differently means running this script again. */
/* global __dirname */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const SOURCE = path.join(ROOT, "docs", "PRIVACY_POLICY.md");
const PAGE = path.join(ROOT, "docs", "privacy-policy.html");

const STYLE = `
      :root {
        color-scheme: dark;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #07141d;
        color: #e7f8ff;
      }

      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        background:
          radial-gradient(circle at top, rgba(0, 199, 255, 0.08), transparent 32rem), #07141d;
      }

      main {
        margin: 0 auto;
        max-width: 760px;
        padding: 40px 20px 72px;
        line-height: 1.65;
      }

      h1,
      h2 {
        color: #5ee7ff;
        line-height: 1.25;
      }

      h1 {
        margin-bottom: 8px;
      }

      h2 {
        margin-top: 32px;
      }

      a {
        color: #91efff;
      }

      .meta {
        color: #b7ccd5;
        margin-bottom: 32px;
      }

      footer {
        margin-top: 48px;
        padding-top: 24px;
        border-top: 1px solid rgba(145, 239, 255, 0.18);
        color: #9db3bd;
        font-size: 0.95rem;
      }
`;

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unsupported(what, text) {
  return new Error(`build-privacy-page: unsupported markdown (${what}): ${JSON.stringify(text)}`);
}

/** Link addresses the page may carry: web pages over HTTPS and mail, with no
 *  brackets, so an address is never cut short at a `)`. */
const SAFE_HREF = /^(https:\/\/|mailto:)[^()\s]+$/;

const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Inline markdown to HTML: code, bold and links; plain text is escaped. Any
 *  markdown mark left over afterwards is a construct this script does not know. */
function renderInline(text) {
  let html = "";
  let last = 0;
  const plain = (segment) => {
    if (/[*`[\]_~\\]/.test(segment)) throw unsupported("inline mark", segment);
    if (/<[!/a-zA-Z]/.test(segment)) throw unsupported("inline HTML", segment);
    return escapeHtml(segment);
  };
  for (const match of text.matchAll(INLINE)) {
    html += plain(text.slice(last, match.index));
    const [, code, bold, linkText, href] = match;
    if (code !== undefined) html += `<code>${escapeHtml(code)}</code>`;
    else if (bold !== undefined) html += `<strong>${plain(bold)}</strong>`;
    else {
      if (text[match.index - 1] === "!") throw unsupported("image", match[0]);
      if (!SAFE_HREF.test(href) || text[match.index + match[0].length] === ")") {
        throw unsupported("link address", match[0]);
      }
      html += `<a href="${escapeHtml(href)}">${plain(linkText)}</a>`;
    }
    last = match.index + match[0].length;
  }
  return html + plain(text.slice(last));
}

const LIST_ITEM = /^- (\S.*)$/;
const CONTINUATION = /^ {2}(?![-*+\s]|\d+[.)]\s)(\S.*)$/;
const META_LINE = /^\*\*[^*]+:\*\* \S/;

/** Reject any line this script does not understand, before it is read. */
function checkLine(line) {
  if (/\s$/.test(line)) throw unsupported("trailing space or hard break", line);
  if (/^[-*_]( *[-*_]){2,}$/.test(line)) throw unsupported("rule", line);
  if (/^[-=]{2,}$/.test(line)) throw unsupported("setext heading", line);
  if (line === "" || /^## \S/.test(line) || LIST_ITEM.test(line) || CONTINUATION.test(line)) {
    return;
  }
  if (/^\s/.test(line)) throw unsupported("indented line", line);
  if (/^#/.test(line)) throw unsupported("heading level", line);
  if (/^([-*+]\s|\d+[.)]\s)/.test(line)) throw unsupported("list form", line);
  if (/^(\||>|```|~~~|<|!\[|-{3,}|\*{3,}|_{3,}|={3,})/.test(line)) {
    throw unsupported("block", line);
  }
}

/** Markdown to blocks: the title, the header lines under it, then headings,
 *  paragraphs and lists in order. Lists split only by blank lines stay one list. */
function parse(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const titleMatch = /^# (\S.*)$/.exec(lines[0] ?? "");
  if (!titleMatch) throw unsupported("first line must be the `# ` title", lines[0] ?? "");
  const blocks = [];
  let paragraph = null;
  let list = null;
  let afterListLine = false;
  const endParagraph = () => {
    if (paragraph) blocks.push({ type: "paragraph", lines: paragraph });
    paragraph = null;
  };

  for (const line of lines.slice(1)) {
    checkLine(line);
    const previousWasList = afterListLine;
    afterListLine = false;
    if (line === "") {
      endParagraph();
      continue;
    }
    const heading = /^## (\S.*)$/.exec(line);
    const item = LIST_ITEM.exec(line);
    const continuation = CONTINUATION.exec(line);
    if (heading) {
      endParagraph();
      list = null;
      blocks.push({ type: "heading", text: heading[1] });
    } else if (item) {
      if (paragraph) throw unsupported("list straight after a paragraph", line);
      if (!list) {
        list = { type: "list", items: [] };
        blocks.push(list);
      }
      list.items.push([item[1]]);
      afterListLine = true;
    } else if (continuation) {
      if (!list || paragraph) throw unsupported("indented line outside a list", line);
      list.items[list.items.length - 1].push(continuation[1]);
      afterListLine = true;
    } else {
      if (previousWasList) throw unsupported("unindented line straight after a list", line);
      if (!paragraph) {
        list = null;
        paragraph = [];
      }
      paragraph.push(line);
    }
  }
  endParagraph();
  return { title: titleMatch[1], blocks };
}

function renderBlock(block, index) {
  if (block.type === "heading") return `<h2>${renderInline(block.text)}</h2>`;
  if (block.type === "list") {
    const items = block.items.map((item) => `<li>${renderInline(item.join(" "))}</li>`);
    return `<ul>\n${items.join("\n")}\n</ul>`;
  }
  if (index === 0 && block.lines.every((line) => META_LINE.test(line))) {
    return `<p class="meta">${block.lines.map(renderInline).join("<br />\n")}</p>`;
  }
  return `<p>${renderInline(block.lines.join(" "))}</p>`;
}

function prettierForm(html) {
  const prettier = require.resolve("prettier/bin/prettier.cjs", { paths: [ROOT] });
  return execFileSync(process.execPath, [prettier, "--stdin-filepath", PAGE], {
    cwd: ROOT,
    input: html,
    encoding: "utf8",
  });
}

/** The public privacy page for this markdown, in Prettier's form, LF endings. */
function renderPrivacyPage(markdown) {
  const { title, blocks } = parse(markdown);
  const body = blocks.map(renderBlock).join("\n\n");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="description" content="Privacy Policy for BlastDown, a mobile puzzle game published by Naxum Games." />
<title>${renderInline(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${renderInline(title)}</h1>

${body}

<footer>© 2026 Naxum Games.</footer>
</main>
</body>
</html>
`;
  return prettierForm(html).replace(/\r\n/g, "\n");
}

function main(argv) {
  const page = renderPrivacyPage(fs.readFileSync(SOURCE, "utf8"));
  if (argv.includes("--check")) {
    const onDisk = fs.existsSync(PAGE) ? fs.readFileSync(PAGE, "utf8").replace(/\r\n/g, "\n") : "";
    if (onDisk !== page) {
      console.error(
        "docs/privacy-policy.html is not what docs/PRIVACY_POLICY.md makes. Run: node scripts/build-privacy-page.cjs",
      );
      return 1;
    }
    console.log("docs/privacy-policy.html matches docs/PRIVACY_POLICY.md");
    return 0;
  }
  fs.writeFileSync(PAGE, page, "utf8");
  console.log("Wrote docs/privacy-policy.html");
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { renderPrivacyPage };
