/* Captures a failing guard-test run on 2026-12-05, because `npm run guard:test` failed
   3 of 6 times while `node --test tests/guard-file-rewrite.test.mjs` alone passed.

   The point is to see WHICH assertion and whether it names a command, which the
   summary output truncates. Writes the full stderr to a file and prints only the
   failing test names and assertion lines.

   Spent. Kept because the result is in git but the method is not: run from the repo
   root with `node scripts/one-shot/capture-guard-flake.cjs`. */
const { spawnSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");

const FILES = [
  "tests/guard-live-db.test.mjs",
  "tests/guard-file-rewrite.test.mjs",
  "tests/guard-destructive-git.test.mjs",
  "tests/guard-junction-delete.test.mjs",
  "tests/freebuff-guards-bridge.test.mjs",
];

let sawFailure = false;
for (let attempt = 1; attempt <= 8 && !sawFailure; attempt += 1) {
  const r = spawnSync(process.execPath, ["--test", ...FILES], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  if (r.status === 0) {
    console.log(`attempt ${attempt}: pass`);
    continue;
  }
  sawFailure = true;
  writeFileSync("scripts/one-shot/flake-log.txt", out, "utf8");
  console.log(`attempt ${attempt}: FAILED (log: scripts/one-shot/flake-log.txt)`);
  const lines = out.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/^\s*✖/.test(line) || /AssertionError/.test(line) || /must be|must not/.test(line)) {
      console.log("  " + line.trim());
      if (/AssertionError/.test(line) && lines[i + 1]) console.log("  " + lines[i + 1].trim());
    }
  });
}
if (!sawFailure) console.log("no failure in 8 attempts - the flake did not reproduce");
