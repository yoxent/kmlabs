/* Cursor's `beforeShellExecution` entry: one process for all four guards.

   Why one entry: `.cursor/hooks.json` used to list the four guards separately, so Cursor
   started four Node processes for every shell command. Measured on this machine, one
   after another, that was 307 ms; one process running the four judges is about 100 ms,
   and about 30 ms of that is the worker that makes a hang interruptible.

   The rules are not restated here. `guard-host.mjs` holds the list and the bounded call;
   this file only speaks Cursor's protocol — `{"command","cwd"}` on stdin, one
   `{"permission":"deny"}` or `{"permission":"allow"}` on stdout, exit 0 either way.

   Cursor shows `user_message` to the person and `agent_message` to the model, so the
   combined reasons go in both: one line per rule that fired, the way the four separate
   hooks each produced one.

   Anything it cannot parse is allowed, the same trade every guard makes. */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUARDS, askAll } from "./guard-host.mjs";

const RUNNER = new URL("./guard-runner.mjs", import.meta.url);

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

function answer(permission, text) {
  const out = { permission };
  if (text) {
    out.user_message = text;
    out.agent_message = text;
  }
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

const input = readInput();
/* Different Cursor versions name this field differently; accept each. */
const command = String(input.command ?? input.shell_command ?? input.commandLine ?? "").trim();
if (!command) answer("allow");

const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd();
const reasons = (await askAll(RUNNER, GUARDS, command, resolve(cwd))).filter(Boolean);
if (!reasons.length) answer("allow");

answer("deny", reasons.map((r) => "- " + r).join("\n"));
