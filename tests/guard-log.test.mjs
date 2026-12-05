/* Drives the guards with KMLABS_GUARD_LOG set.

   The log exists because every guard fails open, so a guard that crashes or times out
   is indistinguishable from one that allowed the command. These cases pin the two
   properties that make it useful: a decision always writes one line, and a log that
   cannot be written never changes the verdict. */

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const REPO = process.cwd();
const HOOKS = join(REPO, ".cursor", "hooks");

/* One command per guard, with the verdict it is expected to reach. The junction guard
   is given a path that does not exist: it allows that, which is the point — an allow
   is a decision and has to appear in the log too.

   The git guard allows a destructive form on a CLEAN tree deliberately (nothing is at
   risk), so its case carries the tree it needs: a temp repository with one modified
   file. Asking at this checkout's root made the verdict depend on whether the tree
   happened to be dirty, which is why this went red on a clean clone and on CI. */
const CASES = [
  ["guard-file-rewrite.mjs", "cat a.txt > a.txt", "deny"],
  ["guard-live-db.mjs", "curl -X POST http://localhost:3000/api/orders -d '{}'", "deny"],
  ["guard-junction-delete.mjs", "rm -rf no-such-directory-anywhere", "allow"],
  ["guard-destructive-git.mjs", "git reset --hard", "deny", "dirty"],
];

/* A temp repository with one committed file and one uncommitted edit — the state the
   git guard refuses to discard. It lives under the system temp directory because the
   guard itself refuses `git init` inside this checkout. */
function dirtyRepo() {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-dirty-"));
  const git = (...args) =>
    spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
      cwd: dir,
      encoding: "utf8",
    });
  git("init", "-q");
  writeFileSync(join(dir, "a.txt"), "one", "utf8");
  git("add", "a.txt");
  git("commit", "-qm", "one");
  writeFileSync(join(dir, "a.txt"), "two", "utf8");
  assert.equal(git("status", "--porcelain").stdout.trim(), "M a.txt",
    "the fixture has to be dirty for the git guard's deny to mean anything");
  return dir;
}

function run(guard, command, logPath, cwd = REPO) {
  const env = { ...process.env };
  delete env.KMLABS_GUARD_LOG;
  if (logPath) env.KMLABS_GUARD_LOG = logPath;

  const out = spawnSync(process.execPath, [join(HOOKS, guard)], {
    input: JSON.stringify({ command, tool_name: "Shell", cwd }),
    encoding: "utf8",
    env,
    cwd,
  });
  const verdict = JSON.parse(out.stdout || "{}").permission === "deny" ? "deny" : "allow";
  return { status: out.status, verdict };
}

