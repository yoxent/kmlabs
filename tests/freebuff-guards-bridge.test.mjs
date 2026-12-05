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

/* The payload captured from the installed hook: `cwd` sits beside `tool_input`, not
   inside it, and the tool name is `Bash` — the matcher that selected it, which covers
   `process_start` too. Driving anything else here would leave a branch untested and a
   fallback unproven. */
function command(text, cwd = REPO) {
  return drive({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: text }, cwd });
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
  for (const cmd of ["npm test", "git status --porcelain"]) {
    const r = command(cmd);
    assert.equal(r.status, 0, cmd + " must be allowed");
    assert.equal(r.stderr, "", cmd + " must say nothing");
  }
});

test("a non-shell tool is not judged", () => {
  const r = drive({
    hook_event_name: "PreToolUse",
    tool_name: "read_files",
    tool_input: { command: "cat a.txt > a.txt" },
    cwd: REPO,
  });
  assert.equal(r.status, 0);
});

test("a payload with no command is not judged", () => {
  /* `process_write` also arrives under `Bash`, and carries stdin rather than a command.
     Pinned so the gap is a decision on record rather than an accident: there is no
     command string to judge, so it passes. */
  const stdinTyping = drive({
    hook_event_name: "PreToolUse",
    tool_name: "Bash",
    tool_input: { id: "p1", data: "rm -rf build\n" },
  });
  assert.equal(stdinTyping.status, 0, "stdin typing has no command string to judge");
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
     guard that stopped running.

     The comparison runs one way because the directory also holds helpers the guards
     import (`log-decision.mjs`) that the bridge must NOT run as guards. Equality could
     not tell them apart by name, and it failed for a reason unrelated to the rule: a
     guard caught mid-rename made the two sets disagree for a second, so this test
     failed about one run in two while the bridge was entirely correct. */
  const host = readFileSync(join(REPO, ".cursor", "hooks", "guard-host.mjs"), "utf8");
  const listed = [...new Set([...host.matchAll(/"guard-[a-z-]+\.mjs"/g)].map((m) => m[0].slice(1, -1)))].sort();
  assert.ok(listed.length > 0, "the shared list names at least one guard");
  /* A name the bridge lists but that is gone means every Freebuff command pays a
     spawn that fails. Equality used to catch this incidentally; check it directly. */
  for (const name of listed) {
    assert.ok(
      readdirSync(join(REPO, ".cursor", "hooks")).includes(name),
      `the shared list names ${name}, which is not in .cursor/hooks`,
    );
  }
  /* A guard is a file that exports the function the runner calls, not a file whose name
     starts with `guard-`. The adapter's own worker, `guard-runner.mjs`, sits beside them
     and exports no `judgeCommand`; counting it by name demanded it be listed as a guard,
     which would spawn a worker whose only output is worker messages. A genuinely new
     guard still fails this when the bridge forgets it, because it exports that function. */
  const onDisk = readdirSync(join(REPO, ".cursor", "hooks"))
    .filter((name) => /^guard-.*\.mjs$/.test(name))
    .filter((name) => readFileSync(join(REPO, ".cursor", "hooks", name), "utf8").includes("export function judgeCommand"))
    .sort();
  assert.deepEqual(
    onDisk.filter((name) => !listed.includes(name)),
    [],
    "every guard-*.mjs beside the bridge must be listed in it, or that guard does not run under Freebuff",
  );
});

test("every guard the adapter runs is also registered for Cursor", () => {
  /* The other direction. Each guard's own test asserts its name is in hooks.json, and
     the test above compares the adapter's list to the directory — nothing went from
     the list to Cursor's registry. Add a guard, wire it into the adapter, forget
     `.cursor/hooks.json`, and Cursor alone was silently unarmed with every suite green. */
  const config = JSON.parse(readFileSync(join(REPO, ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.beforeShellExecution || []).map((h) => h.command);

  /* One entry, not four: Cursor starting four Node processes per command is what this
     replaced. A second entry would silently double every decision. */
  assert.equal(commands.length, 1, "beforeShellExecution must hold exactly one guard entry");
  assert.match(commands[0], /cursor-guards\.mjs/, "and it must be the one runner");

  /* Both hosts import the same list, which is what makes the registration true by
     construction: a guard added there runs under Cursor and Freebuff in the same edit. */
  const cursor = readFileSync(join(REPO, ".cursor", "hooks", "cursor-guards.mjs"), "utf8");
  assert.match(cursor, /from "\.\/guard-host\.mjs"/, "the Cursor runner must read the shared list");
  const adapter = readFileSync(HOOK, "utf8");
  assert.match(adapter, /from "\.\/guard-host\.mjs"/, "so must the adapter");
});
