import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/* Whole-tree destructive git is the thing that actually did damage this session:
   `git checkout HEAD -- .` discarded the user's uncommitted `AGENTS.md` and
   `public/view-production.mjs`. `file-safety.mdc` already forbade it and the file
   was never loaded, so the ban is a process now.

   The deny cases are the ones that cannot be undone: nothing in git holds a
   snapshot of work that was never committed.

   The allow cases matter as much. A guard that blocks `git checkout main` or
   `git stash push` gets switched off within a day, and then it guards nothing. */

const HOOK = join(process.cwd(), ".cursor", "hooks", "guard-destructive-git.mjs");

/* Git hands its own environment to a pre-commit hook — GIT_INDEX_FILE always, GIT_DIR
   when the commit runs in a linked worktree — and every `git` this file spawns inherits
   it. Measured 2026-12-05: run under the hook, a fixture's `git add -A` staged its own
   `a.txt` and `src/b.ts` into THIS repository's index instead of the temp copy, and a
   commit built from that index deleted all 277 files (reset before it left the machine).
   The same leak put `core.bare = true` in this checkout's config. Fixtures are meant to
   be isolated, so the git variables are dropped before anything is spawned. */
const GIT_VARS = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
];

/* Read at spawn time, not once at load, so a test can dirty `process.env` and watch a
   fixture child stay clean. */
function cleanEnv() {
  const env = { ...process.env };
  for (const key of GIT_VARS) delete env[key];
  return env;
}

/* The scrub is the fix for the destructive commit, so it is pinned at the boundary
   where the damage happened: a real child process must not see the variables. A
   source grep would keep passing even if they were dropped and re-added. */
test("a fixture child never sees this repository's git environment", () => {
  const saved = {};
  for (const key of GIT_VARS) saved[key] = process.env[key];
  process.env.GIT_DIR = "C:/leak/.git";
  process.env.GIT_INDEX_FILE = "C:/leak/.git/index";
  try {
    const env = cleanEnv();
    for (const key of GIT_VARS) assert.equal(env[key], undefined, `${key} survived the scrub`);
    assert.equal(env.PATH ?? env.Path, process.env.PATH ?? process.env.Path, "the rest of the environment is kept");

    const out = spawnSync(
      process.execPath,
      ["-e", "process.stdout.write(JSON.stringify([process.env.GIT_DIR ?? null, process.env.GIT_INDEX_FILE ?? null]))"],
      { env, encoding: "utf8" },
    );
    assert.equal(out.status, 0);
    assert.deepEqual(JSON.parse(out.stdout), [null, null], "a fixture child must not inherit them");
  } finally {
    for (const key of GIT_VARS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

/* Every case runs in a temp repo this test creates and dirties. Never the
   developer's tree: a guard test that depends on local uncommitted work would
   pass or fail depending on what someone happened to be editing. */
function dirtyRepo() {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-"));
  execSync("git init -q && git config user.email t@t && git config user.name t", { cwd: dir, env: cleanEnv() });
  writeFileSync(join(dir, "a.txt"), "one");
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "b.ts"), "one");
  execSync("git add -A && git commit -qm init", { cwd: dir, env: cleanEnv() });
  writeFileSync(join(dir, "a.txt"), "changed");
  return dir;
}

/* What the hook decides for one command, driven through the real protocol:
   JSON on stdin, JSON on stdout. Testing the rules in-process would pass even if
   the hook stopped being executable or stopped reading its input. */
function permissionIn(command, cwd) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command, tool_name: "Shell", cwd }),
    encoding: "utf8",
    cwd,
    env: cleanEnv(),
  });
  assert.equal(out.status, 0, "the hook must always exit 0");
  const parsed = JSON.parse(out.stdout || "{}");
  return parsed.permission === "deny" ? "deny" : "allow";
}

const denied = (command, cwd, why) => assert.equal(permissionIn(command, cwd), "deny", why);
const allowed = (command, cwd, why) => assert.equal(permissionIn(command, cwd), "allow", why);

/* ---------------- the commands that discard uncommitted work ---------------- */

test("whole-tree restores are denied on a dirty tree", () => {
  const cwd = dirtyRepo();
  for (const cmd of [
    "git checkout -- .",
    "git checkout .",
    "git checkout HEAD -- .",
    "git checkout HEAD -- src/",
    "git restore .",
    "git restore --worktree .",
    "git reset --hard",
    "git reset --hard HEAD~1",
    "git clean -fd",
    "git clean -fdx",
    "git stash drop",
    "git stash clear",
  ]) denied(cmd, cwd, cmd + " must be denied");
});