function lines(file) {
  return readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

test("every guard writes one line per decision", () => {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-log-"));
  const dirty = dirtyRepo();
  try {
    const file = join(dir, "guard.log");
    for (const [guard, command, want, tree] of CASES) {
      const cwd = tree === "dirty" ? dirty : REPO;
      assert.equal(run(guard, command, file, cwd).verdict, want, guard + " verdict");
    }
    run("guard-file-rewrite.mjs", "npm test", file);

    const written = lines(file);
    assert.equal(written.length, CASES.length + 1, "one line per decision, no more");
    assert.equal(
      written.filter((entry) => entry.verdict === "deny").length,
      CASES.filter((one) => one[2] === "deny").length,
    );
    for (const entry of written) {
      assert.equal(typeof entry.at, "string", "each line carries a timestamp");
      assert.match(entry.guard, /^guard-[a-z-]+\.mjs$/);
      assert.equal(typeof entry.command, "string");
    }
    assert.equal(written[written.length - 1].verdict, "allow");
    assert.equal(written[written.length - 1].command, "npm test");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(dirty, { recursive: true, force: true });
  }
});

test("a log that cannot be written does not change the verdict", () => {
  /* A directory path makes appendFileSync throw; the decision must be the same one the
     guard would have made, or the log becomes a way to disarm it. */
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-log-"));
  try {
    const blocked = run("guard-file-rewrite.mjs", "cat a.txt > a.txt", dir);
    assert.equal(blocked.verdict, "deny", "an unwritable log must not turn a deny into an allow");
    const allowed = run("guard-file-rewrite.mjs", "npm test", dir);
    assert.equal(allowed.verdict, "allow");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an unreadable payload is still logged as a decision", () => {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-log-"));
  try {
    const file = join(dir, "guard.log");
    const out = spawnSync(process.execPath, [join(HOOKS, "guard-file-rewrite.mjs")], {
      input: "not json",
      encoding: "utf8",
      env: { ...process.env, KMLABS_GUARD_LOG: file },
    });
    assert.notEqual(JSON.parse(out.stdout || "{}").permission, "deny", "it allows");
    const written = lines(file);
    assert.equal(written.length, 1);
    assert.equal(written[0].verdict, "allow");
    assert.equal(written[0].command, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the log file is appended to, not replaced", () => {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-log-"));
  try {
    const file = join(dir, "guard.log");
    writeFileSync(file, '{"at":"earlier","guard":"manual","verdict":"allow"}\n', "utf8");
    run("guard-file-rewrite.mjs", "npm test", file);
    const written = lines(file);
    assert.equal(written.length, 2);
    assert.equal(written[0].guard, "manual", "an existing log is extended, not truncated");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the fail-open catch allows and logs when a guard throws", () => {
  /* No input reaches this branch. A guard only throws on a platform fault, not on a
     command: the filesystem and git calls sit inside per-call try/catch, which null-byte
     cwds, null-byte targets and patched node:fs / node:child_process modules all showed
     by producing an ordinary allow with no error line. Staging a genuine platform fault
     is not possible from a test.

     So the branch is pinned by mutation: a COPY of each guard, original untouched except
     one injected throw at the top of its outermost try, run through the real protocol.
     Delete the catch and this fails on the exit status, which is what a crash would do. */
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-catch-"));
  try {
    const file = join(dir, "guard.log");
    const env = { ...process.env, KMLABS_GUARD_LOG: file };
    for (const guard of [
      "guard-destructive-git.mjs",
      "guard-junction-delete.mjs",
      "guard-file-rewrite.mjs",
      "guard-live-db.mjs",
    ]) {
      rmSync(file, { force: true });
      const source = readFileSync(join(HOOKS, guard), "utf8");
      /* The outermost try starts at column 0; the inner ones are indented. Matched
         CRLF-tolerantly because these files carry mixed line endings. */
      /* Two shapes: a plain top-level try, or the entry moved into `run()` so the
         module can also be imported for its `judge`. Either way the throw lands at the
         top of the entry, which is what this test is about. */
      const outer = [...source.matchAll(/(?:^|\r?\n)(?:try \{|async function run\(\) \{\r?\n\s*try \{)/g)]
        .pop();
      assert.ok(outer, guard + " must keep a top-level `try {` for this to mutate");
      const at = outer.index + outer[0].length;
      /* Insert first, then rewrite the helper import: the rewrite shifts the offsets
         the insertion depends on. The copy lives outside the hooks directory, so the
         relative import would not resolve. */
      const helper = new URL("log-decision.mjs", "file://" + join(HOOKS, "x")).href;
      const mutated = (source.slice(0, at) + '\n  throw new Error("injected fault");' + source.slice(at))
        .replace('from "./log-decision.mjs"', 'from ' + JSON.stringify(helper));
      const copy = join(dir, guard);
      writeFileSync(copy, mutated, "utf8");

      const out = spawnSync(process.execPath, [copy], {
        input: JSON.stringify({ command: "npm test", tool_name: "Shell", cwd: REPO }),
        encoding: "utf8",
        env,
        cwd: REPO,
      });
      assert.equal(out.status, 0, guard + " must not crash the shell tool");
      assert.notEqual(JSON.parse(out.stdout || "{}").permission, "deny", guard + " allows");
      /* Two lines: the catch logs the error, then its own allow() logs the decision.
         The error line is what this test is about. */
      const failure = lines(file).find((entry) => entry.verdict === "error");
      assert.ok(failure, guard + " logs the crash, not a rule");
      assert.match(failure.error, /injected fault/, guard + " logs why it threw");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
