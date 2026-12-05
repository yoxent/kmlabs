import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from "node:fs";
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

/* Every case runs in a temp repo this test creates and dirties. Never the
   developer's tree: a guard test that depends on local uncommitted work would
   pass or fail depending on what someone happened to be editing. */
function dirtyRepo() {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-"));
  const gitDir = join(dir, ".git");
  /* Hooks dir lives outside the temp work tree so it does not show up as
     untracked and keep the "clean tree" fixture dirty. */
  const hooks = mkdtempSync(join(tmpdir(), "kmlabs-guard-hooks-"));
  /* Pin GIT_DIR/GIT_WORK_TREE. Under a linked worktree, ambient GIT_* / -C
     alone has rewritten this feature branch to a junk "init" commit twice. */
  const env = { ...process.env, GIT_DIR: gitDir, GIT_WORK_TREE: dir };
  delete env.GIT_COMMON_DIR;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  const git = (args) => {
    const out = spawnSync("git", args, { encoding: "utf8", env, cwd: dir });
    if (out.status !== 0) {
      throw new Error((out.stderr || out.stdout || "git failed").trim());
    }
    return out;
  };
  git(["init", "-q"]);
  const top = git(["rev-parse", "--show-toplevel"]).stdout.trim().replace(/\\/g, "/");
  const want = dir.replace(/\\/g, "/");
  if (top.toLowerCase() !== want.toLowerCase()) {
    throw new Error("dirtyRepo toplevel mismatch: " + top + " !== " + want);
  }
  git(["config", "user.email", "t@t"]);
  git(["config", "user.name", "t"]);
  git(["config", "core.hooksPath", hooks]);
  writeFileSync(join(dir, "a.txt"), "one");
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "b.ts"), "one");
  git(["add", "-A"]);
  git(["commit", "-qm", "init"]);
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
  const env = {
    ...process.env,
    GIT_DIR: join(cwd, ".git"),
    GIT_WORK_TREE: cwd,
  };
  delete env.GIT_COMMON_DIR;
  delete env.GIT_INDEX_FILE;
  const out = spawnSync("git", ["checkout", "--", "a.txt"], { encoding: "utf8", env, cwd });
  assert.equal(out.status, 0, out.stderr || out.stdout);
  assert.equal(readFileSync(join(cwd, "a.txt"), "utf8"), "one", "fixture must be clean");
  allowed("git checkout HEAD -- .", cwd, "nothing is at risk on a clean tree");
  allowed("git reset --hard", cwd, "nothing is at risk on a clean tree");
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

/* ---------------- a clean tree is not the only allow ---------------- */

test("a command that cannot be judged is allowed", () => {
  /* A guard that breaks when it is confused gets disabled, and then it guards
     nothing. `guard-live-db.mjs` makes the same trade. */
  allowed("git", process.cwd(), "bare git has no subcommand to judge");
  allowed("echo 'git checkout -- .'", process.cwd(), "a string argument is not a command to run");
});

/* ---------------- registration ---------------- */

test("the guard is registered alongside the other shell guards", () => {
  const config = JSON.parse(readFileSync(join(process.cwd(), ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.beforeShellExecution || []).map((h) => h.command).join(" ");
  assert.match(commands, /guard-destructive-git\.mjs/, "the destructive-git guard must be registered");
  /* Adding one must not remove the others: an unregistered hook silently does nothing. */
  assert.match(commands, /guard-live-db\.mjs/, "the live-db guard must survive the edit");
  assert.match(commands, /guard-file-rewrite\.mjs/, "the rewrite guard must survive the edit");
});