test("force checkout is denied, branch or not", () => {
  /* Driven against a throwaway dirty repo before writing this: `git checkout -f
     master` reverted the modified file, and the guard allowed the command. `-f`
     discards local modifications without asking, whatever it is pointed at. */
  const cwd = dirtyRepo();
  for (const cmd of [
    "git checkout -f main",
    "git checkout --force main",
    "git checkout -f HEAD",
    "git checkout -f",
  ]) denied(cmd, cwd, cmd + " must be denied");
});

test("removing a dirty worktree with --force is denied", () => {
  /* Also driven first: `git worktree remove --force` deleted a worktree holding
     uncommitted edits. The guard reads the worktree's own status, so it still
     refuses when this tree is clean and only the worktree has work in it. */
  const cwd = dirtyRepo();
  const wt = mkdtempSync(join(tmpdir(), "kmlabs-wt-"));
  execSync(`git worktree add -q "${wt}"`, { cwd, env: cleanEnv() });
  writeFileSync(join(wt, "a.txt"), "work in the worktree");

  denied(`git worktree remove --force "${wt}"`, cwd, "the worktree holds uncommitted work");
  execSync("git checkout -- a.txt", { cwd, env: cleanEnv() });
  denied(`git worktree remove -f "${wt}"`, cwd, "a clean main tree does not make it safe");
  allowed(`git worktree remove "${wt}"`, cwd, "without force, git refuses a dirty worktree itself");
  allowed(`git worktree list`, cwd, "listing removes nothing");
  execSync(`git worktree remove --force "${wt}"`, { cwd, env: cleanEnv() });
});

/* ---------------- the same tree, the forms that are safe ---------------- */

test("the safe forms are allowed on the same dirty tree", () => {
  const cwd = dirtyRepo();
  for (const cmd of [
    "git checkout -- a.txt",
    "git checkout main",
    "git checkout -b feature",
    "git restore --staged a.txt",
    "git reset",
    "git reset --soft HEAD~1",
    "git stash push -u",
    "git status --porcelain",
    "npm test",
  ]) allowed(cmd, cwd, cmd + " must be allowed");
});

test("a clean tree allows everything", () => {
  /* Nothing is at risk when there is nothing uncommitted, so the guard stays out
     of the way — that is what keeps it switched on for the day it matters. */
  const cwd = dirtyRepo();
  execSync("git checkout -- a.txt", { cwd, env: cleanEnv() });
  assert.equal(readFileSync(join(cwd, "a.txt"), "utf8"), "one", "fixture must be clean");
  allowed("git checkout HEAD -- .", cwd, "nothing is at risk on a clean tree");
  allowed("git reset --hard", cwd, "nothing is at risk on a clean tree");
  allowed("git checkout -f HEAD", cwd, "a forced checkout discards nothing on a clean tree");
});

test("an unparseable or empty command is allowed", () => {
  const cwd = dirtyRepo();
  allowed("", cwd, "empty");
  allowed("some-tool --flag", cwd, "no git");
});

/* ---------------- global flags must not hide the subcommand ---------------- */

test("global git flags do not slip past the guard", () => {
  /* `git -C path reset --hard` is the same command with a detour. If the parser
     only looks at argv[1] it sees `-C` and allows everything after it. */
  const cwd = dirtyRepo();
  denied("git -C . reset --hard", cwd, "a global flag must not hide the subcommand");
  denied("git --no-pager checkout -- .", cwd, "a global flag must not hide the subcommand");
  denied("git --no-pager clean -fd", cwd, "a global flag must not hide the subcommand");
});

test("a magic pathspec that means the whole tree is denied", () => {
  /* `:/` and `:(top)` select from the repo root, so `git checkout HEAD -- :/` restores
     everything. The sweep detector knew `.`, directories and globs, and read `:/` as a
     single unnamed file, so the act went through. Found by driving the hook against a
     dirty temp repo, which is how the `.` case was pinned too. */
  const cwd = dirtyRepo();
  for (const cmd of [
    "git checkout HEAD -- :/",
    "git checkout -- :/",
    "git restore --source HEAD --worktree :/",
    "git restore :/",
    "git checkout HEAD -- :(top)",
    "git checkout HEAD -- :(top)/",
  ]) denied(cmd, cwd, cmd + " must be denied");

  /* A magic pathspec naming one file is the safe form, not the sweep. */
  allowed("git checkout -- :/a.txt", cwd, "one named file stays allowed");
});

