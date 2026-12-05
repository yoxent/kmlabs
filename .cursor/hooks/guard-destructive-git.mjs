/* Guards shell commands against git commands that discard uncommitted work.

   Why a hook rather than a note: `.cursor/rules/file-safety.mdc` already said, in
   so many words, "Never run `git checkout -- .`, `git reset --hard`, or `git clean`
   on a tree with uncommitted changes you did not create." It was not loaded, so
   the agent ran `git checkout HEAD -- .` and discarded the user's uncommitted
   `AGENTS.md` and `public/view-production.mjs`. A rule can be forgotten mid-flow;
   a process cannot. Same conclusion as `guard-file-rewrite.mjs`, applied to the
   commands that actually did damage.

   What it blocks, when the working tree is dirty:
     - `git checkout` / `git restore` whose pathspec is a directory, `.`, or a glob
     - `git reset --hard`
     - `git clean` (except `-n` / `--dry-run`, which changes nothing)
     - `git stash drop` / `git stash clear`

   What it allows, deliberately:
     - restoring or resetting one named file (`git checkout -- a.txt`)
     - branch work (`git checkout main`, `git checkout -b x`)
     - `git restore --staged`, `git reset`, `git reset --soft`, `git stash push -u`
     - every destructive form on a *clean* tree, where nothing is at risk
     - anything it cannot parse, and anything whose tree state it cannot read.
       A guard that breaks the normal workflow gets switched off, and then it
       guards nothing — the same trade `guard-live-db.mjs` makes.

   The deny message names the safe alternative, because otherwise the agent simply
   retries blind.

   Protocol: JSON on stdin, JSON on stdout, exit 0. Deny with permission: "deny". */

import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { resolve } from "node:path";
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

/* Split a command line into the commands it will actually run. Quotes are
   respected, so `echo 'git checkout -- .'` is one command named `echo` with a
   string argument — not a checkout. */
function segments(command) {
  const out = [];
  let buf = "";
  let quote = "";
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    if (quote) {
      buf += ch;
      /* A doubled quote inside a single-quoted PowerShell string is a literal. */
      if (ch === quote && command[i - 1] !== "\\") quote = "";
      continue;
    }
    if (ch === "'" || ch === "\"") { quote = ch; buf += ch; continue; }
    if (ch === "\n" || ch === ";") { out.push(buf); buf = ""; continue; }
    if ((ch === "&" && command[i + 1] === "&") || (ch === "|" && command[i + 1] === "|")) {
      out.push(buf); buf = ""; i += 1; continue;
    }
    if (ch === "|") { out.push(buf); buf = ""; continue; }
    buf += ch;
  }
  out.push(buf);
  return out.map((s) => s.trim()).filter(Boolean);
}

/* Quote-aware token split. The quotes are dropped: what matters is whether the
   token is `.`, a directory, or a glob, and none of those need their quoting. */
function tokens(segment) {
  const out = [];
  let buf = "";
  let quote = "";
  let started = false;
  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i];
    if (quote) {
      if (ch === quote) quote = "";
      else buf += ch;
      continue;
    }
    if (ch === "'" || ch === "\"") { quote = ch; started = true; continue; }
    if (/\s/.test(ch)) {
      if (started || buf) { out.push(buf); buf = ""; started = false; }
      continue;
    }
    buf += ch;
    started = true;
  }
  if (started || buf) out.push(buf);
  return out;
}

/* Git's global options come before the subcommand, so `git -C . reset --hard` is
   `reset` with a detour. Skipping only argv[1] would see `-C` and allow it. */
const GLOBAL_WITH_VALUE = new Set([
  "-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path",
  "--super-prefix", "--config-env",
]);

function parseGit(argv) {
  let i = 1;
  let at = "";
  while (i < argv.length) {
    const a = argv[i];
    if (!a.startsWith("-")) break;
    if (GLOBAL_WITH_VALUE.has(a)) {
      if (a === "-C" && argv[i + 1]) at = argv[i + 1];
      i += 2;
      continue;
    }
    i += 1;
  }
  return { sub: (argv[i] || "").toLowerCase(), args: argv.slice(i + 1), at };
}

function isDirectory(path, cwd) {
  try { return statSync(resolve(cwd, path)).isDirectory(); } catch { return false; }
}

