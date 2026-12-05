/* Report whether this machine's Freebuff hooks actually run this checkout's guards.

   Why a script: the registration lives in `~/.agents/hooks.json`, outside the repo, so
   `npm test` cannot see it. An armed machine and an unarmed one produce the same green
   suite, and the difference only shows up when a command that should have been refused
   runs. The README's "Arming a new machine" block is the fix; this prints that same
   block, read from the README, so the two cannot drift.

   Checked, not assumed:
     - a hooks file exists and is JSON
     - its PreToolUse groups hold an entry whose command runs
       `<repo>/.cursor/hooks/freebuff-guards.mjs` — absolute, inside this checkout
     - that entry's matcher is `Bash`, which also covers process_start

   Exit 0 when armed, 1 with the paste block when not. `KMLABS_HOOKS_FILE` overrides the
   path, which is how the test drives it without touching the real one.

   Usage: npm run hooks:check */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ADAPTER = resolve(REPO, ".cursor", "hooks", "freebuff-guards.mjs");
const ADAPTER_REL = ".cursor/hooks/freebuff-guards.mjs";
const HOOKS_FILE = process.env.KMLABS_HOOKS_FILE || join(homedir(), ".agents", "hooks.json");

/* The block the README tells people to paste. Read from there rather than copied here:
   two copies of a JSON entry is one copy too many.

   Which fence matters. Taking the first ```json in the file printed whatever example
   came first, and the test shared the same rule, so both would have agreed on the wrong
   block. The block wanted is the one under the "Arming a new machine" heading; naming
   this adapter in the fence is the fallback if the heading is ever renamed. Exported so
   the test can drive this rule against a synthetic README instead of restating it. */
export function readmeBlock(readme) {
  const fences = [...readme.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((m) => ({
    text: m[0],
    at: m.index,
  }));
  const naming = fences.filter((fence) => fence.text.includes(ADAPTER_REL));
  const headingAt = readme.indexOf("Arming a new machine");
  const underHeading = headingAt < 0 ? undefined : naming.find((fence) => fence.at > headingAt);
  const chosen = underHeading || naming[0];
  return chosen ? chosen.text : "(README.md no longer holds a paste block for this adapter)";
}

/* Rewrite the README example's absolute adapter path to this checkout. The committed
   block is a template for one machine; CI, worktrees, and a second clone would all
   fail a byte-equal check against it, and pasting the foreign path would arm the
   wrong tree. Exported so the test drives the rewrite instead of restating it. */
export function localizePasteBlock(block, adapter = ADAPTER) {
  const adapterFwd = String(adapter).replace(/\\/g, "/");
  return String(block).replace(
    /("command"\s*:\s*"node\s+)([^"]+)(")/g,
    (full, lead, path, trail) =>
      normalize(path).endsWith(ADAPTER_REL) ? lead + adapterFwd + trail : full,
  );
}

export function pasteBlock() {
  try {
    return localizePasteBlock(readmeBlock(readFileSync(join(REPO, "README.md"), "utf8")));
  } catch {
    return "(README.md could not be read)";
  }
}

const fail = (why, detail) => {
  const lines = [
    "hooks:check: this checkout is NOT armed for Freebuff.",
    "",
    "  file:     " + HOOKS_FILE,
    "  expected: a PreToolUse entry with matcher \"Bash\" running",
    "            " + ADAPTER,
    "  found:    " + why,
  ];
  if (detail) lines.push("  detail:   " + detail);
  lines.push(
    "",
    "  An unarmed machine looks identical to an armed one from inside `npm test`,",
    "  because the entry lives on this machine and not in the repo.",
    "",
    "Paste this into the file above (README, \"Arming a new machine\"):",
    "",
    pasteBlock(),
    "",
  );
  process.stdout.write(lines.join("\n"));
  process.exit(1);
};

const normalize = (p) => String(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/* The adapter path named by a command line, if any. A quoted token is unwrapped so
   `node "E:/…/freebuff-guards.mjs"` is read like the bare form. */
function adapterPathIn(command) {
  for (const word of String(command).match(/"[^"]*"|'[^']*'|\S+/g) || []) {
    const raw = word.replace(/^["']|["']$/g, "");
    if (!normalize(raw).endsWith(ADAPTER_REL)) continue;
    const absolute = /^[a-z]:\//.test(normalize(raw)) || normalize(raw).startsWith("/");
    if (!absolute) return { raw, absolute };
    /* Compare the path as written, not as this host would resolve it. `relative(REPO,
       resolve(raw))` made a `D:/…` entry on a Linux runner resolve UNDER the checkout
       (`<repo>/D:/elsewhere/…`), so another machine's adapter was reported as this
       one's: CI got exit 0 where the test expects 1. A path ending in this adapter's
       repo-relative tail is either this checkout's file or it is not. */
    return { raw, absolute, here: normalize(raw) === normalize(ADAPTER) };
  }
  return null;
}

/* One judgement per entry: armed, or why not. Reporting the entries themselves beats
   summarising them — an earlier version returned a single verdict string from a second
   pass over joined commands, which could report only the last thing it saw. */
function judge(entry) {
  const path = adapterPathIn(entry.command);
  if (!path) return { ...entry, problem: "no adapter path in the command" };
  if (!path.absolute) return { ...entry, problem: "relative path: " + path.raw };
  if (!path.here) return { ...entry, problem: "another checkout: " + path.raw };
  if (entry.matcher !== "Bash") {
    return { ...entry, problem: "matcher \"" + entry.matcher + "\", not \"Bash\"" };
  }
  return { ...entry, problem: null };
}

function entries(config) {
  const groups = config && config.hooks && config.hooks.PreToolUse;
  if (!Array.isArray(groups)) return [];
  const out = [];
  for (const group of groups) {
    const matcher = String((group && group.matcher) || "");
    const hooks = Array.isArray(group && group.hooks) ? group.hooks : [];
    for (const hook of hooks) out.push({ matcher, command: String((hook && hook.command) || "") });
  }
  return out;
}

function main() {
  let text;
  try {
    text = readFileSync(HOOKS_FILE, "utf8");
  } catch {
    fail("no hooks file at that path", "Settings → Hooks creates it once an entry exists");
  }

  let config;
  try {
    config = JSON.parse(text);
  } catch (e) {
    fail("the file is not valid JSON", String(e && e.message ? e.message : e));
  }

  const found = entries(config);
  if (!found.length) fail("no PreToolUse hooks in the file");

  const judged = found.map(judge);
  if (!judged.some((entry) => entry.problem === null)) {
    /* Lead with a specific reason rather than "no adapter path" when one exists. */
    const lead = judged.find((entry) => entry.problem && entry.problem !== "no adapter path in the command") || judged[0];
    fail(
      lead.problem,
      judged
        .map((entry) => `matcher "${entry.matcher}" -> ${entry.command}  [${entry.problem}]`)
        .join("\n            "),
    );
  }

  console.log("hooks:check: armed for Freebuff.");
  console.log("  " + HOOKS_FILE);
  console.log("  matcher \"Bash\" -> " + ADAPTER);
  process.exit(0);
}

/* Imported by the test to reach `readmeBlock`; only a direct run checks this machine. */
const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
