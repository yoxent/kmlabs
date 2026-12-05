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

   The four rules run in one worker thread (`.cursor/hooks/guard-runner.mjs`), through
   the `judgeCommand(command, cwd)` each guard exports and its `is-main` check keeps for
   the CLI. Measured here: four spawned processes cost 88 ms of the command's 153 ms,
   and starting them at once does not overlap that away — moving one in-process saved
   6 ms; all four in-process take the hook to 74 ms.

   They run in a worker, not this thread, because a judge that hangs cannot be timed out
   from the thread it blocks: `setTimeout` never fires, and the whole hook wedges, where
   a spawned guard used to be killed at 5 s and the others still answered. The runner
   reports each judge's start, and the host resets a deadline on every one; a judge that
   overruns it is terminated and fails open like a crashed child. A rule that throws (or
   is missing) still fails alone.

   What it deliberately allows:
     - any tool that is not a shell command
     - any command whose working directory is outside this repo — these guards encode
       this project's hazards (the live shop on :3000, its `.env.local`), and firing
       them in an unrelated project would only get the hook switched off
     - anything a guard cannot parse. The guards already fail open; so does this.

   Protocol: Claude Code JSON on stdin, exit 0 to allow, exit 2 + stderr to block.
   Nothing is printed on allow. */

import { readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { GUARDS, askAll } from "./guard-host.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../..");

/* Shell-shaped tools: the terminal tool under each harness's name, and Freebuff's
   `process_start`, which runs a command in an interactive PTY and is judged the same
   way. `process_write` is deliberately absent: it types into a process that is
   already running, so there is no command string left to judge. */
const SHELL_TOOL = /(shell|bash|terminal|command|process_start)/i;

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

function insideRepo(cwd) {
  const r = relative(REPO, cwd);
  if (!r) return true;
  return r !== ".." && !r.startsWith(".." + sep) && !isAbsolute(r);
}

async function main() {
  /* One payload shape, the one Desktop actually sends (captured from the installed
     hook): `tool_name` plus `tool_input.command` at the top level, and `cwd` beside
     `tool_input`, not inside it. The guards accept three spellings each because Cursor
     versions vary; this file runs on one host, so only the measured spelling is read
     and the test drives the same one. */
  const input = readInput();

  if (!SHELL_TOOL.test(String(input.tool_name ?? ""))) return 0;

  const args = input.tool_input ?? {};
  const command = String(args.command ?? "").trim();
  if (!command) return 0;

  const cwd = resolve(String(input.cwd ?? args.cwd ?? "") || process.cwd());
  if (!insideRepo(cwd)) return 0;

  /* No dedupe: each guard writes its own text, and one line per guard in the deny
     message is what tells the reader which rule fired. */
  const answers = await askAll(new URL("./guard-runner.mjs", import.meta.url), GUARDS, command, cwd);
  const reasons = answers.filter(Boolean);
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

/* Run only when this file is the program: the test imports `askAll` above, and starting
   the hook on import would read stdin that is not its own and exit on the test. */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(await main());
  } catch {
    /* Confusion must not block work. Same trade as every guard here. */
    process.exit(0);
  }
}
