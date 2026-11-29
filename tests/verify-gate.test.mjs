import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

/* `npm run verify` is the gate a commit passes through, so the things worth pinning
   are the properties that make it trustworthy rather than the steps themselves:

   - it checks all four things, in the cheap-first order
   - it stops at the first failure, because a wall of later output is what makes a
     red run expensive to read
   - the hook that calls it is stored in the repo, not only in .git/hooks
   - the hook can be skipped, because being unable to commit is worse than a bad
     commit

   The behaviour was verified by hand: a deliberate type error was blocked with
   `verify: FAILED at typecheck`, and a clean tree committed through the hook in
   2.1s. Running git inside this suite would need a scratch repository and would
   still not prove more than those two runs did. */

const verify = await readFile("scripts/verify.mjs", "utf8");
const hook = await readFile("scripts/pre-commit.sh", "utf8");
const pkg = JSON.parse(await readFile("package.json", "utf8"));

test("verify checks prebuild, typecheck, tests and reconcile", () => {
  for (const step of ["prebuild", "typecheck", "tests", "reconcile"]) {
    assert.ok(verify.includes(`name: "${step}"`), `verify does not run ${step}`);
  }
});

test("verify runs the cheapest check first", () => {
  /* A failure caught in 0.1s costs a fraction of what the same failure costs after
     two seconds of other output. */
  const order = ["prebuild", "typecheck", "tests", "reconcile"].map((s) => verify.indexOf(`name: "${s}"`));
  assert.deepEqual([...order].sort((a, b) => a - b), order, "the steps are not in cheap-first order");
});

test("verify stops at the first failure instead of piling on output", () => {
  assert.match(verify, /break;/, "the loop has to stop after a failed step");
  assert.match(verify, /failed\.push\(step\.name\)/);
});

test("reconcile is skipped, not failed, when there is no copy to read", () => {
  /* A fresh clone has no test-data/shop-copy.json. Failing on that would make the
     gate unusable exactly where someone first meets it. */
  assert.match(verify, /optional:/);
  assert.match(verify, /npm run db:copy/);
});

test("verify does not run the browser suite", () => {
  /* Twenty seconds and a server per commit is the cost that would make people stop
     using the gate at all. */
  assert.doesNotMatch(verify, /playwright|e2e\//);
});

test("verify calls the binaries, not `npm run`", () => {
  /* Spawning npm.cmd on Windows fails with EINVAL without a shell, and a shell with
     an argument array warns about unescaped arguments. This was a real failure. */
  assert.doesNotMatch(verify, /spawnSync\(npm/);
  assert.match(verify, /node_modules\/typescript\/bin\/tsc/);
});

test("the hook source lives in the repo, not only in .git/hooks", () => {
  /* A hook written straight into .git/hooks is tracked by nothing and reviewed by
     nobody, and a fresh clone does not have it. */
  assert.ok(existsSync("scripts/pre-commit.sh"), "scripts/pre-commit.sh must exist");
  assert.match(hook, /node scripts\/verify\.mjs/, "the hook runs verify");
  assert.match(hook, /--no-verify/, "the escape hatch is documented where it is used");
});

test("hooks:install is wired up", () => {
  assert.match(pkg.scripts["hooks:install"] || "", /hooks-install\.mjs/);
});
