import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { QUOTATION_SPECS } from "../e2e/quotation-job.mjs";

/* Documentation drifts silently. Nothing fails when a doc names a command that was
   renamed, and the person who finds out is whoever follows it and gets "missing
   script". This session produced exactly that: the README claimed 457 tests while
   492 ran, because the count was written down in prose.

   Only the mechanically checkable claims are checked here. Whether the prose is
   still TRUE is not something a test can decide — that is the judgement the
   workflow deliberately keeps with the person doing the work.

   What is checkable:
     - every `npm run <script>` named in a doc exists in package.json
     - a doc does not state a test count, because that changes on every commit
     - the browser-spec count a doc states is the number `e2e:quotation` runs
     - the specs AGENTS.md lists are the ones `e2e:quotation` runs

   The second is a rule rather than a check on a number: a count that is not written
   down cannot be wrong. Where the number matters, point at `npm test`, which prints
   it. */

const readme = await readFile("README.md", "utf8");
const agents = await readFile("AGENTS.md", "utf8");
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const scripts = new Set(Object.keys(pkg.scripts));

test("every npm script named in the README exists", () => {
  /* `--` separates a script from its arguments; the name is what precedes it. */
  const named = [...readme.matchAll(/npm run ([a-z][\w:-]*)/g)].map((m) => m[1]);
  const unique = [...new Set(named)];
  const missing = unique.filter((name) => !scripts.has(name));

  assert.deepEqual(
    missing,
    [],
    "the README names scripts that package.json does not have:\n"
      + missing.map((m) => `  npm run ${m}`).join("\n"),
  );
  assert.ok(unique.length > 0, "the README documents at least one script");
});

test("the README does not state a test count", () => {
  /* A written count is wrong after the next test is added, and nothing notices.
     `npm test` prints the real one. */
  const claims = [...readme.matchAll(/\b\d{2,4}\s+tests?\b/gi)].map((m) => m[0]);
  assert.deepEqual(
    claims,
    [],
    "the README states a test count, which drifts on every commit. "
      + "Say `npm test` prints how many it ran instead:\n  " + claims.join(", "),
  );
});

test("the documented workflow order is the one that works", () => {
  /* `db:copy` then `pg:dev`: the copy has to exist before the server seeds from it.
     Reversing them would start an empty shop, which looks like a broken app. */
  const copyAt = readme.indexOf("npm run db:copy");
  const devAt = readme.indexOf("npm run pg:dev");
  assert.ok(copyAt > 0 && devAt > 0, "both commands are documented");
  assert.ok(copyAt < devAt, "db:copy is documented before pg:dev, which is the order that works");
});

/* The browser specs are counted in prose away from package.json: the README's
   `e2e:quotation` line, its description of the `e2e-quotation` job, the workflow's
   job comment and two counts on one AGENTS.md line. The first two read "ten" while
   the script ran five, and nothing looked at any of them. The script is the owner —
   it is the only one that runs — so every claim states the number of specs it names
   and is checked against the script rather than against another doc. */

const SPEC_FILE = /e2e\/[\w-]+\.spec\.mjs/g;

const COUNT_WORDS = new Map([
  ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6],
  ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10], ["eleven", 11], ["twelve", 12], ["thirteen", 13],
  ["fourteen", 14], ["fifteen", 15], ["sixteen", 16], ["seventeen", 17],
  ["eighteen", 18], ["nineteen", 19], ["twenty", 20],
  ["twenty-one", 21], ["twenty-two", 22], ["twenty-three", 23], ["twenty-four", 24],
  ["twenty-five", 25], ["twenty-six", 26], ["twenty-seven", 27], ["twenty-eight", 28],
  ["twenty-nine", 29],
]);

/* Reads "five" or "5" out of one line. A count written some other way fails
   loudly rather than being skipped, because a skipped claim is exactly the drift
   this test exists to catch.

   `where` names the claim; `file` and the match offset make the failure print
   `README.md:627`, the shape `docs-identifiers.test.mjs` already uses, so a red
   run jumps to the sentence. The label stays because two AGENTS.md claims share
   one line. */
