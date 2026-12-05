/* Guards shell commands against writing to the live shop.

   Why a hook rather than a note: a note in AGENTS.md costs tokens on every
   prompt and can be ignored. This runs as a process, costs nothing per prompt,
   and cannot be talked out of it.

   What it blocks:
     - a write to the live dev server's API (port 3000 by default), which is the
       path that destroyed the recorded costs on 2026-11-28
     - a SQL mutation run with .env.local credentials, which is the same mistake
       by another route
     - a POST to the public order endpoint on the live port
     - `npm run migrate` without `KMLABS_LIVE=1` in the command itself

   What it allows, deliberately:
     - reading anything, including the live shop
     - npm run dev, npm test, build
     - any write aimed at :3999 (scripts/pglite-dev.mjs) or another port

   Anything it cannot parse is allowed: a guard that breaks the normal workflow
   gets switched off, and then it guards nothing.

   Protocol: JSON on stdin, JSON on stdout, exit 0. Deny with permission: "deny". */
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { logDecision } from "./log-decision.mjs";

const LIVE_PORT = process.env.KMLABS_LIVE_PORT || "3000";
const SAFE_PORT = process.env.KMLABS_TEST_PORT || "3999";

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
const GUARD = "guard-live-db.mjs";
const allow = () => {
  logDecision(GUARD, "allow", { command: loggedCommand });
  process.stdout.write(JSON.stringify({ permission: "allow" }));
  process.exit(0);
};
const FIX = "Use `npm run pg:dev` (PGlite on port " + SAFE_PORT + ") for anything that writes.";
const deny = (why, instead) => {
  logDecision(GUARD, "deny", { command: loggedCommand, why });
  process.stdout.write(JSON.stringify({
    permission: "deny",
    user_message: why,
    agent_message: why + " " + instead,
  }));
  process.exit(0);
};

/* Pure decision, exported so the adapter can run this rule inside its own process.
   Returns `{ why, instead }` or null; logging and the exit stay in the entry. */
export function judgeCommand(command) {
  if (!command) return null;

  /* A write verb aimed at the shop API. */
  const apiWrite = /\b(fetch|curl|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|axios|requests\.post)\b/i.test(command)
    || /\bPOST\b/i.test(command);
  const hitsApi = /\/api\/(state\/write|orders|session|presence)/i.test(command);
  /* Loopback has more than one spelling: `[::1]` is the same server as `localhost`, and a
     pattern that knew only the v4 forms allowed a live write when the guard was driven
     directly. The long form is the same address written out. */
  const LOOPBACK = "(?:localhost|127\\.0\\.0\\.1|\\[::1\\]|\\[0:0:0:0:0:0:0:1\\])";
  const targetsLive = new RegExp(LOOPBACK + ":" + LIVE_PORT + "\\b").test(command);

  /* Any write aimed at the live port is refused, even when the same command also
     touches :3999. An earlier version exempted a command containing the safe port,
     which let two fetches in one line smuggle a live write past the guard. */
  if (hitsApi && targetsLive && apiWrite) {
    return {
      why: "That command writes to the live shop on port " + LIVE_PORT + ", which has real orders. "
        + "The recorded costs were destroyed this way once already.",
      instead: FIX,
    };
  }

  /* SQL that changes data, run against the live database. Reading is fine. */
  const sqlMutation = /\b(insert\s+into|update\s+\w+\s+set|delete\s+from|drop\s+table|truncate|alter\s+table)\b/i;
  const usesLiveEnv = /--env-file[= ]\.env\.local|\.env\.local/i.test(command)
    || /process\.env\.POSTGRES_URL/.test(command);
  if (sqlMutation.test(command) && usesLiveEnv) {
    return {
      why: "That command runs a database mutation with the live credentials in .env.local. "
        + "Copy the record first (`npm run db:copy`) and work against PGlite.",
      instead: FIX,
    };
  }

  /* A script file that mutates, invoked inline with the live environment. Reading
     the file is not enough to judge, so the file name is what gives it away. */
  if (usesLiveEnv && /\b(node|tsx|ts-node)\b[^\n]*\b(migrate|seed|reset|wipe|backfill|repair)\b/i.test(command)) {
    return {
      why: "That looks like a data-changing script run against the live database. "
        + "Run it against PGlite, or ask the person to approve it explicitly.",
      instead: FIX,
    };
  }

  /* `npm run migrate` loads `.env.local` and applies migrations to Postgres — the one dev
     command that writes the live database. It used to pass as "routine", which is exactly
     what makes an accident easy. A hook sees no environment, so the marker must be in the
     command text: writing it is the decision. Where the words appear decides whether they
     are a command — `echo "npm run migrate"` types a string, `rg "npm run migrate" docs`
     searches for one — so quoted text is blanked and the phrase only counts at a command's
     start: after a separator, any `VAR=value` prefixes, and the `&` call operator. Flags
     and the `run` keyword may come in either order (`npm run --silent migrate`), and
     yarn/pnpm run the same `scripts` entry, so all three names count. */
  const RUNS_MIGRATE =
    /(?:^|[;&|])\s*(?:[A-Za-z_][A-Za-z0-9_]*=[^\s;&|]*\s+)*&?\s*(?:npm|yarn|pnpm)(?:\.cmd)?(?:\s+(?:-{1,2}[\w-]+|run(?:-script)?))*\s+migrate\b/i;
  /* A wrapper hides its command in an argument: `bash -c "npm run migrate"` runs the
     migration with the phrase inside quotes, so an interpreter's body is judged as a
     command too — a few levels deep, because `bash -c "sh -c '…'"` nests. One pass over
     the quoted spans blanks each one, or extracts it after a `;` so it reads as the start
     of a command rather than as more words of the wrapper. */
  const QUOTED = /"([^"]*)"|'([^']*)'/g;
  const INTERPRETER_BEFORE =
    /\b(?:bash|sh|zsh|dash|cmd|powershell|pwsh)\b[^\n]*?(?:\s-[a-z]*c|\s-command|\/c)\s*$/i;

  function judgedText(commandLine, depth = 0) {
    let text = "";
    let at = 0;
    for (const quoted of commandLine.matchAll(QUOTED)) {
      text += commandLine.slice(at, quoted.index) + " ";
      at = quoted.index + quoted[0].length;
      if (depth < 3 && INTERPRETER_BEFORE.test(commandLine.slice(0, quoted.index))) {
        text += "; " + judgedText(quoted[1] ?? quoted[2], depth + 1) + "; ";
      }
    }
    return text + commandLine.slice(at);
  }


  const liveOptIn = /KMLABS_LIVE\s*=\s*["']?1\b/i;
  if (RUNS_MIGRATE.test(judgedText(command)) && !liveOptIn.test(command)) {
    return {
      why: "That runs `npm run migrate`, which loads .env.local and applies migrations to the live "
        + "database — there is no dry run and no undo. Work against the copy with `npm run pg:dev`, "
        + "or declare the intent: `KMLABS_LIVE=1 npm run migrate` "
        + "(`$env:KMLABS_LIVE='1'; npm run migrate` in PowerShell).",
      instead: FIX,
    };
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
