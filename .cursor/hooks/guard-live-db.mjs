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

   What it allows, deliberately:
     - reading anything, including the live shop
     - npm run dev, npm test, build, migrate
     - any write aimed at :3999 (scripts/pglite-dev.mjs) or another port

   Anything it cannot parse is allowed: a guard that breaks the normal workflow
   gets switched off, and then it guards nothing.

   Protocol: JSON on stdin, JSON on stdout, exit 0. Deny with permission: "deny". */
import { createInterface } from "node:readline";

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

const allow = () => { process.stdout.write(JSON.stringify({ permission: "allow" })); process.exit(0); };
const deny = (why) => {
  process.stdout.write(JSON.stringify({
    permission: "deny",
    user_message: why,
    agent_message: why + " Use `npm run pg:dev` (PGlite on port " + SAFE_PORT + ") for anything that writes.",
  }));
  process.exit(0);
};

const inp = await readInput();
/* Different Cursor versions name this field differently; accept each. */
const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
if (!command) allow();

/* A write verb aimed at the shop API. */
const apiWrite = /\b(fetch|curl|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|axios|requests\.post)\b/i.test(command)
  || /\bPOST\b/i.test(command);
const hitsApi = /\/api\/(state\/write|orders|session|presence)/i.test(command);
const targetsLive = new RegExp("(localhost|127\\.0\\.0\\.1):" + LIVE_PORT + "\\b").test(command);

/* Any write aimed at the live port is refused, even when the same command also
   touches :3999. An earlier version exempted a command containing the safe port,
   which let two fetches in one line smuggle a live write past the guard. */
if (hitsApi && targetsLive && apiWrite) {
  deny("That command writes to the live shop on port " + LIVE_PORT + ", which has real orders. "
    + "The recorded costs were destroyed this way once already.");
}

/* SQL that changes data, run against the live database. Reading is fine. */
const sqlMutation = /\b(insert\s+into|update\s+\w+\s+set|delete\s+from|drop\s+table|truncate|alter\s+table)\b/i;
const usesLiveEnv = /--env-file[= ]\.env\.local|\.env\.local/i.test(command)
  || /process\.env\.POSTGRES_URL/.test(command);
if (sqlMutation.test(command) && usesLiveEnv) {
  deny("That command runs a database mutation with the live credentials in .env.local. "
    + "Copy the record first (`npm run db:copy`) and work against PGlite.");
}

/* A script file that mutates, invoked inline with the live environment. Reading
   the file is not enough to judge, so the file name is what gives it away. */
if (usesLiveEnv && /\b(node|tsx|ts-node)\b[^\n]*\b(migrate|seed|reset|wipe|backfill|repair)\b/i.test(command)) {
  deny("That looks like a data-changing script run against the live database. "
    + "Run it against PGlite, or ask the person to approve it explicitly.");
}

allow();
