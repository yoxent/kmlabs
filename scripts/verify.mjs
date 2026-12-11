/* One command that answers "is this tree safe to commit?".

   Why it exists: the session-end ritual was "sync docs then commit", and the
   expensive part was reading a large diff to work out whether anything was broken.
   All four things that can actually be checked mechanically take between ten and
   fifty seconds together, and most of it is the suite: the same tree ran in 10s and
   in 50s on 2026-12-11, so the figure follows how fast this machine starts a process
   rather than what the gate covers. Either way the reading was buying almost nothing.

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
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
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

function gitDir(root) {
  const out = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: root, encoding: "utf8", env: process.env });
  const dir = String(out.stdout || "").trim();
  return dir ? resolve(root, dir) : "";
}

/* Every tracked path the working copy holds differently from the index: the
   leftovers a slice commit must not show the steps. Modified and deleted, never
   added: an `A` in this diff is a path the index only names (`git add -N`), with no
   content to hold the file at. Untracked files are not listed at all, because a
   commit that adds one has it in the index too. */
export function pathsOffTheIndex(root) {
  const diff = spawnSync("git", ["diff", "--name-only", "--diff-filter=MD", "-z"], { cwd: root, env: process.env });
  if (diff.status !== 0) return [];
  return diff.stdout.toString("utf8").split("\0").filter(Boolean);
}

/* Where a staged run keeps what it took, under the git directory: the working copy
   of each held path under `work/`, and `manifest.json`. A path with no file under
   `work/` is one the working copy had deleted, which its manifest entry says with an
   empty `backup`. */
function stagedDir(root) {
  return join(gitDir(root), "verify-staged");
}

function sha(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

/* Hold each path at its index content. The blobs are read first, then the backups,
   then the manifest, then the substitutions: a kill leaves either the working copy
   untouched or a manifest that can put it back. */
export function holdIndexTree(root) {
  const pending = pathsOffTheIndex(root).map(function (path) {
    const blob = spawnSync("git", ["show", ":" + path], { cwd: root, env: process.env });
    /* Every listed path has content in the index, so a failure here is a broken
       index, not a path to delete. Stop before anything moves. */
    if (blob.status !== 0) {
      throw new Error("git show :" + path + " failed: " + String(blob.stderr || "").trim());
    }
    return { path: path, bytes: blob.stdout };
  });
  if (!pending.length) return null;
  const dir = stagedDir(root);
  rmSync(dir, { recursive: true, force: true });
  /* Made here, not by the first backup: a run whose every held path was deleted in
     the working copy takes no backup, and the manifest write then had no folder. */
  mkdirSync(dir, { recursive: true });
  const manifest = pending.map(function (item) {
    /* An empty backup means the working copy had no file: the restore then removes
       it instead of copying one back. */
    const entry = { path: item.path, backup: "", hash: sha(item.bytes) };
    const file = resolve(root, item.path);
    if (existsSync(file)) {
      entry.backup = "work/" + item.path;
      const backup = join(dir, entry.backup);
      mkdirSync(dirname(backup), { recursive: true });
      copyFileSync(file, backup);
    }
    return entry;
  });
  /* Written to a temp name, then renamed over the real one. A rename within one
     folder is atomic, so a reader either sees no manifest or a whole one; a kill
     during a direct write would leave half a JSON object, and recovery reads it. */
  const temp = join(dir, "manifest.json.tmp");
  writeFileSync(temp, JSON.stringify(manifest));
  renameSync(temp, join(dir, "manifest.json"));
  pending.forEach(function (item) {
    const file = resolve(root, item.path);
    /* Git tracks no folders, so deleting the last file in one can leave it gone,
       and the hold then has no parent to write the index content into. */
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, item.bytes);
  });
  return { root: root, dir: dir, manifest: manifest };
}

/* Put back only what still holds what the hold wrote. A file saved during the run,
   or edited after a kill, is newer than its backup and stays; the paths left are
   returned so the run can say which ones it spared. */
export function restoreIndexTree(state) {
  const left = [];
  state.manifest.forEach(function (entry) {
    const file = resolve(state.root, entry.path);
    const held = existsSync(file) && sha(readFileSync(file)) === entry.hash;
    if (!held) {
      left.push(entry.path);
      return;
    }
    if (entry.backup) {
      /* A held file means its folder existed when the hold wrote it, so this only
         answers a folder removed during the run. It costs a call and keeps the copy
         from failing on a path the run itself disturbed. */
      mkdirSync(dirname(file), { recursive: true });
      copyFileSync(join(state.dir, entry.backup), file);
    } else rmSync(file, { force: true });
  });
  rmSync(state.dir, { recursive: true, force: true });
  return left;
}

/* Undo a run killed between the hold and the restore. Both modes call it, so a
   manual `npm run verify` after a kill does not test a held tree in silence. */
export function recoverIndexTree(root) {
  const dir = stagedDir(root);
  const file = join(dir, "manifest.json");
  /* A kill before the manifest was written moved nothing; the folder is rubbish. */
  if (!existsSync(file)) {
    rmSync(dir, { recursive: true, force: true });
    return null;
  }
  /* A manifest no restore can read names no path, so it cannot say where the
     backups go. Keep them and say where: deleting them would lose the only copy of
     the work the held tree replaced. */
  const keep = function (why) { return { restored: 0, left: [], kept: dir, why: why }; };
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return keep(error.message);
  }
  if (!Array.isArray(manifest)) return keep("not a list of paths");
  /* A list of something else is no better: every entry has to say which path it
     stands for, or the restore has nowhere to put a backup. */
  const usable = manifest.every(function (entry) {
    return entry
      && typeof entry.path === "string" && entry.path !== ""
      && typeof entry.backup === "string"
      && typeof entry.hash === "string";
  });
  if (!usable) return keep("an entry does not name a path and its backup");
  const left = restoreIndexTree({ root: root, dir: dir, manifest: manifest });
  return { restored: manifest.length - left.length, left: left };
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
  /* Both modes recover first: a killed run leaves the tree held, and a manual run
     must not test that tree in silence. */
  const recovered = recoverIndexTree(root);
  if (recovered && recovered.kept) {
    console.log(`\n— not recovered: ${recovered.kept} holds a manifest it cannot read (${recovered.why})`);
    console.log(`— stopped: the tree is still held at the index content. The working copies are`);
    console.log(`  in ${recovered.kept}; put them back by hand, then run this again.`);
    /* Both modes stop here. The tree is held, so a manual run would test the index
       content in silence, and a staged run has nothing to hold and would clear the
       folder the message just named. Nothing below this line may run. */
    return 1;
  } else if (recovered) {
    console.log(`\n— recovered: ${recovered.restored} path(s) put back`
      + (recovered.left.length ? `, ${recovered.left.length} left as edited since: ${recovered.left.join(", ")}` : ""));
  }
  if (!stagedRun) return runSteps();
  const state = holdIndexTree(root);
  if (!state) {
    console.log("\n— staged: the working copy already matches the index");
    return runSteps();
  }
  console.log(`\n— staged: ${state.manifest.length} path(s) held at the index, the tree this commit makes`);
  let code = 1;
  try {
    code = runSteps();
  } finally {
    /* A restore that throws leaves the tree at the index, so say so instead of
       letting the run end quietly: the backups are still under the folder named. */
    try {
      const left = restoreIndexTree(state);
      if (left.length) console.log(`\nverify: left ${left.length} path(s) as edited during the run: ${left.join(", ")}`);
    } catch (error) {
      console.error(`\nverify: could not put the working copies back: ${error.message}`);
      console.error(`verify: they are still held; backups are in ${state.dir}\n`);
    }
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
