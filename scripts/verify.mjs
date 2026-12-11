/* One command that answers "is this tree safe to commit?".

   Why it exists: the session-end ritual was "sync docs then commit", and the
   expensive part was reading a large diff to work out whether anything was broken.
   All four things that can actually be checked mechanically take about 2.6 seconds
   together, so the reading was buying almost nothing.

   What it does NOT do: run the browser suite. `npm run e2e` needs a server and a
   browser and takes twenty seconds; a commit is not the moment for that. It also
   does not review whether the docs still match the code — that is a judgement, and
   a judgement made at session end from a cold start is the one this repo has
   already got wrong twice.

   Steps, cheapest first, because the earlier a failure appears the less there is to
   read:

     1. prebuild   the generated files match their sources, and the sources parse
     2. typecheck  the TypeScript half, which no unit test covers
     3. tests      the model and server rules
     4. reconcile  the Customers cards still add up on the copy's data

   Reconcile is skipped with a note when there is no copy to read, rather than
   failing: a fresh clone has not run `npm run db:copy`, and that is not a fault in
   the tree. */

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();

/* The binaries, not `npm run`. Spawning `npm.cmd` on Windows fails with EINVAL
   unless a shell is used, and using a shell with an argument array warns about
   unescaped arguments — so calling what npm would call is both shorter and safer.
   It also skips npm's own startup, which is most of the wall time. */
const TSC = resolve(root, "node_modules/typescript/bin/tsc");

/* Git hands its own environment to a pre-commit hook — GIT_INDEX_FILE always, GIT_DIR
   when the commit runs in a linked worktree. Every `git` a test spawns inherits them,
   so a fixture's `git add -A` writes into THIS repository's index instead of its own
   mkdtemp() copy. Measured 2026-12-05: with GIT_INDEX_FILE set to this index, one run
   of the guard suite left the fixture's `a.txt` and `src/b.ts` staged here, and a
   commit built from that index deleted all 277 files (reset before it pushed). The
   same leak explains `core.bare = true` and `user.email t@t` appearing in
   `.git/config`: a fixture's `git config` ran against the real repository. The test
   suite is meant to be isolated, so these are dropped before any step runs. */
export const GIT_ENV = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
];

/* Exported so a test can drive the scrub and inspect a real child's environment,
   rather than reading this source and asserting that a string appears in it. */
export function scrubGitEnv(source = process.env) {
  const env = { ...source };
  for (const key of GIT_ENV) delete env[key];
  return env;
}

const ENV = scrubGitEnv();

/* The hook passes --staged: the tree this commit will make is the index, and a
   slice commit leaves the rest of the work in the working copy. Three commits on
   2026-12-11 shipped a pin without the code it reads, each green here and red in
   CI, because this gate read the working copy. So in that mode the files the
   index holds differently are held at their index content for the run, and put
   back afterwards. A manual `npm run verify` still reads the working copy, which
   is what someone running it by hand wants to check. */
const stagedRun = process.argv.includes("--staged");

/* git's own environment, not the scrubbed one: the hook's GIT_INDEX_FILE names the
   index being committed, and that is exactly what this has to read. */
function git(args, options) {
  return spawnSync("git", args, { cwd: root, encoding: "utf8", env: process.env, ...options });
}

export function gitDir(root) {
  const out = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: root, encoding: "utf8", env: process.env });
  const dir = String(out.stdout || "").trim();
  return dir ? resolve(root, dir) : "";
}

/* Every tracked path the working copy holds differently from the index: the
   leftovers a slice commit must not show the steps. Untracked files stay as they
   are — a commit that adds one has it in the index too. */
export function pathsOffTheIndex(root) {
  const diff = spawnSync("git", ["diff", "--name-only", "-z"], { cwd: root, env: process.env });
  if (diff.status !== 0) return [];
  return diff.stdout.toString("utf8").split("\0").filter(Boolean);
}

/* Hold each path at its index content. A backup of the working copy goes to
   `.git/verify-staged/`, and the manifest there lists them, so a run that is
   killed mid-way can be undone — the next staged run restores it first. */
export function holdIndexTree(root) {
  const paths = pathsOffTheIndex(root);
  if (!paths.length) return null;
  const dir = join(gitDir(root), "verify-staged");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const held = paths.map(function (path, index) {
    const blob = spawnSync("git", ["show", ":" + path], { cwd: root, env: process.env });
    const file = resolve(root, path);
    const backup = existsSync(file) ? join(dir, String(index)) : "";
    if (backup) copyFileSync(file, backup);
    if (blob.status === 0) writeFileSync(file, blob.stdout);
    else rmSync(file, { force: true }); /* deleted in the index */
    return { path: path, file: file, backup: backup };
  });
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(held));
  return { dir: dir, held: held };
}

