/* Drives `scripts/check-freebuff-hooks.mjs` against fixture hooks files.

   Why this matters more than it looks: the hook entry lives in the machine's home
   directory, so nothing else in the suite can notice when it is absent. This script is
   the one check that can, which makes its own failure modes worth pinning: a false
   "armed" would be worse than no check at all. */

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { localizePasteBlock, readmeBlock } from "../scripts/check-freebuff-hooks.mjs";

const REPO = process.cwd();
const SCRIPT = resolve(REPO, "scripts", "check-freebuff-hooks.mjs");
/* Forward slashes, as the real entry writes it. */
const ADAPTER = resolve(REPO, ".cursor", "hooks", "freebuff-guards.mjs").replace(/\\/g, "/");
const README = readFileSync(join(REPO, "README.md"), "utf8");
/* The same finder the script prints with, imported rather than restated: a second copy
   of the rule would drift, and noticing a wrong block is this test's whole job. */
const README_BLOCK = readmeBlock(README);
const PASTE_BLOCK = localizePasteBlock(README_BLOCK);

function entry(command, matcher = "Bash") {
  return {
    hooks: {
      PreToolUse: [
        { matcher, hooks: [{ type: "command", command, timeout: 20 }] },
      ],
    },
  };
}

/* Returns exit code and combined output. `raw` writes the file as given, `null`
   leaves it absent — the two ways the file can be wrong before it is parsed. */
function check(config, raw = undefined) {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-hooks-check-"));
  const file = join(dir, "hooks.json");
  try {
    if (raw !== undefined) writeFileSync(file, raw, "utf8");
    else if (config) writeFileSync(file, JSON.stringify(config, null, 2), "utf8");
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, KMLABS_HOOKS_FILE: file },
      encoding: "utf8",
    });
    return { status: r.status, out: String(r.stdout || "") + String(r.stderr || "") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("reports armed when the machine entry runs this checkout's adapter", () => {
  const r = check(entry("node " + ADAPTER));
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /armed for Freebuff/);
});

test("fails and prints the paste block when the file has no entry", () => {
  const r = check({ hooks: { PreToolUse: [] } });
  assert.equal(r.status, 1);
  assert.match(r.out, /NOT armed/);
  /* Printed form is localized to this checkout; shape still comes from the README. */
  assert.ok(r.out.includes(PASTE_BLOCK), "the failure prints the localized paste block");
});

test("fails when the hooks file does not exist", () => {
  const r = check(null);
  assert.equal(r.status, 1);
  assert.match(r.out, /no hooks file/);
});

test("fails when the entry runs another checkout's adapter", () => {
  /* Both flavours, because the checker used to resolve the path with the host's rules:
     a `D:/…` entry on a Linux runner resolved under the checkout and reported another
     machine's adapter as this one's (CI: expected 1, got 0). A `/opt/…` entry on
     Windows resolves to E:\opt\… and does the same, so the Windows case would have
     caught it here. */
  for (const foreign of [
    "node D:/elsewhere/kmlabs/.cursor/hooks/freebuff-guards.mjs",
    "node /opt/elsewhere/kmlabs/.cursor/hooks/freebuff-guards.mjs",
  ]) {
    const r = check(entry(foreign));
    assert.equal(r.status, 1, foreign + "\n" + r.out);
    assert.match(r.out, /another checkout/, foreign);
  }
});

test("fails when the command path is relative, because its cwd is not knowable", () => {
  /* Bash matcher, so the only failing thing is the path. */
  const r = check(entry("node .cursor/hooks/freebuff-guards.mjs"));
  assert.equal(r.status, 1);
  assert.match(r.out, /relative path/);
});

test("fails when the matcher is the Freebuff tool name instead of Bash", () => {
  const r = check(entry("node " + ADAPTER, "run_terminal_command"));
  assert.equal(r.status, 1);
  assert.match(r.out, /not "Bash"/);
});

test("fails when the file is not valid JSON", () => {
  const r = check(null, "{ not json");
  assert.equal(r.status, 1);
  assert.match(r.out, /not valid JSON/);
});

/* ---------------- the block being printed is the right one ---------------- */

test("the README arming block is a Bash absolute-path template", () => {
  assert.ok(README_BLOCK.startsWith("```json"), README_BLOCK);
  const body = README_BLOCK.replace(/^```json\r?\n/, "").replace(/\r?\n```$/, "");
  const parsed = JSON.parse(body);
  const group = parsed.hooks.PreToolUse[0];
  assert.equal(group.matcher, "Bash", "the block must register the Bash matcher");
  const token = group.hooks[0].command.match(/[A-Za-z]:\/[^\s"']+|\/[^\s"']+/);
  assert.ok(token, "the block's command names a path: " + group.hooks[0].command);
  assert.match(
    token[0].replace(/\\/g, "/").toLowerCase(),
    /\/\.cursor\/hooks\/freebuff-guards\.mjs$/,
    "the template must name the adapter by absolute path",
  );
});

test("the printed block is rewritten to this checkout's adapter", () => {
  /* A README copied from another clone must not paste that clone's path here. */
  const body = PASTE_BLOCK.replace(/^```json\r?\n/, "").replace(/\r?\n```$/, "");
  const parsed = JSON.parse(body);
  const token = parsed.hooks.PreToolUse[0].hooks[0].command.match(/[A-Za-z]:\/[^\s"']+|\/[^\s"']+/);
  assert.ok(token, "the printed command names a path");
  assert.equal(
    resolve(token[0]).replace(/\\/g, "/").toLowerCase(),
    ADAPTER.toLowerCase(),
    "the printed block must point at this checkout's adapter, not another checkout's",
  );
});

test("an earlier json fence is not mistaken for the paste block", () => {
  /* The script used to take the first ```json in the file. A README example above the
     arming section would then be printed as the thing to paste, and a test sharing that
     rule would have agreed with it. */
  const decoy = "```json\n{ \"command\": \"node D:/elsewhere/.cursor/hooks/freebuff-guards.mjs\" }\n```";
  const synthetic = "# Notes\n\n" + decoy + "\n\n### Arming a new machine\n\n" + README_BLOCK + "\n";
  assert.equal(readmeBlock(synthetic), README_BLOCK);
});

test("a fence naming the adapter is found even without the heading", () => {
  const synthetic = "# Notes\n\n" + README_BLOCK + "\n";
  assert.equal(readmeBlock(synthetic), README_BLOCK);
  assert.match(readmeBlock("# Notes\n\nno fences here\n"), /no longer holds a paste block/);
});
