import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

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

   The second is a rule rather than a check on a number: a count that is not written
   down cannot be wrong. Where the number matters, point at `npm test`, which prints
   it. */

const readme = await readFile("README.md", "utf8");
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
