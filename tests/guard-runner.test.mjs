import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/* The four judges share one worker. That is what makes a per-judge deadline possible at
   all: a synchronous function cannot be interrupted from the thread it blocks, so the
   host has to be able to kill the thread. This file pins both halves — a hung judge is
   cut off and the hook still answers, and a runner that dies without answering fails
   open rather than hanging the agent. */

const { askAll } = await import("../.cursor/hooks/guard-host.mjs");

const RUNNER = new URL("../.cursor/hooks/guard-runner.mjs", import.meta.url);
const GUARDS = [
  "guard-live-db.mjs",
  "guard-file-rewrite.mjs",
  "guard-destructive-git.mjs",
  "guard-junction-delete.mjs",
];

function scratch() {
  return mkdtempSync(join(tmpdir(), "kmlabs-runner-"));
}

test("a judge that hangs is cut off instead of wedging the hook", async () => {
  const dir = scratch();
  const stuck = join(dir, "stuck-worker.mjs");
  writeFileSync(
    stuck,
    'import { parentPort } from "node:worker_threads";\n'
      + 'parentPort.postMessage({ type: "start", index: 0 });\n'
      + "while (true) { /* a judge that never returns */ }\n",
    "utf8",
  );
  try {
    const started = Date.now();
    const answers = await askAll(stuck, ["guard-x.mjs"], "echo hi", dir, 250);
    const elapsed = Date.now() - started;
    assert.deepEqual(answers, [null], "a judge that never answers fails open");
    /* Slack for process startup, not for the loop: the point is that it returned at all. */
    assert.ok(elapsed < 3000, `askAll returned after ${elapsed} ms`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a judge that overruns its deadline is named in the log", async () => {
  /* A killed worker writes no line of its own, so without this the hook allows the
     command, says nothing, and the guard still looks armed. The line has to name the
     judge that hung and the ones that never ran after it. */
  const dir = scratch();
  const log = join(dir, "guard.log");
  const stuck = join(dir, "slow-worker.mjs");
  writeFileSync(
    stuck,
    'import { parentPort } from "node:worker_threads";\n'
      + 'parentPort.postMessage({ type: "start", index: 0 });\n'
      + 'parentPort.postMessage({ type: "result", index: 0, reason: null });\n'
      + 'parentPort.postMessage({ type: "start", index: 1 });\n'
      + "while (true) { /* the second judge never returns */ }\n",
    "utf8",
  );

  const previous = process.env.KMLABS_GUARD_LOG;
  process.env.KMLABS_GUARD_LOG = log;
  try {
    const answers = await askAll(
      stuck,
      ["guard-quick.mjs", "guard-slow.mjs", "guard-never.mjs"],
      "echo hi",
      dir,
      200,
    );
    assert.deepEqual(answers, [null, null, null], "everything unanswered fails open");

    const lines = readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const line = lines.find((entry) => /timed out/.test(String(entry.error)));
    assert.ok(line, "the deadline must leave a line: " + JSON.stringify(lines));
    assert.equal(line.guard, "guard-slow.mjs", "naming the judge that was running");
    assert.match(line.error, /200 ms/, "and for how long it was given");
    assert.deepEqual(line.skipped, ["guard-never.mjs"], "and what never got a turn");
    assert.equal(line.command, "echo hi");
  } finally {
    if (previous === undefined) delete process.env.KMLABS_GUARD_LOG;
    else process.env.KMLABS_GUARD_LOG = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a runner that exits without answering fails open", async () => {
  const dir = scratch();
  const quitter = join(dir, "quitter-worker.mjs");
  writeFileSync(quitter, 'process.exit(0);\n', "utf8");
  try {
    const started = Date.now();
    const answers = await askAll(quitter, ["guard-x.mjs", "guard-y.mjs"], "echo hi", dir, 5000);
    assert.deepEqual(answers, [null, null]);
    assert.ok(Date.now() - started < 3000, "an early exit must not wait for the deadline");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the real runner answers in guard order", async () => {
  const cwd = process.cwd();
  const denied = await askAll(RUNNER, GUARDS, "cat README.md > README.md", cwd, 5000);
  assert.equal(denied.length, GUARDS.length);
  assert.match(String(denied[1]), /onto itself/, "the rewrite rule is index 1");
  assert.deepEqual(
    denied.filter((r, i) => i !== 1 && r),
    [],
    "no other rule claims a self-redirect",
  );

  const allowed = await askAll(RUNNER, GUARDS, "echo hi", cwd, 5000);
  assert.deepEqual(allowed, [null, null, null, null]);
});
