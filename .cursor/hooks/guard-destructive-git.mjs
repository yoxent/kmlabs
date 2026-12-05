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
     - `git config` writes and `git init` whose working directory is inside this
       checkout, whatever the tree state (`git init --bare` re-initialised this
       repository on 2026-12-05 and left it unusable; a worktree shares its config)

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
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { logDecision } from "./log-decision.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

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
const GUARD = "guard-destructive-git.mjs";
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

/* A git magic pathspec selects from the repository root, so `:/` is every file and
   `:(top)` is the same. This test knew `.`, directories and globs, and read `:/` as a
   single unnamed file — `git checkout HEAD -- :/` restored the whole tree through it
   when the guard was driven against a dirty repo. Magic pathspecs that leave nothing
   but the root, or carry a glob, sweep; one that names a file (`:/a.txt`) does not. */
function magicRest(path) {
  return path.replace(/^:(?:\([^)]*\))?/, "");
}

/* A pathspec that can cover more than one file, and therefore can sweep up work
   nobody meant to lose. A single named file is not one. */
function sweepsFiles(paths, cwd) {
  return paths.some((p) => {
    if (!p) return false;
    if (p.startsWith(":")) {
      const rest = magicRest(p);
      if (rest === "" || rest === "/" || /[*?[\]]/.test(rest)) return true;
      return isDirectory(rest.replace(/^\//, ""), cwd);
    }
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

/* `null` means "could not tell". Time-bounded because this sits in front of every
   shell command Cursor runs. A `null` answer is not waved through: `judge` asks
   whether a repository is there at all, and refuses the command when one is. */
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

/* Whether a repository is here at all. Asked only after `treeIsDirty` answered
   `null`, to tell "no repo, nothing to protect" from "repo present, status
   unreadable" — the second is the state that ran unguarded. */
function isRepository(cwd) {
  try {
    const r = spawnSync("git", ["rev-parse", "--git-dir"], {
      cwd,
      encoding: "utf8",
      timeout: 5000,
    });
    return r.status === 0;
  } catch { return false; }
}

export const WHY = "That git command discards uncommitted changes across whole paths, and git has no "
  + "copy of work that was never committed — it cannot bring them back. "
  + "It discarded this tree's uncommitted files once already.";
export const INSTEAD = "Commit first, or `git stash push -u` and pop it afterwards. To undo one file: "
  + "`git checkout -- <path>`. To preview a clean: `git clean -n`.";

export const CONFIG_WHY = "That writes this checkout's git config. Every worktree shares it, and on "
  + "2026-12-05 a config write here set core.bare = true, after which every git command "
  + "in the tree failed with \"this operation must be run in a work tree\". Fixture "
  + "repos are supposed to live in the system temp directory.";
export const CONFIG_INSTEAD = "Read it with `git config --get <key>` or `--list`; ask the owner to change "
  + "repo config. Fixture repos: `mkdtempSync` outside the checkout.";

export const INIT_WHY = "That initialises a repository inside this checkout, which already has one. "
  + "`git init --bare` here silently turns the checkout into a bare repo — it happened "
  + "on 2026-12-05 and broke every git command until it was reset.";
export const INIT_INSTEAD = "Create fixtures under the system temp directory (`mkdtempSync`), never "
  + "inside the working tree.";

/* Is this path inside the checkout this hook belongs to? Worktrees live inside it,
   and they share `.git/config`, so the test is on the directory, not on which
   repository the command names. */
function insideRepo(path) {
  const rel = relative(REPO, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/* `git config` reads are harmless and are how a broken config gets diagnosed; writes
   are the thing that broke this checkout. `--global`/`--system` and a `-f` file
   outside the checkout write somewhere else and stay allowed. */
function writesConfig(args, cwd) {
  if (args.some((a) => a === "--global" || a === "--system")) return false;
  if (args.some((a) => /^(--get|--get-all|--get-regexp|--get-urlmatch|--list|--show-origin|--show-scope|--name-only|-l)$/.test(a))) {
    return false;
  }
  const at = args.findIndex((a) => a === "-f" || a === "--file");
  if (at >= 0) {
    const target = args[at + 1];
    if (target && !insideRepo(resolve(cwd, target))) return false;
  }
  return true;
}
export const UNKNOWN_WHY = "That command discards uncommitted changes, and `git status` failed in "
  + "that tree — usually `core.bare = true` on a repository that still has a work tree, "
  + "which also breaks `git checkout`, `git restore` and `git stash`. The guard cannot "
  + "see whether there is work to lose, so it refuses rather than guess.";
export const UNKNOWN_INSTEAD = "Fix the config with `git config core.bare false`, then retry. If the "
  + "tree is unreadable for another reason, commit or `git stash push -u` first.";

/* ---------------- decision ---------------- */

function judge(argv, baseCwd) {
  const { sub, args, at } = parseGit(argv);
  if (!sub) return null;

  /* A nested `-C` path is where the tree actually is. */
  const cwd = at ? resolve(baseCwd, at) : baseCwd;
  /* Which tree's status decides. A forced worktree removal is about that worktree,
     not the one the command was typed in. */
  let dirtyWhere = cwd;

  /* Two commands break the repository rather than the files in it. `git init --bare`
     in this checkout set core.bare = true on 2026-12-05 and every git command then
     failed; the same window left `user.email t@t` and a `[submodule]` section here —
     the values a fixture repo is given. Neither belongs at this prompt, so both are
     refused whatever the tree state, with the reason naming the temp-directory form. */
  if (sub === "config" && insideRepo(cwd) && writesConfig(args, cwd)) return "config";
  if (sub === "init" && insideRepo(cwd)) return "init";

  /* `git checkout -f` throws away local modifications without asking, whatever it is
     pointed at — branch or path — so it does not need a sweeping pathspec to be
     destructive. Driven against a dirty temp repo first: the real command reverted
     the modified file, and the guard allowed it. */
  const force = args.some((a) => a === "--force" || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a));

  if (sub === "checkout") {
    const paths = pathspecsOf(args).filter((p) => p !== sub);
    if (!force && !sweepsFiles(paths, cwd)) return null;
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
  } else if (sub === "worktree") {
    /* `git worktree remove --force` deletes a worktree that still holds uncommitted
       work; also driven first, against a real worktree with an edited file. Without
       --force git refuses a dirty worktree itself, so the plain form stays allowed. */
    const verb = args.find((a) => !a.startsWith("-"));
    if (verb !== "remove" || !force) return null;
    const target = args.filter((a) => !a.startsWith("-") && a !== verb)[0];
    if (!target) return null;
    dirtyWhere = resolve(cwd, target);
  } else {
    return null;
  }

  const dirty = treeIsDirty(dirtyWhere);
  /* `null` is not "clean". A repository whose status will not run is how this guard
     sat silently off on 2026-12-05: `core.bare = true` made `git reset --hard` pass.
     Refusing is the safe side of not knowing. */
  if (dirty === null && isRepository(dirtyWhere)) return "unreadable";
  return dirty === true ? "deny" : null;
}

const MESSAGES = {
  deny: { why: WHY, instead: INSTEAD },
  unreadable: { why: UNKNOWN_WHY, instead: UNKNOWN_INSTEAD },
  config: { why: CONFIG_WHY, instead: CONFIG_INSTEAD },
  init: { why: INIT_WHY, instead: INIT_INSTEAD },
};

/* Pure decision over a whole command, exported so the adapter can run this rule inside
   its own process. Returns the `{ why, instead }` for the rule that fired, or null. */
export function judgeCommand(command, baseCwd) {
  for (const segment of segments(command)) {
    const argv = tokens(segment);
    /* `& git ...` is how PowerShell runs a command by path/name; the operator is
       not the command. Without this, one leading `&` would be a silent bypass. */
    while (argv.length && (argv[0] === "&" || argv[0] === ".")) argv.shift();
    /* `git.exe` on some shells; the basename is what matters. */
    const name = (argv[0] || "").toLowerCase().replace(/\.exe$/, "");
    if (name !== "git") continue;
    const verdict = judge(argv, baseCwd);
    if (verdict) return MESSAGES[verdict] ?? MESSAGES.deny;
  }
  return null;
}

/* The CLI entry, run only when this file is the program. Importing `judgeCommand` must
   not read a stdin that is not this hook's, answer on its stdout, or exit its host. */
async function run() {
  try {
    const inp = await readInput();
    /* Different Cursor versions name this field differently; accept each. */
    const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
    loggedCommand = command;
    if (!command) allow();

    const baseCwd = typeof inp.cwd === "string" && inp.cwd ? inp.cwd : process.cwd();
    const hit = judgeCommand(command, baseCwd);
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

