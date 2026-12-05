/* Drives `.cursor/hooks/freebuff-guards.mjs` through its real protocol.

   This test exists because the failure mode of an adapter is silence: a bridge that
   reads the wrong stdin field, or prints Cursor's JSON where Claude Code expects an
   exit code, allows everything and looks healthy. So each case asserts the exit code
   itself (2 blocks, 0 allows), not just that the process ran.

   The deny cases are chosen to hit different guards, so a list that only ever reaches
   one guard fails here rather than in the shop. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = join(REPO, ".cursor", "hooks", "freebuff-guards.mjs");

function drive(payload) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(payload),
    encoding: "utf8",
  });
  return { status: out.status, stderr: out.stderr || "", stdout: out.stdout || "" };
}

function command(text, cwd = REPO) {
  return drive({ hook_event_name: "PreToolUse", tool_name: "run_terminal_command", tool_input: { command: text, cwd } });
}

test("a self-truncating rewrite is blocked", () => {
  const r = command("cat a.txt > a.txt");
  assert.equal(r.status, 2, "exit 2 is the only code that blocks a PreToolUse call");
  assert.match(r.stderr, /same path|temporary file/i, "the model must be told why, and what to do instead");
});

test("a write to the live shop API is blocked", () => {
  const r = command("curl -X POST http://localhost:3000/api/state/write -d '{}'");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /:3999|PGlite/i, "the deny names the safe port");
});

test("ordinary commands are allowed", () => {
  for (const cmd of ["npm test", "npm run guard:test", "node --test tests/dom.test.mjs", "git status --porcelain"]) {
    const r = command(cmd);
    assert.equal(r.status, 0, cmd + " must be allowed");
    assert.equal(r.stderr, "", cmd + " must say nothing");
  }
});

test("a non-shell tool is not judged", () => {
  const r = drive({
    hook_event_name: "PreToolUse",
    tool_name: "read_files",
    tool_input: { command: "cat a.txt > a.txt", cwd: REPO },
  });
  assert.equal(r.status, 0);
});

test("another project's commands are left alone", () => {
  const elsewhere = mkdtempSync(join(tmpdir(), "kmlabs-bridge-"));
  writeFileSync(join(elsewhere, "a.txt"), "original\n");

  const r = command("cat a.txt > a.txt", elsewhere);
  assert.equal(r.status, 0, "these guards encode this repo's hazards, not every repo's");
  assert.equal(readFileSync(join(elsewhere, "a.txt"), "utf8"), "original\n");
});

test("an unreadable payload allows", () => {
  const out = spawnSync(process.execPath, [HOOK], { input: "not json", encoding: "utf8" });
  assert.equal(out.status, 0);
  const empty = drive({});
  assert.equal(empty.status, 0);
});

test("the guard list reaches every guard file on disk", () => {
  /* Compare the bridge's list against the DIRECTORY, not against a written-out
     list. An earlier version of this test hardcoded the four names it expected,
     so adding a fifth guard would leave it green while that guard — and only that
     one — was silently unarmed under Freebuff. A guard missing from the list is a
     guard that stopped running. */
  const bridge = readFileSync(HOOK, "utf8");
  const listed = [...new Set([...bridge.matchAll(/"guard-[a-z-]+\.mjs"/g)].map((m) => m[0].slice(1, -1)))].sort();
  const onDisk = readdirSync(join(REPO, ".cursor", "hooks"))
    .filter((name) => /^guard-.*\.mjs$/.test(name))
    .sort();
  assert.deepEqual(
    listed,
    onDisk,
    "the bridge must name every guard beside it, or that guard does not run under Freebuff",
  );
});
