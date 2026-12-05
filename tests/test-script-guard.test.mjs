import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

/* The `test:unit` script lists its files by hand. That list is the only thing deciding
   what runs, so a test file that exists but is not named there never executes —
   and nothing reports it. This session hit that twice: a new file was added and
   silently did not run until someone remembered to edit package.json.

   `npm test` is the whole gate (`scripts/verify.mjs`), and verify takes its file list
   from `test:unit`. The list cannot live on `test`: a test that spawns `npm test`
   would re-enter the gate and run itself again, without end.

   The check is cheap and it is the only thing standing between "the suite is
   green" and "the suite is green because it did not run the file that would have
   failed".

   Deliberately compares both directions: a file on disk that is missing from the
   list, and a file in the list that no longer exists. The second one is not
   hypothetical — a deleted or renamed test leaves a name behind, and `node --test`
   treats a missing path as an error rather than skipping it, so the whole suite
   would fail with a confusing message about a bare filename. */

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const gate = pkg.scripts && pkg.scripts.test;
const script = pkg.scripts && pkg.scripts["test:unit"];
const guardScript = pkg.scripts && pkg.scripts["guard:test"];

test("npm test runs the gate, and test:unit runs the suites", () => {
  assert.ok(gate, "package.json has no scripts.test");
  assert.match(gate, /node\s+scripts\/verify\.mjs/, "the test script runs the gate");
  assert.ok(script, "package.json has no scripts[\"test:unit\"]");
  assert.match(script, /node\s+--test\b/, "test:unit runs node --test");
  /* The gate reads the list from `test:unit`; a list left on `test` would be invisible
     to verify, and every suite would silently stop running. */
  assert.doesNotMatch(gate, /node\s+--test\b/, "the file list belongs on test:unit, not test");
});

/* Paths as they appear in the script: `tests/foo.test.mjs`, in order. */
function listedIn(script) {
  return [...String(script).matchAll(/tests\/[\w.-]+\.test\.mjs/g)].map((m) => m[0]);
}

test("every test file on disk is named in the test script", async () => {
  const onDisk = (await readdir("tests"))
    .filter((name) => name.endsWith(".test.mjs"))
    .map((name) => `tests/${name}`)
    .sort();

  const listed = [...new Set(listedIn(script))].sort();
  const missing = onDisk.filter((file) => !listed.includes(file));

  assert.deepEqual(
    missing,
    [],
    "these test files exist but are not in the `test` script, so they never run:\n"
      + missing.map((f) => `  ${f}`).join("\n")
      + "\nAdd them to scripts[\"test:unit\"] in package.json.",
  );
});

test("the test script names no file that is gone", async () => {
  /* A stale name makes `node --test` fail on the whole run with "Could not find"
     for a path nobody remembers deleting. */
  const onDisk = new Set(
    (await readdir("tests")).filter((name) => name.endsWith(".test.mjs")).map((name) => `tests/${name}`),
  );
  const listed = [...new Set(listedIn(script))];
  const ghosts = listed.filter((file) => !onDisk.has(file));

  assert.deepEqual(
    ghosts,
    [],
    "the `test` script names files that do not exist, which fails the whole run:\n"
      + ghosts.map((f) => `  ${f}`).join("\n"),
  );
});

/* `guard:test` is the fast loop people run while editing a guard. It is hand-kept in
   the same way `test` is, and nothing above looks at it: a guard test added to `test`
   and forgotten in `guard:test` runs only in the slow suite, so the loop that exists
   to catch a broken guard silently skips the new one. */

test("every guard test on disk is named in the guard:test script", async () => {
  const onDisk = (await readdir("tests"))
    .filter((name) => /^guard-.*\.test\.mjs$/.test(name))
    .map((name) => `tests/${name}`)
    .sort();
  const listed = [...new Set(listedIn(guardScript))].sort();
  const missing = onDisk.filter((file) => !listed.includes(file));

  assert.deepEqual(
    missing,
    [],
    "these guard tests exist but are not in the `guard:test` script, so the fast guard loop never runs them:\n"
      + missing.map((f) => `  ${f}`).join("\n")
      + "\nAdd them to scripts[\"guard:test\"] in package.json.",
  );
});

test("the guard:test script names no file that is gone", async () => {
  const onDisk = new Set(
    (await readdir("tests")).filter((name) => name.endsWith(".test.mjs")).map((name) => `tests/${name}`),
  );
  const ghosts = [...new Set(listedIn(guardScript))].filter((file) => !onDisk.has(file));

  assert.deepEqual(
    ghosts,
    [],
    "the `guard:test` script names files that do not exist, which fails that run:\n"
      + ghosts.map((f) => `  ${f}`).join("\n"),
  );
});

test("this guard is itself in the list", async () => {
  /* If it were not, the guard would only run when someone runs it by hand — which
     is the situation it exists to prevent. */
  const listed = listedIn(script);
  assert.ok(
    listed.some((f) => f.endsWith("test-script-guard.test.mjs")),
    "test-script-guard.test.mjs must be listed in scripts[\"test:unit\"] or it cannot guard anything",
  );
});
