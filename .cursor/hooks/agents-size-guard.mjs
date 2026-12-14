/* Keeps AGENTS.md from growing without bound.

   Why a hook and not a note in the file: a rule that lives inside the growing file
   is read only by someone already reading the growing file, and every feature commit
   appends to it whether or not they did. Measured here: four feature commits added
   28 KB, about half the file's peak. The cap has to be enforced where the append
   happens.

   Why this is not `/prune`: a prune pass compresses prose, and this file is at floor
   — 25% of its bytes are backticked identifiers, paths and commands, and only ~5% is
   narrative. Reaching a meaningful saving by compression would mean deleting
   directives. The fix is relocation and a ceiling, not tighter prose.

   Follows `commit-reminder.mjs`: JSON on stdin, JSON on stdout, exit 0, and silent
   unless something is actually over the line. A reminder that fires every turn is
   one nobody reads, and one that injects text every prompt spends the tokens it was
   meant to save.

   Two thresholds:
     - at 90% of the cap, a warning, so the overrun is seen before it happens
     - over the cap, a failure sentence naming the sections that grew

   The check is a byte count, not a line count: a line here is a whole subsystem, so
   lines are a poor proxy and were the wrong metric when this file last got measured. */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
/* One owner for the number: the gate in `tests/docs-sync.test.mjs` imports the same
   constant, so the two enforcers cannot disagree about where the line is. */
import { AGENTS_CAP as CAP } from "../../lib/agents-size-cap.mjs";

const FILE = resolve(process.cwd(), "AGENTS.md");

function readInput() {
  /* stdin may already be closed; never hang waiting for it. */
  return new Promise((done) => {
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => { raw += c; });
    process.stdin.on("end", () => { try { done(JSON.parse(raw)); } catch { done({}); } });
    process.stdin.on("error", () => done({}));
    setTimeout(() => done({}), 1500);
  });
}

/* Section sizes, so the message names where the growth is instead of only how much. */
function sections(text) {
  const out = new Map();
  let cur = "(preamble)";
  for (const line of text.split("\n")) {
    if (/^## /.test(line)) cur = line.trim().slice(0, 46);
    out.set(cur, (out.get(cur) || 0) + Buffer.byteLength(line, "utf8") + 1);
  }
  return out;
}

async function main() {
  await readInput();

  /* Anything unexpected means stay quiet: a broken hook must not cost a turn. */
  let text;
  try {
    text = readFileSync(FILE, "utf8");
  } catch {
    return;
  }

  const bytes = Buffer.byteLength(text, "utf8");

  /* Silent until the cap is crossed. A warning band was tried and removed: at the
     file's measured size it fired on the first turn of every session, which is the
     reminder-nobody-reads failure `commit-reminder.mjs` warns about. */
  if (bytes <= CAP) return;

  const biggest = [...sections(text).entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const where = biggest.map(([name, n]) => `${name} ${Math.round(n / 1024)} KB`).join(", ");

  process.stdout.write(JSON.stringify({
    additional_context:
      `AGENTS.md is ${bytes} bytes, ${bytes - CAP} over its ${CAP}-byte cap. `
      + `Largest sections: ${where}. `
      + "Relocate detail to `docs/` and leave a one-line rule plus a pointer. Do not "
      + "compress prose to fit: the file is at floor, mostly backticked identifiers, "
      + "paths and commands, so a prune reaches floor without saving anything.",
  }));
}

main().then(() => process.exit(0), () => process.exit(0));