function statedSpecs(where, file, text, pattern) {
  const found = text.match(pattern);
  assert.ok(found, `${file} no longer states ${where} in a form this check reads`);
  const line = text.slice(0, found.index).split("\n").length;
  const raw = found[1].toLowerCase();
  const count = /^\d+$/.test(raw) ? Number(raw) : COUNT_WORDS.get(raw);
  assert.ok(count, `${file}:${line} says "${found[1]}", which is not a number this check reads`);
  return { at: `${file}:${line}`, where, count };
}

test("the docs count and name the browser specs that e2e:quotation runs", async () => {
  const verify = await readFile(".github/workflows/verify.yml", "utf8");
  const script = pkg.scripts["e2e:quotation"] || "";
  /* The job list lives in `e2e/quotation-job.mjs`; the npm script only points at
     the wrapper. Parsing package.json for `e2e/*.spec.mjs` would read nothing. */
  assert.match(
    script,
    /scripts\/e2e\.mjs --quotation/,
    "e2e:quotation must run through scripts/e2e.mjs --quotation (catalogue seed)",
  );
  const specNames = new Set(QUOTATION_SPECS);
  const specCount = specNames.size;

  /* `[\w-]` because a count above twenty is one of the hyphenated words, and a
     plain `\w+` would stop at the hyphen and stop matching the line. */
  const claims = [
    statedSpecs("the e2e:quotation npm line", "README.md", readme, /# the ([\w-]+) shop browser specs/),
    statedSpecs("the e2e-quotation job description", "README.md", readme, /runs ([\w-]+) browser specs/),
    statedSpecs("the e2e job comment", ".github/workflows/verify.yml", verify, /# The ([\w-]+) shop browser specs/),
    statedSpecs("the shop-specs line", "AGENTS.md", agents, /The ([\w-]+) shop browser specs are outside/),
    statedSpecs("the e2e:quotation sentence", "AGENTS.md", agents, /`npm run e2e:quotation` runs all ([\w-]+) \(/),
  ];
  const wrong = claims.filter((claim) => claim.count !== specCount);

  assert.deepEqual(
    wrong,
    [],
    "the docs state a browser-spec count the CI script does not run:\n"
      + wrong.map((c) => `  ${c.at}  ${c.where} says ${c.count}; quotation-job names ${specCount}`).join("\n")
      + "\nCount the entries in e2e/quotation-job.mjs and say that number.",
  );
  /* Guards the guard: an empty list makes every count look wrong, and a pattern
     that stopped matching makes every count look right. */
  assert.ok(specCount > 0, "quotation-job names at least one spec");

  /* The AGENTS.md line also spells the specs out by name, which is where a rename
     goes stale while the count stays right. The slice runs between the two anchors
     the count claims read, so a spec named earlier in that bullet — customer-pick,
     in the seam sentence — never reaches this comparison. */
  const listed = agents.match(/The [\w-]+ shop browser specs are outside[\s\S]*?runs all [\w-]+ \(/);
  assert.ok(listed, "AGENTS.md still lists its shop browser specs in a form this check reads");
  const listedNames = new Set(listed[0].match(SPEC_FILE) || []);

  const drift = [
    ...[...specNames]
      .filter((name) => !listedNames.has(name))
      .map((name) => `  e2e:quotation runs ${name}; AGENTS.md does not list it`),
    ...[...listedNames]
      .filter((name) => !specNames.has(name))
      .map((name) => `  AGENTS.md lists ${name}; e2e:quotation does not run it`),
  ];

  assert.deepEqual(
    drift,
    [],
    "AGENTS.md's spec list and e2e:quotation disagree:\n"
      + drift.join("\n")
      + "\nList exactly the `e2e/*.spec.mjs` files in e2e/quotation-job.mjs.",
  );
});
