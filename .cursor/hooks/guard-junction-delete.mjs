/* Guards shell commands against a recursive delete whose target is itself a junction
   or symlink.

   Why a hook rather than a note: `node_modules/@next/env` went missing once after a
   worktree-plus-`mklink /J` experiment, and the command that removed it was never
   isolated. `file-safety.mdc` records what was actually tested: deleting a directory
   that *contains* a junction leaves the target intact (Node `fs.rm`,
   `Remove-Item -Recurse`, `cmd rmdir /s`), while deleting the junction itself with a
   trailing separator is the shape nobody ruled out.

   What it blocks:
     - `Remove-Item -Recurse`, `rm -r`/`rm -rf`, `rd /s`, `rmdir /s`, `del /s` whose
       target argument is the link itself — trailing separator or not

   What it allows, deliberately:
     - a recursive delete of the directory that merely contains a link. The experiments
       say the target survives, and the first version of this guard had it backwards:
       it walked the tree and denied the safe case while allowing the link itself,
       measured against a real junction on 2026-12-05
     - removing the link itself without `-Recurse`, which is the fix its own deny
       message recommends — a guard that blocks its own advice is a trap
     - any path outside the tree, any path that does not exist, and anything with no
       recursive-delete verb

   No walk, no entry or time budget: one `lstat` decides, so this stays far inside the
   hook's 10 s timeout even when the target is `node_modules`.

   Protocol: JSON on stdin, JSON on stdout, exit 0. Deny with permission: "deny". */

import { lstatSync } from "node:fs";
import { resolve, relative, isAbsolute, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { logDecision } from "./log-decision.mjs";

function readInput() {
  return new Promise((resolveInput) => {
    let raw = "";
    const rl = createInterface({ input: process.stdin });
    rl.on("line", (l) => { raw += l; });
    rl.on("close", () => {
      try { resolveInput(JSON.parse(raw)); } catch { resolveInput({}); }
    });
    setTimeout(() => { try { rl.close(); } catch { /* already closed */ } }, 4000);
  });
}

/* The command under judgement, and the exit that writes the log line. */
let loggedCommand = "";
const GUARD = "guard-junction-delete.mjs";
const allow = () => {
  logDecision(GUARD, "allow", { command: loggedCommand });
  process.stdout.write(JSON.stringify({ permission: "allow" }));
  process.exit(0);
};
const deny = (why, instead) => {
  logDecision(GUARD, "deny", { command: loggedCommand, why });
  process.stdout.write(JSON.stringify({
    permission: "deny",
    user_message: why,
    agent_message: why + " " + instead,
  }));
  process.exit(0);
};

/* ---------------- finding the delete and its targets ---------------- */

/* One regex per family, so `rm -r` and `Remove-Item -Recurse` are recognised as
   the same act written two ways. `-Recurse` must be attached to the Remove-Item
   command itself; bare `Remove-Item` is a plain file delete. */
function isRecursiveDelete(segment) {
  const rm = /\brm\b/i.test(segment)
    && (/(?:^|\s)-[a-zA-Z]*[rR][a-zA-Z]*(?:\s|$)/.test(segment)
      || /(?:^|\s)--recursive\b/i.test(segment));
  /* cmd accepts the switches glued: `rd /s/q dir` is `rd /s /q dir`. Wanting whitespace
     after `/s` allowed that spelling through, so the separator after it may also be a
     slash. */
  const rd = /\b(?:rd|rmdir)\b/i.test(segment) && /(?:^|\s)\/[sS](?:[\/\s]|$)/.test(segment);
  const del = /\bdel\b/i.test(segment) && /(?:^|\s)\/[sS](?:[\/\s]|$)/.test(segment);
  const removeItem = /\bRemove-Item\b/i.test(segment) && /(?:^|\s)-Recurse\b/i.test(segment);
  return rm || rd || del || removeItem;
}

/* Path tokens, quoted or bare. Wider than `guard-file-rewrite.mjs`'s `PATH`, which
   requires an extension and would therefore miss `.pglite-probe` and `kmlabs-precheck`
   — the two directories this hazard actually concerns. The filesystem check below,
   not the regex, is the authority on what is a link. */
function candidatePaths(segment) {
  const found = [];
  const re = /"([^"]+)"|'([^']+)'|([^\s"']+)/g;
  let m;
  while ((m = re.exec(segment)) !== null) {
    const raw = m[1] ?? m[2] ?? m[3] ?? "";
    if (!raw) continue;
    /* Flags are not paths: `-Recurse`, `/s`, `--force`. */
    if (/^-/.test(raw) || /^\/[a-zA-Z]+$/.test(raw)) continue;
    /* The command word itself is not a path. */
    if (/^(Remove-Item|rm|rd|rmdir|del)$/i.test(raw)) continue;
    found.push(raw);
  }
  return found;
}

function insideTree(path, cwd) {
  const r = relative(cwd, path);
  if (!r) return true;
  return !r.startsWith(".." + sep) && r !== ".." && !isAbsolute(r);
}

/* ---------------- decision ---------------- */

export const WHY = "That recursive delete targets a junction or symlink itself, not a directory. "
  + "Deleting a directory that contains a link was tested safe on this platform; the "
  + "recursive form on the link is the shape that has not been ruled out, and "
  + "node_modules/@next/env went missing once after this pattern.";
export const INSTEAD = "Unlink it without -Recurse: `Remove-Item \"<link>\"` or `rm \"<link>\"`. "
  + "Deleting the directory around the link needs no workaround.";

/* Pure decision, exported so a host that already has a Node process (the Freebuff
   adapter) can run this rule without starting one. It reads the filesystem and
   returns "deny" or null; logging and the process exit stay in the entry below, so
   calling it in-process writes no second log line and cannot end the host. */
export function judge(command, cwd) {
  /* `;`, `&&`, `||` and `|` each start a fresh command; a delete hidden behind one
     of them is still a delete. Newlines too. */
  const segments = command.split(/\r?\n|;|&&|\|\||\|/);

  for (const segment of segments) {
    if (!segment.trim()) continue;
    if (!isRecursiveDelete(segment)) continue;

    for (const raw of candidatePaths(segment)) {
      const target = resolve(cwd, raw.replace(/\\/g, "/"));
      /* Only the tree the hook was given. `/tmp/...` and a drive elsewhere are
         somebody's deliberate choice. */
      if (!insideTree(target, cwd)) continue;
      /* The whole test: `lstat` reports a Windows junction as a symbolic link, and
         `resolve` has already dropped a trailing separator, so `link/` lands here as
         `link`. A path that does not exist is not evidence of a link. */
      let isLink = false;
      try { isLink = lstatSync(target).isSymbolicLink(); } catch { continue; }
      if (isLink) return "deny";
    }
  }
  return null;
}

/* The shape the adapter calls: the same decision with the text that goes with it. */
export function judgeCommand(command, cwd) {
  return judge(command, cwd) === "deny" ? { why: WHY, instead: INSTEAD } : null;
}

/* The CLI entry, run only when this file is the program. Without the check, importing
   `judge` from the adapter would start the hook inside it: read the adapter's already-
   consumed stdin, answer on its stdout and call `process.exit`. Measured the hard way —
   a variant adapter that imported this file exited in 58 ms having spawned nothing. */
async function run() {
  try {
    const inp = await readInput();
    /* Different Cursor versions name this field differently; accept each. */
    const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
    loggedCommand = command;
    if (!command) allow();

    const cwd = typeof inp.cwd === "string" && inp.cwd ? inp.cwd : process.cwd();
    const hit = judgeCommand(command, cwd);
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
