import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/* The living docs name code that has to exist: `notifyShopView`, `laborCost`,
   `styles/shadcn.css`. When the code is renamed and the doc is not, nothing
   fails — the next person follows the doc to a name that is gone. That is how
   this repo accumulated `notifyView`, `onDelete`, `socialLabel` and `doneMark`,
   each found by a manual audit rather than by the suite.

   This check is deliberately narrow, because a wide one would be noise:
     - a backticked filename or path must exist on disk
     - a backticked camelCase / PascalCase / snake_case name must appear as a
       word somewhere in code or config
     - in DESIGN.md, a backticked design token (`--weight-strong`, `text-md`)
       must be declared somewhere in code or config
   Everything else is left alone in every doc: CSS snippets, `merge*` patterns,
   prose, external tools (`Copy-Item`, `StrReplace`) and deliberate "do not
   invent X" counterexamples are not claims about this repo.

   What it cannot catch: a name that still exists but now means something else
   (`laborRate` survived in `inputs.laborRate` after the product field became
   `laborCost`). That is semantic drift, and it stays a judgement call. This test
   only proves the names are not dangling.

   The repo is walked once and identifiers are collected into a Set, so the whole
   file costs one pass over the source rather than a search per token. */

const DOCS = [
  "AGENTS.md",
  "docs/react-and-agent-guidelines.md",
  "docs/ui-component-vocabulary.md",
  "docs/ui-ux-and-architecture-plan.md",
  "docs/deferred-edit-conflicts.md",
  "DESIGN.md",
];

/* DESIGN.md quotes the visual system as tokens, so most of its backticks are
   hyphenated or `--`-prefixed. Only this doc is judged that way: the prose docs
   backtick hyphenated words that are not declarations (`btn-secondary` in a
   plan, `inspect-script` as a test file's stem), and the rule would flag those. */
const TOKEN_DOC = "DESIGN.md";

/* `--focus`, `text-md`, `tabular-nums`: a custom property or a hyphenated name.
   Bare lowercase words (`th`, `td`) are element names, not tokens, so they stay out. */
const DESIGN_TOKEN = /^(?:--[a-z0-9-]+|[a-z0-9]+(?:-[a-z0-9]+)+)$/;

/* Built output and ignored scratch are not the repo's source of truth. `public/`
   is regenerated from `webapp/` + `lib/`, and `test-data/` only exists after
   `npm run db:copy`; a doc may name a file there without it being present. */
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  "test-data",
  "playwright-report",
  ".pglite-dev",
  ".pglite-e2e",
  ".superpowers",
  "public",
]);

const SOURCE_EXTS = new Set([
  ".mjs",
  ".js",
  ".cjs",
  ".ts",
  ".tsx",
  ".html",
  ".css",
  ".json",
  ".sql",
  ".yml",
  ".yaml",
]);

const PATH_IN_DOC =
  /^[\w./~-]+\.(md|mjs|js|cjs|ts|tsx|html|css|sql|json|mdc|yml|yaml)$/;

/* Names that are backticked on purpose but are not repo identifiers. Keep this
   short and explain each entry: a name added here stops being checked. A token
   documented before the sheet declares it belongs here too. */
const NOT_REPO_CODE = new Set([
  /* A prohibition, not a reference: "no `CostingService`". */
  "CostingService",
  /* A CSS property named in prose, not something the repo defines. */
  "backgroundColor",
]);

/* One set for the whole corpus, dashes kept. `notifyShopView` and `backgroundColor`
   arrive whole, and so do `text-md` and `--focus`, which the bare-name rule would
   split into words it no longer asks for. */
const identifiers = new Set();
const relPaths = new Set();
const baseNames = new Set();

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await walk(path.join(dir, entry.name));
      continue;
    }
    const full = path.join(dir, entry.name);
    const rel = full.split(path.sep).join("/").replace(/^\.\//, "");
    relPaths.add(rel);
    baseNames.add(entry.name);
    if (!SOURCE_EXTS.has(path.extname(entry.name))) continue;
    let text = "";
    try {
      text = await readFile(full, "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(/[A-Za-z_$][\w$-]*|--[\w-]+/g)) identifiers.add(m[0]);
  }
}

await walk(".");

/* Offsets are kept while reading so a failure can name the line, which is the
   only thing that makes a failure actionable in a 26k-character bullet. */
function tokensWithLines(text) {
  const found = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].matchAll(/`([^`]+)`/g)) {
      found.push({ token: m[1].trim(), line: i + 1 });
    }
  }
  return found;
}

function pathExists(token) {
  /* `~/.cursor/skills/...` is outside the repo by design. */
  if (token.startsWith("~")) return true;
  /* A suffix such as `.test.mjs` names a shape, not a file. */
  if (token.startsWith(".")) return true;
  if (relPaths.has(token) || baseNames.has(token)) return true;
  if (token.startsWith("test-data/")) return true;
  return existsSync(token);
}

function bareName(token) {
  const call = token.match(/^([A-Za-z_$][\w$]*)\(.*\)$/);
  if (call) return call[1];
  return /^[A-Za-z_$][\w$]*$/.test(token) ? token : null;
}

test("every backticked identifier in the living docs exists in the repo", async () => {
  const missing = [];
  let checked = 0;

  for (const doc of DOCS) {
    const text = await readFile(doc, "utf8");
    for (const { token, line } of tokensWithLines(text)) {
      if (!token || token.includes("*") || token.includes("<")) continue;

      if (PATH_IN_DOC.test(token)) {
        checked += 1;
        if (!pathExists(token)) missing.push(`${doc}:${line}  ${token}`);
        continue;
      }

      if (doc === TOKEN_DOC && DESIGN_TOKEN.test(token)) {
        checked += 1;
        if (!identifiers.has(token) && !NOT_REPO_CODE.has(token)) {
          missing.push(`${doc}:${line}  ${token}`);
        }
        continue;
      }

      const name = bareName(token);
      /* Lowercase-only words are prose: `state`, `commit`, `payload`. Requiring
         them would turn the check into a spell-checker for English. */
      if (!name || !/[A-Z_]/.test(name)) continue;
      if (NOT_REPO_CODE.has(name)) continue;

      checked += 1;
      if (!identifiers.has(name)) missing.push(`${doc}:${line}  ${token}`);
    }
  }

  assert.deepEqual(
    missing,
    [],
    "these docs name things the repo does not have:\n"
      + missing.map((m) => `  ${m}`).join("\n")
      + "\nRename the doc to what exists, or add the name to NOT_REPO_CODE in "
      + "tests/docs-identifiers.test.mjs if it is deliberately not repo code.",
  );

  /* Guards the guard: an empty or unreadable corpus would pass every check. */
  assert.ok(checked > 100, `only ${checked} doc identifiers were checked`);
  assert.ok(identifiers.size > 1000, "the source walk collected identifiers");
});
