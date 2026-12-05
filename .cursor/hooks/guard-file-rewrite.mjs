/* Blocks a shell command that reads a file and writes it back through the same
   path, because that truncates the file before it is read.

   Why a hook rather than a note: this actually happened. `(Get-Content package.json
   -Raw) -replace ... | Set-Content package.json` left the file at 0 bytes, and the
   obvious recovery — `git checkout -- package.json` — reverted to the last commit
   and discarded a session's edits. A written rule can be forgotten mid-flow; a
   process cannot.

   The detection is deliberately narrow. A guard that blocks ordinary work gets
   switched off, and then it guards nothing — the same reasoning as
   `guard-live-db.mjs`. It only refuses when:
     - a write verb targets a path, AND
     - that same path is read earlier in the command, AND
     - the write is not going somewhere else first (a `.tmp` staging file)

   What it allows:
     - reading and writing *different* files, which is the correct pattern
     - writing a `.tmp` and moving it into place
     - any command with no write verb

   Protocol: JSON on stdin, JSON on stdout, exit 0. Deny with permission: "deny". */

import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { logDecision } from "./log-decision.mjs";

function readInput() {
  return new Promise((resolve) => {
    let raw = "";
    const rl = createInterface({ input: process.stdin });
    rl.on("line", (l) => { raw += l; });
    rl.on("close", () => {
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
    setTimeout(() => { try { rl.close(); } catch { /* already closed */ } }, 4000);
  });
}

/* The command under judgement, and the exit that writes the log line. */
let loggedCommand = "";
const GUARD = "guard-file-rewrite.mjs";
const allow = () => {
  logDecision(GUARD, "allow", { command: loggedCommand });
  process.stdout.write(JSON.stringify({ permission: "allow" }));
  process.exit(0);
};
const FIX = "Write to a different path (e.g. `<file>.tmp`) and `Move-Item -Force` it into place, "
  + "or edit the file with the edit tool instead of a pipeline.";
const deny = (why, instead) => {
  logDecision(GUARD, "deny", { command: loggedCommand, why });
  process.stdout.write(JSON.stringify({
    permission: "deny",
    user_message: why,
    agent_message: why + " " + instead,
  }));
  process.exit(0);
};

/* Write verbs that open the destination for writing, truncating it. `Add-Content`
   is absent on purpose: it appends, so it does not destroy what it read. */
const WRITE_VERB = /\b(Set-Content|Out-File|sc\s|>\s|Out-File\b)/i;

/* Read verbs whose argument is a path. `Get-Content` is the one that matters; the
   others appear when someone pipes through a filter first. */
const READ_VERB = /\b(Get-Content|gc\s|type\s|cat\s|Get-Item|certutil)/i;

/* A path token: quoted, or any bare word. Requiring a dot-plus-extension made
   `Makefile`, `LICENSE` and `.gitignore` invisible, so the truncation this guard
   exists for was reachable through an extensionless name. A bare word costs nothing
   here: a collision needs the same token read and written in one command, and the
   verbs that can do that are narrow. */
const PATH = /(?:"([^"]+)"|'([^']+)'|((?:[A-Za-z]:)?[\w./\\-]+))/g;

function pathsIn(text) {
  const found = new Set();
  let m;
  PATH.lastIndex = 0;
  while ((m = PATH.exec(text)) !== null) {
    const raw = m[1] || m[2] || m[3] || "";
    if (!raw) continue;
    /* Normalise separators and case so `.\a.json`, `a.json` and `A.JSON` compare
       equal — otherwise the guard is trivially bypassed by quoting differently. */
    const normal = raw.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase().trim();
    if (normal) found.add(normal);
  }
  return found;
}

/* Pure decision, exported so the adapter can run this rule inside its own process.
   Returns `{ why, instead }` or null; logging and the exit stay in the entry. */
export function judgeCommand(command) {
  if (!command) return null;

  /* A redirect truncates like a pipe to Set-Content: `Get-Content a.txt > a.txt` empties
     the file, so a pipe-shaped detector misses it. Its target stops at the first shell
     separator — `> a.txt; echo done` redirects to `a.txt` — and a greedy `\S+` got that
     wrong, letting a real truncation through. Each redirect is judged on its own, since a
     later one can drain a file that an earlier command only read. All three were found
     by driving the installed hook, not by rereading this file. */
  const REDIRECT = /(?:^|\s)(>>?)\s*([^\s;&|)]+)/g;
  for (const redirect of command.matchAll(REDIRECT)) {
    const op = redirect[1];
    const target = redirect[2].replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase().trim();
    if (!target) continue;
    /* Each redirect is judged against what was read before it — but a target written
       earlier is not a read. Without the strip, `echo a > log; echo b > log` looked
       like a self-truncation because the first target appeared in the second's prefix. */
    const before = command.slice(0, redirect.index).replace(REDIRECT, " ");
    const readPathsBefore = pathsIn(before);
    /* `>>` appends, which does not destroy what was read — only a single `>` does. */
    if (op === ">" && readPathsBefore.has(target)) {
      return {
        why: "That command redirects " + target + " onto itself. The shell empties the file before the read finishes, "
          + "so this destroys it — writing to a temporary file and moving it into place is the safe form.",
        instead: FIX,
      };
    }
  }

  /* Split into the read half and the write half at the first pipe. The pattern being
     caught is `read | write`, so the write target is what follows the last pipe. */
  const pipeAt = command.lastIndexOf("|");
  if (pipeAt < 0) return null;

  const readHalf = command.slice(0, pipeAt);
  const writeHalf = command.slice(pipeAt + 1);

  /* No write verb after the pipe means nothing is truncated. */
  if (!WRITE_VERB.test(writeHalf)) return null;
  if (!READ_VERB.test(readHalf)) return null;

  const readPaths = pathsIn(readHalf);
  const writePaths = pathsIn(writeHalf);

  /* The write target must be one of the paths that was read. Anything else is the
     correct pattern and must keep working. */
  const collisions = [...writePaths].filter((p) => readPaths.has(p));
  if (!collisions.length) return null;

  /* A `.tmp` staging file that is read again is not a collision, because the path
     written is not the path read. This is a belt-and-braces check for the case where
     both halves mention the original file for another reason. */
  const staging = collisions.every((p) => /\.(tmp|temp|bak|new)$/.test(p));
  if (staging) return null;

  return {
    why: "That command reads and rewrites " + collisions.join(", ") + " through the same path. "
      + "Set-Content truncates the file before Get-Content finishes reading it, so this destroys the file — "
      + "it emptied package.json once already, and the git restore that followed discarded a session's edits.",
    instead: FIX,
  };
}

/* The CLI entry, run only when this file is the program. Importing `judgeCommand` must
   not read a stdin that is not this hook's, answer on its stdout, or exit its host. */
async function run() {
  try {
    const inp = await readInput();
    const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
    loggedCommand = command;
    const hit = judgeCommand(command);
    if (hit) deny(hit.why, hit.instead);
    allow();
  } catch (e) {
    /* A hook that throws can wedge the shell tool. Confusion must not block work. */
    logDecision(GUARD, "error", { command: loggedCommand, error: String(e) });
    allow();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await run();
}