export function restoreIndexTree(state) {
  if (!state) return;
  state.held.forEach(function (entry) {
    if (entry.backup) copyFileSync(entry.backup, entry.file);
    else rmSync(entry.file, { force: true });
  });
  rmSync(state.dir, { recursive: true, force: true });
}

/* A run killed between the hold and the restore leaves the tree at the index. */
function recoverKilledRun(root) {
  const dir = join(gitDir(root), "verify-staged");
  const manifest = join(dir, "manifest.json");
  if (!existsSync(manifest)) return;
  restoreIndexTree({ dir: dir, held: JSON.parse(readFileSync(manifest, "utf8")) });
  console.log("verify: put back the working copies a killed staged run left held");
}

/* The test runner takes its files from `scripts["test:unit"]` in package.json, so that
   list keeps one source of truth. `npm test` is this gate, which is why the file list
   moved off it: a list on `test` that named a test spawning `test` would re-enter this
   script for ever. `tests/test-script-guard.test.mjs` is what makes sure the list
   itself is complete. */
function testFiles() {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const script = pkg.scripts && pkg.scripts["test:unit"] ? pkg.scripts["test:unit"] : "";
  return [...String(script).matchAll(/tests\/[\w.-]+\.test\.mjs/g)].map((m) => m[0]);
}

const steps = [
  {
    name: "prebuild",
    why: "the generated files match webapp/index.html, styles and the model",
    run: () => spawnSync(process.execPath, ["scripts/prebuild.mjs"], { cwd: root, stdio: "inherit", env: ENV }),
  },
  {
    name: "typecheck",
    why: "the TypeScript routes and libs, which the unit tests do not reach",
    run: () => spawnSync(process.execPath, [TSC, "--noEmit"], { cwd: root, stdio: "inherit", env: ENV }),
  },
  {
    name: "tests",
    why: "the costing, session, and merge rules",
    run: () => spawnSync(process.execPath, ["--test", ...testFiles()], { cwd: root, stdio: "inherit", env: ENV }),
  },
  {
    name: "reconcile",
    why: "the Customers cards still add up on real data",
    optional: !existsSync(resolve(root, "test-data/shop-copy.json")),
    skipNote: "no test-data/shop-copy.json — run `npm run db:copy` to include this",
    run: () => spawnSync(process.execPath, ["scripts/inspect.mjs", "reconcile"], { cwd: root, stdio: "inherit", env: ENV }),
  },
];

function runSteps() {
  const failed = [];
  const started = Date.now();

  for (const step of steps) {
    if (step.optional) {
      console.log(`\n— ${step.name}: skipped (${step.skipNote})`);
      continue;
    }
    console.log(`\n— ${step.name}: ${step.why}`);
    const result = step.run();
    if (result.status !== 0) {
      failed.push(step.name);
      /* Stop at the first failure: a later step running on a tree an earlier one
         rejected produces noise, and the noise is what costs tokens to read. */
      break;
    }
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  if (failed.length) {
    console.error(`\nverify: FAILED at ${failed[0]} after ${seconds}s`);
    console.error("Fix that step, then run `npm run verify` again.\n");
    return 1;
  }

  console.log(`\nverify: all checks pass in ${seconds}s`);
  console.log("Not covered: the browser suite (npm run e2e) and whether the docs still match.\n");
  return 0;
}

function main() {
  if (!stagedRun) return runSteps();
  recoverKilledRun(root);
  const state = holdIndexTree(root);
  if (!state) {
    console.log("\n— staged: the working copy already matches the index");
    return runSteps();
  }
  console.log(`\n— staged: ${state.held.length} path(s) held at the index, the tree this commit makes`);
  let code = 1;
  try {
    code = runSteps();
  } finally {
    restoreIndexTree(state);
    /* Prebuild wrote its outputs from the held sources; rebuild them from the
       working copy, or the next run reads a sheet for the commit that was never
       made. Silent: its own step already reported. */
    spawnSync(process.execPath, ["scripts/prebuild.mjs"], { cwd: root, stdio: "ignore", env: ENV });
  }
  return code;
}

/* Importable for its scrub without running the gate: the test imports this file. */
const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exit(main());
