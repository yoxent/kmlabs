import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { assertRegistered } from "./guard-registration.mjs";

/* The commit reminder runs on the `stop` event, so nobody ever sees it fire in a
   test run — and its whole value is that it is either timely or silent. Two
   failures matter:

   - it triggers on a small change, which makes it noise and costs tokens on every
     turn (the exact thing this repo is trying to stop paying for)
   - it repeats after saying the same thing, which is the same problem with extra
     steps

   It runs the real script through the real protocol in a scratch repository, so a
   change that stops it reading git at all fails here rather than going quiet in a
   way that looks like "nothing to commit". */

const HOOK = join(process.cwd(), ".cursor", "hooks", "commit-reminder.mjs");

/* When these tests run inside `npm run verify` during a real pre-commit, the
   parent git has set GIT_INDEX_FILE (and friends) to the commit in progress. A
   scratch `git commit` that inherits them writes into that index and deletes
   every tracked path from the commit being attempted. Strip the vars so the
   scratch repo is a real one. */
function gitEnv() {
  const env = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  delete env.GIT_QUARANTINE_PATH;
  return env;
}

function git(cwd, args) {
  const out = spawnSync("git", args, { cwd, encoding: "utf8", env: gitEnv() });
  assert.equal(out.status, 0, `git ${args.join(" ")} failed: ${out.stderr}`);
  return out.stdout.trim();
}

/* A repository with one commit and a fixed author, so every case starts from the
   same place. */
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), "commit-reminder-"));
  git(dir, ["init", "-q"]);
  git(dir, ["config", "user.email", "test@example.test"]);
  git(dir, ["config", "user.name", "test"]);
  writeFileSync(join(dir, "a.txt"), "initial\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-qm", "initial"]);
  return dir;
}

/* What the hook says, if anything. Empty string means it stayed silent. */
function remind(cwd) {
  const out = spawnSync(process.execPath, [HOOK], {
    cwd,
    input: JSON.stringify({ hook_event_name: "stop" }),
    encoding: "utf8",
    env: gitEnv(),
  });
  assert.equal(out.status, 0, `the hook must always exit 0, got ${out.status}: ${out.stderr}`);
  const text = (out.stdout || "").trim();
  if (!text) return "";
  return JSON.parse(text).additional_context || "";
}

function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true });
}

test("a small change does not trigger a reminder", () => {
  /* Three files is a normal task. Nagging here would make the hook worthless. */
  const dir = scratch();
  try {
    writeFileSync(join(dir, "a.txt"), "changed\n");
    writeFileSync(join(dir, "b.mjs"), "// new\n");
    assert.equal(remind(dir), "");
  } finally {
    cleanup(dir);
  }
});

test("untracked source files trigger, because a diff never shows them", () => {
  /* This is the case that gets forgotten: new scripts and tests do not appear in
     `git diff` at all. */
  const dir = scratch();
  try {
    for (let i = 1; i <= 4; i++) writeFileSync(join(dir, `new${i}.mjs`), "// x\n");
    const said = remind(dir);
    assert.match(said, /untracked/, "the reason names the untracked files");
  } finally {
    cleanup(dir);
  }
});

test("many changed files trigger", () => {
  const dir = scratch();
  try {
    for (let i = 1; i <= 12; i++) {
      writeFileSync(join(dir, `file${i}.txt`), "x\n");
      git(dir, ["add", `file${i}.txt`]);
    }
    git(dir, ["commit", "-qm", "add many"]);
    for (let i = 1; i <= 12; i++) writeFileSync(join(dir, `file${i}.txt`), `changed ${i}\n`);
    const said = remind(dir);
    assert.match(said, /12 files/, "it counts what is uncommitted");
  } finally {
    cleanup(dir);
  }
});

test("it says the same thing only once", () => {
  /* The state file is what stops a reminder costing tokens on every turn. */
  const dir = scratch();
  try {
    for (let i = 1; i <= 4; i++) writeFileSync(join(dir, `new${i}.mjs`), "// x\n");
    assert.notEqual(remind(dir), "", "the first call says something");
    assert.equal(remind(dir), "", "the second call, with nothing changed, stays quiet");
    assert.ok(existsSync(join(dir, ".git", "commit-reminder.json")), "the state file is what remembers");
  } finally {
    cleanup(dir);
  }
});

test("committing clears the reminder", () => {
  const dir = scratch();
  try {
    for (let i = 1; i <= 4; i++) writeFileSync(join(dir, `new${i}.mjs`), "// x\n");
    assert.notEqual(remind(dir), "");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-qm", "work"]);
    assert.equal(remind(dir), "", "nothing uncommitted, so nothing to say");
  } finally {
    cleanup(dir);
  }
});

test("outside a git repository it is silent and exits zero", () => {
  /* The hook runs wherever the project is opened. A crash here would be reported
     as a hook failure on every turn. */
  const dir = mkdtempSync(join(tmpdir(), "commit-reminder-norepo-"));
  try {
    assert.equal(remind(dir), "");
  } finally {
    cleanup(dir);
  }
});

test("the reminder is registered on the stop event", () => {
  /* A hook that is not in hooks.json never runs, and nothing says so. */
  const config = JSON.parse(readFileSync(join(process.cwd(), ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.stop || []).map((h) => h.command).join(" ");
  assert.match(commands, /commit-reminder\.mjs/, "the reminder must be wired to stop");

  /* And the shell guards must survive the edit — the entry half of that is stated once,
     in `guard-registration.mjs`, so this file does not name a guard or restate it. */
  assertRegistered([]);
});