/* A pathspec that can cover more than one file, and therefore can sweep up work
   nobody meant to lose. A single named file is not one. */
function sweepsFiles(paths, cwd) {
  return paths.some((p) => {
    if (!p) return false;
    if (p === "." || p === "./") return true;
    if (/[*?[\]]/.test(p)) return true;
    return isDirectory(p, cwd);
  });
}

/* Everything after `--` is a pathspec. Without one, git parses `checkout <arg>`
   as a branch first, so only the arguments that name an existing directory are
   treated as pathspecs — `main` and `-b feature` are not directories. */
function pathspecsOf(args) {
  const dd = args.indexOf("--");
  if (dd >= 0) return args.slice(dd + 1);
  return args.filter((a) => !a.startsWith("-"));
}

/* `null` means "could not tell", and the caller allows. Time-bounded because this
   sits in front of every shell command Cursor runs. */
function treeIsDirty(cwd) {
  try {
    /* Clear ambient GIT_* so a linked worktree's GIT_DIR does not make
       `git status` report the parent checkout while cwd is a temp fixture. */
    const env = { ...process.env };
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    delete env.GIT_COMMON_DIR;
    delete env.GIT_INDEX_FILE;
    const r = spawnSync("git", ["status", "--porcelain"], {
      cwd,
      encoding: "utf8",
      timeout: 5000,
      env,
    });
    if (r.status !== 0 || typeof r.stdout !== "string") return null;
    return r.stdout.trim().length > 0;
  } catch { return null; }
}

const WHY = "That git command discards uncommitted changes across whole paths, and git has no "
  + "copy of work that was never committed — it cannot bring them back. "
  + "It discarded this tree's uncommitted files once already.";
const INSTEAD = "Commit first, or `git stash push -u` and pop it afterwards. To undo one file: "
  + "`git checkout -- <path>`. To preview a clean: `git clean -n`.";

/* ---------------- decision ---------------- */

function judge(argv, baseCwd) {
  const { sub, args, at } = parseGit(argv);
  if (!sub) return null;

  /* A nested `-C` path is where the tree actually is. */
  const cwd = at ? resolve(baseCwd, at) : baseCwd;

  if (sub === "checkout") {
    const paths = pathspecsOf(args).filter((p) => p !== sub);
    if (!sweepsFiles(paths, cwd)) return null;
  } else if (sub === "restore") {
    /* `--staged` without `--worktree` only moves the index, which is recoverable. */
    const staged = args.includes("--staged") || args.includes("-S");
    const worktree = args.includes("--worktree") || args.includes("-W");
    if (staged && !worktree) return null;
    if (!sweepsFiles(pathspecsOf(args), cwd)) return null;
  } else if (sub === "reset") {
    if (!args.includes("--hard")) return null;
  } else if (sub === "clean") {
    /* `-n` lists what would go; it is the preview the deny message recommends, so
       it has to keep working or the guard contradicts its own advice. */
    const dryRun = args.some((a) => a === "--dry-run" || /^-[a-zA-Z]*n[a-zA-Z]*$/.test(a));
    if (dryRun) return null;
  } else if (sub === "stash") {
    const verb = args.find((a) => !a.startsWith("-"));
    if (verb !== "drop" && verb !== "clear") return null;
  } else {
    return null;
  }

  const dirty = treeIsDirty(cwd);
  return dirty === true ? "deny" : null;
}

try {
  const inp = await readInput();
  /* Different Cursor versions name this field differently; accept each. */
  const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
  if (!command) allow();

  const baseCwd = typeof inp.cwd === "string" && inp.cwd ? inp.cwd : process.cwd();

  for (const segment of segments(command)) {
    const argv = tokens(segment);
    /* `& git ...` is how PowerShell runs a command by path/name; the operator is
       not the command. Without this, one leading `&` would be a silent bypass. */
    while (argv.length && (argv[0] === "&" || argv[0] === ".")) argv.shift();
    /* `git.exe` on some shells; the basename is what matters. */
    const name = (argv[0] || "").toLowerCase().replace(/\.exe$/, "");
    if (name !== "git") continue;
    if (judge(argv, baseCwd) === "deny") deny(WHY, INSTEAD);
  }

  allow();
} catch {
  /* A hook that throws can wedge the shell tool. Confusion must not block work. */
  allow();
}