test("a PowerShell call operator does not hide the command", () => {
  /* `& git ...` is how PowerShell runs a command; without stripping the operator
     the first token is `&`, the parser never sees `git`, and the guard is off. */
  const cwd = dirtyRepo();
  denied("& git checkout HEAD -- .", cwd, "the call operator must not be a bypass");
  denied("& git reset --hard", cwd, "the call operator must not be a bypass");
});

test("a chained or repeated command is judged on its own merits", () => {
  /* A destructive command hidden behind `;` or `&&` is still destructive, and a
     safe command first must not excuse it. */
  const cwd = dirtyRepo();
  denied("git status --porcelain; git checkout HEAD -- .", cwd, "the second command counts");
  denied("npm test && git clean -fdx", cwd, "the second command counts");
  allowed("git status --porcelain && npm test", cwd, "neither command is destructive");
});

/* ---------------- the repository itself, not the files in it ---------------- */

test("config writes and init are denied inside this checkout", () => {
  /* Both happened for real on 2026-12-05, and both came from a command typed at the
     wrong prompt rather than from a test: `git init --bare` re-initialised this
     checkout at 14:48 (core.bare = true, after which every git command failed with
     "this operation must be run in a work tree"), and the same window left
     `user.email t@t` and a `[submodule]` section in `.git/config` — the exact values
     `dirtyRepo()` writes into its throwaway repo. The guard now refuses, because a
     worktree shares this config and there is no reason to write it from an agent. */
  const repo = process.cwd();
  for (const cmd of [
    "git config core.bare true",
    "git config core.bare false",
    "git config user.email t@t",
    "git config --local core.worktree ..",
    "git config --unset core.bare",
    "git config --remove-section submodule",
    "git -C . config core.bare true",
    "git init",
    "git init -q",
    "git init --bare",
  ]) denied(cmd, repo, cmd + " must be denied in the real checkout");

  /* Reads stay: diagnosing a broken config is the first thing anyone does after it
     breaks. Writes outside this checkout stay too, because that is where fixtures live. */
  for (const cmd of [
    "git config --get core.bare",
    "git config --list",
    "git config --show-origin --get user.email",
    "git config --global user.name",
  ]) allowed(cmd, repo, cmd + " only reads or hits the global file");

  const tmp = mkdtempSync(join(tmpdir(), "kmlabs-cfg-"));
  allowed("git config user.email t@t", tmp, "a fixture repo is not this checkout");
  allowed("git init", tmp, "fixtures belong in the system temp directory");
});

/* ---------------- a clean tree is not the only allow ---------------- */

test("a command that cannot be judged is allowed", () => {
  /* A guard that breaks when it is confused gets disabled, and then it guards
     nothing. `guard-live-db.mjs` makes the same trade. */
  allowed("git", process.cwd(), "bare git has no subcommand to judge");
  allowed("echo 'git checkout -- .'", process.cwd(), "a string argument is not a command to run");
});

/* ---------------- registration ---------------- */

test("the guard is registered alongside the other shell guards", () => {
  /* Cursor runs one entry now (`.cursor/hooks/cursor-guards.mjs`), so a guard is
     registered by being in the shared list that entry reads. */
  const config = JSON.parse(readFileSync(join(process.cwd(), ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.beforeShellExecution || []).map((h) => h.command).join(" ");
  assert.match(commands, /cursor-guards\.mjs/, "Cursor must run the shell guards");
  const host = readFileSync(join(process.cwd(), ".cursor", "hooks", "guard-host.mjs"), "utf8");
  /* Adding one must not remove the others: an unregistered guard silently does nothing. */
  for (const name of ["guard-destructive-git.mjs", "guard-live-db.mjs", "guard-file-rewrite.mjs"]) {
    assert.ok(host.includes(`"${name}"`), name + " must stay in the shared guard list");
  }
});

test("a repository whose status cannot be read is refused, not waved through", () => {
  /* `core.bare = true` in a repo that still has a work tree makes `git status` fail.
     The guard used to allow there, so `git reset --hard` was silently unguarded —
     measured on this checkout at 14:48. It cannot tell whether there is work to lose,
     so it refuses and names the usual cause. */
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-bare-"));
  try {
    execSync("git init --bare", { cwd: dir, stdio: "ignore", env: cleanEnv() });
    denied("git reset --hard", dir, "a repository whose status cannot be read");
    denied("git checkout -f main", dir, "the forced form too");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a directory outside any repository is still allowed", () => {
  /* The refusal above must not spread: with no repository there is nothing to
     protect, and git will refuse by itself. */
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-plain-"));
  try {
    allowed("git reset --hard", dir, "no repository here");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
