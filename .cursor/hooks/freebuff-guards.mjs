/* Adapter: Freebuff Desktop's PreToolUse hook -> the four guards beside this file.

   Why this exists: `.cursor/hooks.json` is Cursor's registry. An agent running under
   Freebuff Desktop (or anything else that is not Cursor) never consults it, so the
   four guards were silently unarmed there. Measured, not assumed: in a temp directory
   `cat a.txt > a.txt` emptied the file and exited 0, although
   `guard-file-rewrite.mjs` denies exactly that shape.

   Freebuff Desktop runs hooks in Claude Code's format from `~/.agents/hooks.json`,
   and reads the decision the same way: exit 2 blocks the tool call and the stderr
   text becomes the result the model sees; exit 0 allows. The four guards speak
   Cursor's protocol instead (`{"command"}` in, `{"permission":"deny"}` out), so this
   file translates rather than re-implements. One home per rule: a detector added to
   a guard is picked up here with no second edit.

   What it deliberately allows:
     - any tool that is not a shell command
     - any command whose working directory is outside this repo — these guards encode
       this project's hazards (the live shop on :3000, its `.env.local`), and firing
       them in an unrelated project would only get the hook switched off
     - anything a guard cannot parse. The guards already fail open; so does this.

   Protocol: Claude Code JSON on stdin, exit 0 to allow, exit 2 + stderr to block.
   Nothing is printed on allow. */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../..");

/* Every guard in this directory, in one list. A new guard is added here once. */
const GUARDS = [
  "guard-live-db.mjs",
  "guard-file-rewrite.mjs",
  "guard-destructive-git.mjs",
  "guard-junction-delete.mjs",
];

/* Shell-ish tool names across harnesses. Anything else is not a command to judge. */
const SHELL_TOOL = /(shell|bash|terminal|command)/i;

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

/* A guard cannot tell "allow" from "failed", so both end up here as null and the
   command proceeds. A guard that cannot answer must not block work. */
function ask(guard, command, cwd) {
  try {
    const r = spawnSync(process.execPath, [resolve(HERE, guard)], {
      input: JSON.stringify({ command, cwd, tool_name: "Shell" }),
      encoding: "utf8",
      cwd,
      timeout: 5000,
    });
    if (r.status !== 0 || typeof r.stdout !== "string") return null;
    const out = JSON.parse(r.stdout || "{}");
    if (out.permission !== "deny") return null;
    return String(out.agent_message || out.user_message || "denied").trim();
  } catch {
    return null;
  }
}

function insideRepo(cwd) {
  const r = relative(REPO, cwd);
  if (!r) return true;
  return r !== ".." && !r.startsWith(".." + sep) && !isAbsolute(r);
}

function main() {
  const input = readInput();

  const tool = String(input.tool_name ?? input.tool ?? "");
  if (tool && !SHELL_TOOL.test(tool)) return 0;

  const args = input.tool_input ?? input;
  const command = String(
    args.command ?? args.shell_command ?? args.commandLine ?? input.command ?? "",
  ).trim();
  if (!command) return 0;

  const rawCwd = String(args.cwd ?? args.working_directory ?? input.cwd ?? "") || process.cwd();
  const cwd = resolve(rawCwd);
  if (!insideRepo(cwd)) return 0;

  const reasons = [];
  for (const guard of GUARDS) {
    const reason = ask(guard, command, cwd);
    if (reason && !reasons.includes(reason)) reasons.push(reason);
  }
  if (!reasons.length) return 0;

  /* Exit 2 is the only code that blocks; stderr is what the model is told. The
     alternatives are in each guard's own message, so the retry is not blind. */
  process.stderr.write(
    "Blocked by the KMLabs safety guards (.cursor/hooks):\n"
      + reasons.map((r) => "- " + r).join("\n")
      + "\n",
  );
  return 2;
}

try {
  process.exit(main());
} catch {
  /* Confusion must not block work. Same trade as every guard here. */
  process.exit(0);
}
