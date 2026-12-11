import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { GIT_ENV, scrubGitEnv, pathsOffTheIndex, holdIndexTree, restoreIndexTree } from "../scripts/verify.mjs";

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
  assert.match(hook, /node scripts\/verify\.mjs --staged/, "the hook runs verify on the index");
  assert.match(hook, /--no-verify/, "the escape hatch is documented where it is used");
});

test("the gate reads the tree the commit makes, not the working copy", () => {
  /* Three commits on 2026-12-11 shipped a pin without the code it read: each was
     green through this gate, which read the working copy, and red in CI, which
     reads the pushed tree. So the hook passes --staged, and a manual run keeps
     reading the working copy, which is what someone checking their work wants. */
  assert.match(hook, /verify\.mjs --staged/);
  assert.doesNotMatch(pkg.scripts.verify || "", /--staged/, "`npm run verify` stays on the working copy");
  assert.match(verify, /function holdIndexTree/, "verify holds the index content");
  assert.match(verify, /finally\s*\{[\s\S]*restoreIndexTree/, "and puts the working copies back");
});

test("holding the index swaps the file, and restoring brings the work back", () => {
  /* A real scratch repository, because the question is what git says, not what a
     mock answers. Fixtures live in the system temp folder (see AGENTS). */
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-staged-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  try {
    git(["init", "--quiet"]);
    writeFileSync(join(repo, "pin.txt"), "index version\n");
    git(["add", "pin.txt"]);
    writeFileSync(join(repo, "pin.txt"), "working version\n");

    assert.deepEqual(pathsOffTheIndex(repo), ["pin.txt"], "the staged path is the one that differs");
    const state = holdIndexTree(repo);
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "index version\n", "the file reads the index");
    assert.ok(existsSync(join(repo, ".git", "verify-staged", "manifest.json")), "a killed run can be undone");

    restoreIndexTree(state);
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "working version\n", "the work comes back");
    assert.equal(existsSync(join(repo, ".git", "verify-staged")), false, "and the backups go with it");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("every step runs without this repository's git environment", () => {
  /* git exports GIT_INDEX_FILE to a pre-commit hook, and GIT_DIR when the commit runs
     in a linked worktree. Inherited by the suite, a fixture's `git add -A` wrote into
     THIS repository's index: a commit built from it deleted all 277 files on
     2026-12-05 (reset before it left the machine). Pinned at the child boundary,
     because a source grep would keep passing if the variables were dropped then
     re-added around the check. */
  const dirty = { ...process.env, GIT_DIR: "C:/leak/.git", GIT_INDEX_FILE: "C:/leak/.git/index", KMLABS_KEEP: "yes" };
  const env = scrubGitEnv(dirty);
  for (const key of GIT_ENV) assert.equal(env[key], undefined, `${key} survived the scrub`);
  assert.equal(env.KMLABS_KEEP, "yes", "the scrub removes git variables, not the environment");

  const child = spawnSync(
    process.execPath,
    ["-e", "process.stdout.write(JSON.stringify([process.env.GIT_DIR ?? null, process.env.GIT_INDEX_FILE ?? null]))"],
    { env, encoding: "utf8" },
  );
  assert.equal(child.status, 0);
  assert.deepEqual(JSON.parse(child.stdout), [null, null], "a real child must not see them");

  /* Every step hands that environment to its spawn; one left out would inherit the
     hook's variables again. Five: the four steps, and the prebuild that rebuilds
     the generated files after a staged run puts the working copies back. */
  assert.equal((verify.match(/env: ENV/g) || []).length, 5, "a step spawns without the scrubbed env");
});

test("hooks:install is wired up", () => {
  assert.match(pkg.scripts["hooks:install"] || "", /hooks-install\.mjs/);
});
