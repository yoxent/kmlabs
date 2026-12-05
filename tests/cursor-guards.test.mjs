import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/* Cursor's `beforeShellExecution` is one entry now, running all four judges in one
   process. This drives that entry through Cursor's own protocol — `{"command","cwd"}`
   in, `{"permission":...}` out, exit 0 either way — because the failure mode of a hook
   is silence: one that reads the wrong field allows everything and looks healthy. */

const HOOK = join(process.cwd(), ".cursor", "hooks", "cursor-guards.mjs");

function ask(command, cwd = process.cwd()) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command, cwd }),
    encoding: "utf8",
  });
  assert.equal(out.status, 0, "a permission hook must exit 0 and answer in JSON");
  return JSON.parse(out.stdout || "{}");
}

test("a self-truncating rewrite is denied with the rule's own text", () => {
  const out = ask("cat a.txt > a.txt");
  assert.equal(out.permission, "deny");
  assert.match(out.agent_message, /same path|temporary file/i);
  assert.equal(out.user_message, out.agent_message, "both readers see the same explanation");
});

test("the deny names every rule that fired, one line each", () => {
  /* Two rules in one command: a self-redirect and a live-shop write. The old four
     entries produced one decision each and Cursor showed the first; the runner lists
     them, which is why the separator is pinned here. */
  const out = ask(`cat a.txt > a.txt && curl -X POST http://localhost:3000/api/state/write -d '{}'`);
  assert.equal(out.permission, "deny");
  const lines = out.agent_message.split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => line.startsWith("- ")));
});

test("ordinary commands are allowed and say nothing", () => {
  const out = ask("npm test");
  assert.equal(out.permission, "allow");
  assert.equal(out.agent_message, undefined, "an allow must not carry a message");
  assert.equal(out.user_message, undefined);
});

test("an empty payload is allowed", () => {
  const out = spawnSync(process.execPath, [HOOK], { input: "not json", encoding: "utf8" });
  assert.equal(out.status, 0);
  assert.equal(JSON.parse(out.stdout || "{}").permission, "allow");
});

test("the runner reads the shared list rather than its own four names", () => {
  /* The wiring this test can see: the entry point is one file, and that file gets its
     guards from the same module the Freebuff adapter uses. Restating four names here
     would let the two hosts drift apart, which is the bug this transcription prevents. */
  const source = readFileSync(HOOK, "utf8");
  assert.match(source, /from "\.\/guard-host\.mjs"/);
  assert.ok(!/guard-live-db\.mjs/.test(source), "the list belongs in guard-host.mjs");
});
