/* Guards shell commands against a recursive delete whose target contains a
   junction or symlink.

   Why a hook rather than a note: `node_modules/@next/env` went missing once after a
   worktree-plus-`mklink /J` experiment, and the command that removed it was never
   isolated. The plausible mechanism is a delete that resolved to the link itself,
   with delete-through semantics. That is not proven — but the failure is
   unrecoverable, and the cost of being wrong here is one retry.

   What it blocks:
     - `Remove-Item -Recurse`, `rm -r`/`rm -rf`, `rd /s`, `rmdir /s`, `del /s`
       where an argument is a directory inside the current tree and a shallow walk
       finds a junction or symlink in it

   What it allows, deliberately:
     - removing the link itself (no `-Recurse`), which is the fix its own deny
       message recommends — a guard that blocks its own advice is a trap
     - a recursive delete over a directory with no links in it. That is ordinary
       cleanup and must keep working
     - any path outside the tree, any path that does not exist, and anything with
       no recursive-delete verb
     - anything it cannot parse within its time and size budget. A guard that
       wedges the shell tool gets switched off, and then it guards nothing.

   Bounded on purpose: depth <= 2, <= 2000 entries, <= 1.5 s. The hook itself has a
   10 s timeout in `.cursor/hooks.json` and must not spend it walking `node_modules`.

   Protocol: JSON on stdin, JSON on stdout, exit 0. Deny with permission: "deny". */

import { readdirSync, statSync } from "node:fs";
import { resolve, relative, isAbsolute, sep } from "node:path";
import { createInterface } from "node:readline";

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

const allow = () => { process.stdout.write(JSON.stringify({ permission: "allow" })); process.exit(0); };
const deny = (why, instead) => {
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
  const rd = /\b(?:rd|rmdir)\b/i.test(segment) && /(?:^|\s)\/[sS](?:\s|$)/.test(segment);
  const del = /\bdel\b/i.test(segment) && /(?:^|\s)\/[sS](?:\s|$)/.test(segment);
  const removeItem = /\bRemove-Item\b/i.test(segment) && /(?:^|\s)-Recurse\b/i.test(segment);
  return rm || rd || del || removeItem;
}

/* Path tokens, quoted or bare. Wider than `guard-file-rewrite.mjs`'s `PATH`, which
   requires an extension and would therefore miss `.pglite-probe` and `kmlabs-precheck`
   — the two directories this hazard actually concerns. A bare token is accepted
   when the filesystem says it is a directory; that check, not the regex, is the
   authority on what is a path. */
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

const MAX_ENTRIES = 2000;
const MAX_MS = 1500;
const MAX_DEPTH = 2;

/* `dirent.isSymbolicLink()` is true for a Windows junction, which is why this
   does not try to inspect the reparse tag itself. */
function containsLink(dir, deadline, budget) {
  const stack = [{ path: dir, depth: 0 }];
  while (stack.length) {
    if (Date.now() > deadline || budget.entries > MAX_ENTRIES) {
      /* Out of budget is not evidence of safety, but blocking on a hunch is worse
         than allowing: allow and let the deny cases stay narrow. */
      return { found: false, exhausted: true };
    }
    const { path, depth } = stack.pop();
    let entries;
    try { entries = readdirSync(path, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      budget.entries += 1;
      if (budget.entries > MAX_ENTRIES) return { found: false, exhausted: true };
      if (entry.isSymbolicLink()) return { found: true, exhausted: false };
      if (entry.isDirectory() && depth + 1 < MAX_DEPTH) {
        stack.push({ path: resolve(path, entry.name), depth: depth + 1 });
      }
    }
  }
  return { found: false, exhausted: false };
}

function insideTree(path, cwd) {
  const r = relative(cwd, path);
  if (!r) return true;
  return !r.startsWith(".." + sep) && r !== ".." && !isAbsolute(r);
}

/* ---------------- decision ---------------- */

const WHY = "That recursively deletes a directory containing a junction or symlink. Deleting a "
  + "link's parent is not proven safe on this platform and the failure is "
  + "unrecoverable - node_modules/@next/env went missing once after this pattern.";
const INSTEAD = "Unlink it first: `Remove-Item \"<link>\"` (no -Recurse), then delete the directory.";

function judge(command, cwd) {
  /* `;`, `&&`, `||` and `|` each start a fresh command; a delete hidden behind one
     of them is still a delete. Newlines too. */
  const segments = command.split(/\r?\n|;|&&|\|\||\|/);

  for (const segment of segments) {
    if (!segment.trim()) continue;
    if (!isRecursiveDelete(segment)) continue;

    for (const raw of candidatePaths(segment)) {
      const target = resolve(cwd, raw.replace(/\\/g, "/"));
      /* Only the tree the hook was given. `/tmp/...` and a drive elsewhere are
         somebody's deliberate choice, and walking them costs time for no signal. */
      if (!insideTree(target, cwd)) continue;
      let isDir = false;
      try { isDir = statSync(target).isDirectory(); } catch { continue; }
      if (!isDir) continue;
      const budget = { entries: 0 };
      const walk = containsLink(target, Date.now() + MAX_MS, budget);
      if (walk.found) return "deny";
    }
  }
  return null;
}

try {
  const inp = await readInput();
  /* Different Cursor versions name this field differently; accept each. */
  const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
  if (!command) allow();

  const cwd = typeof inp.cwd === "string" && inp.cwd ? inp.cwd : process.cwd();
  if (judge(command, cwd) === "deny") deny(WHY, INSTEAD);
  allow();
} catch {
  /* A hook that throws can wedge the shell tool. Confusion must not block work. */
  allow();
}
