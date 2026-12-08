import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

/* The inspector is a convenience, but `reconcile` asserts something the app never
   does: that the four Customers cards are one consistent story. That assertion is
   worth a test of its own, so a change to the summary cannot break the arithmetic
   without something failing here.

   The remaining cases are about the tool being honest rather than useful: a
   missing file, a file that is not a shop record, and an unknown command all have
   to fail loudly instead of printing an empty table that reads like a real
   answer. */

/* Three cases read `test-data/shop-copy.json`, the gitignored copy `npm run db:copy`
   writes from production. A fresh clone and the GitHub Actions runner have no copy, and
   `scripts/verify.mjs` already treats that as "not a fault in the tree" when it skips
   the reconcile step. Failing here instead made `verify` red on every push, so these
   cases skip with the same note wherever the copy is absent and still run on every
   machine that has done real work on the shop. */
const COPY = "test-data/shop-copy.json";
const NO_COPY = existsSync(COPY) ? false : `no ${COPY} — run \`npm run db:copy\` to run this`;

const run = promisify(execFile);

async function inspect(args) {
  try {
    const { stdout, stderr } = await run(process.execPath, ["scripts/inspect.mjs", ...args], { encoding: "utf8" });
    return { code: 0, stdout, stderr };
  } catch (e) {
    return { code: e.code, stdout: e.stdout || "", stderr: e.stderr || "" };
  }
}

test("the inspector is read-only by construction", async () => {
  /* It must not open a database or write anything. Reaching for a driver or a
     connection string here would be the first step back towards a tool that can
     be pointed at the live shop by accident. */
  const src = await readFile("scripts/inspect.mjs", "utf8");
  assert.doesNotMatch(src, /from\s+"pg"|require\("pg"\)|@electric-sql|POSTGRES_URL|\.env\.local/,
    "no database driver or connection string");
  assert.doesNotMatch(src, /writeFile|appendFile|mkdir|unlink|rm\(/,
    "nothing is written");
});

test("reconcile passes on the copy, and exits zero", { skip: NO_COPY }, async () => {
  const result = await inspect(["reconcile"]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /all checks pass/);
  /* The four checks are the ones a reader would do by hand; losing one would let
     the arithmetic drift unnoticed. */
  assert.match(result.stdout, /value = lines \+ special requests \+ custom print \+ fees/);
  assert.match(result.stdout, /grand total = down-payment base \+ fees/);
  assert.match(result.stdout, /profit = value − cost/);
  assert.match(result.stdout, /sum of line costs = cost card/);
});

test("costs agrees with the summary it prints", { skip: NO_COPY }, async () => {
  /* The category split and the card are computed two different ways in the
     script. They have to land on the same peso, or one of them is wrong. */
  const result = await inspect(["costs"]);
  assert.equal(result.code, 0, result.stderr);
  const sum = /sum (₱[\d,]+\.\d\d)\s+vs card (₱[\d,]+\.\d\d)\s+(match|MISMATCH)/.exec(result.stdout);
  assert.ok(sum, "the costs command states its own agreement check");
  assert.equal(sum[1], sum[2], "the parts add up to the card");
  assert.equal(sum[3], "match");
});

test("every line is accounted for by a known costing state", { skip: NO_COPY }, async () => {
  const result = await inspect(["lines"]);
  assert.equal(result.code, 0, result.stderr);
  const at = result.stdout.indexOf("COUNT BY COSTING STATE");
  assert.ok(at > 0, "the states are counted");
  const counted = result.stdout.slice(at);
  /* States are the four the model can produce. An "unknown" row would mean the
     script met a line it cannot classify, which is the thing worth failing on. */
  assert.doesNotMatch(counted, /unknown/);
  assert.match(counted, /(recorded|estimated|today's rates|from text|no cost)/);
  /* Every counted line has a row, so the counts must total the lines printed. */
  const rows = result.stdout.slice(0, at).split("\n").filter((l) => /^\s+KM[0-9]/.test(l));
  const total = [...counted.matchAll(/^\s+\S.*?(\d+)\s*$/gm)]
    .map((m) => Number(m[1]))
    .reduce((a, b) => a + b, 0);
  assert.equal(total, rows.length, "the per-state counts add up to the lines listed");
});

test("a file that is not a shop record is refused, not summarised as empty", async () => {
  const result = await inspect(["costs", "package.json"]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /does not look like a shop record/);
});

test("a missing file names the command that makes it", async () => {
  const result = await inspect(["costs", "test-data/definitely-not-here.json"]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /npm run db:copy/);
});

test("an unknown command prints usage and exits non-zero", async () => {
  const result = await inspect(["nonsense"]);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /Usage: npm run inspect/);
});
