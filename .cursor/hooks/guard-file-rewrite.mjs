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

const allow = () => { process.stdout.write(JSON.stringify({ permission: "allow" })); process.exit(0); };
const deny = (why) => {
  process.stdout.write(JSON.stringify({
    permission: "deny",
    user_message: why,
    agent_message: why + " Write to a different path (e.g. `<file>.tmp`) and `Move-Item -Force` it into place, "
      + "or edit the file with the edit tool instead of a pipeline.",
  }));
  process.exit(0);
};

/* Write verbs that open the destination for writing, truncating it. `Add-Content`
   is absent on purpose: it appends, so it does not destroy what it read. */
const WRITE_VERB = /\b(Set-Content|Out-File|sc\s|>\s|Out-File\b)/i;

/* Read verbs whose argument is a path. `Get-Content` is the one that matters; the
   others appear when someone pipes through a filter first. */
const READ_VERB = /\b(Get-Content|gc\s|type\s|cat\s|Get-Item|certutil)/i;

/* A path token: quoted or bare, ending in an extension or a path separator. Kept
   loose so it matches what people actually type, and anchored on neither drive
   letter nor quoting style. */
const PATH = /(?:"([^"]+)"|'([^']+)'|((?:[A-Za-z]:)?[\w./\\-]+\.[A-Za-z0-9]+))/g;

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

const inp = await readInput();
const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
if (!command) allow();

/* A redirect truncates the same way a pipe to Set-Content does, and it has no pipe
   to split on: `Get-Content a.txt > a.txt` empties the file. Find the redirect
   first because it is the case a pipe-shaped detector misses. */
/* The target stops at the first character the shell treats as a separator: `> a.txt;
   echo done` redirects to `a.txt`, not to `a.txt;`. The greedy `\S+` this replaced
   swallowed the `;`, so the target never matched the path that had been read and a
   real self-truncation was allowed. Found by driving the installed hook, not by
   reading this file. */
const redirect = /(?:^|\s)(?:>{1,2})\s*([^\s;&|)]+)/.exec(command);
if (redirect) {
  const target = redirect[1].replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase().trim();
  const before = command.slice(0, redirect.index);
  const readPathsBefore = pathsIn(before);
  /* `>>` appends, which does not destroy what was read — only a single `>` does. */
  const appends = /^>>/.test(redirect[0].trim());
  if (!appends && target && readPathsBefore.has(target)) {
    deny(
      "That command redirects " + target + " onto itself. The shell empties the file before the read finishes, "
      + "so this destroys it — writing to a temporary file and moving it into place is the safe form.",
    );
  }
}

/* Split into the read half and the write half at the first pipe. The pattern being
   caught is `read | write`, so the write target is what follows the last pipe. */
const pipeAt = command.lastIndexOf("|");
if (pipeAt < 0) allow();

const readHalf = command.slice(0, pipeAt);
const writeHalf = command.slice(pipeAt + 1);

/* No write verb after the pipe means nothing is truncated. */
if (!WRITE_VERB.test(writeHalf)) allow();
if (!READ_VERB.test(readHalf)) allow();

const readPaths = pathsIn(readHalf);
const writePaths = pathsIn(writeHalf);

/* The write target must be one of the paths that was read. Anything else is the
   correct pattern and must keep working. */
const collisions = [...writePaths].filter((p) => readPaths.has(p));
if (!collisions.length) allow();

/* A `.tmp` staging file that is read again is not a collision, because the path
   written is not the path read. This is a belt-and-braces check for the case where
   both halves mention the original file for another reason. */
const staging = collisions.every((p) => /\.(tmp|temp|bak|new)$/.test(p));
if (staging) allow();

deny(
  "That command reads and rewrites " + collisions.join(", ") + " through the same path. "
  + "Set-Content truncates the file before Get-Content finishes reading it, so this destroys the file — "
  + "it emptied package.json once already, and the git restore that followed discarded a session's edits.",
);
