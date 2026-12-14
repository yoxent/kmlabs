/* Run the browser suite on the throwaway copy, on a port of its own.

   `npm run e2e` used to hand Playwright whatever was in the shell: port 3998, the
   real book's copy if it existed, and a dev server left running afterwards. Two
   sessions in one checkout then fight over `.pglite-e2e` (one default directory in
   `playwright.config.mjs`, overridable with `KMLABS_E2E_DIR`), and a second run can
   attach to the first one's server, because `reuseExistingServer` is on outside
   CI. This wrapper removes the assembly:

     npm run e2e                              # every spec
     npm run e2e -- 4011                      # on port 4011
     npm run e2e -- payments-ledger           # one spec, on a free port
     npm run e2e -- 4011 payments-ledger category-chips
     npm run e2e -- 4011 layout -g "text origin"  # flags and their values go last
     npm run e2e -- --quotation               # the standing CI job (catalogue seed)
     npm run e2e -- --dry                     # print the command, run nothing

   A numeric argument is the port. A word matching `e2e/<word>.spec.mjs` (with or
   without the `.spec.mjs`) is a spec, and a path is accepted too
   (`e2e/overview.spec.mjs`, or `e2e\overview.spec.mjs` in PowerShell), because
   that is the form an editor tab or `git status` hands over. Anything else is
   passed to Playwright, so
   `--grep`, `--headed` and friends still work.

   The port is checked before Playwright starts: a run that attaches to a server
   somebody else left behind tests the code that server compiled, not this tree.
   With no port given, the first free one from 4010 is used.

   The copy's seed file is cleared before the server starts, and `pglite-dev`
   writes the chosen seed (`--seed`) back before Next boots, so a file left there
   by another run cannot be the book the app reads and only one thing writes it.
   When no seed resolves, no file is written: `lib/db.ts` seeds from it whenever
   it exists, so a stale one would be the book this run never asked for.    `test-results/` and
   `playwright-report/` are removed only when the run passed: a failure's
   screenshot, error context and trace are the only record of what the page
   actually showed, and deleting them left nothing to look at. The next green run
   clears them, so they cannot pile up across runs, and a failure says where they
   are. Clearing is best effort: Windows can still hold a trace open for a moment
   after the runner exits, and that must not turn a passing run into a red one. The dev server is
   killed by Playwright itself only on some hosts, so a leftover one still has to
   be picked up by the next run's port check; that is what it is for.

   A concurrent run in this checkout shares `.pglite-e2e/` and will collide on the
   Next dev lock whatever port it takes: give the second one its own copy
   (`KMLABS_E2E_DIR`, README "Browser tests") or its own worktree. Per-run copies
   are swept with `npm run e2e:clean`, which refuses any copy a live run serves. */

import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { busySentence, portIsFree } from "../e2e/port.mjs";
import { fileURLToPath } from "node:url";
import { QUOTATION_SPECS } from "../e2e/quotation-job.mjs";
import { resolveSeed, SEED_FIXTURE } from "../e2e/seed.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/* The same directory `playwright.config.mjs` starts the server on: a run with its
   own copy (`KMLABS_E2E_DIR`) must seed that copy, not the shared one. */
const COPY_DIR = process.env.KMLABS_E2E_DIR || ".pglite-e2e";
/* A run with its own copy keeps its own results too: the clear-on-pass below
   would otherwise delete a second run's screenshots and traces while it is
   still writing them. */
const RESULTS_DIR = process.env.KMLABS_E2E_RESULTS || (process.env.KMLABS_E2E_DIR ? `${COPY_DIR}-results` : "test-results");
const REPORT_DIR = process.env.KMLABS_E2E_REPORT || (process.env.KMLABS_E2E_DIR ? `${COPY_DIR}-report` : "playwright-report");
const PORT_START = 4010;

function fail(message) {
  console.error(`e2e: ${message}`);
  process.exit(2);
}

/* Both families, because `localhost` resolves to `::1` first here and the
   browser, Playwright's readiness check and this probe must agree. A probe of
   `127.0.0.1` alone once called a port free while `[::1]:PORT` answered, and the
   run then talked to a server it never started. `e2e/port.mjs` holds the rule
   and why it is that shape. */
const freePort = (port) => portIsFree(port);

async function pickPort() {
  for (let port = PORT_START; port < PORT_START + 40; port++) {
    if (await freePort(port)) return port;
  }
  return 0;
}

function specFiles() {
  const dir = path.join(ROOT, "e2e");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".spec.mjs"))
    .map((name) => path.posix.join("e2e", name));
}

/* A spec argument may be given the way it sits in a shell or an editor tab as
   well as the short form: `overview`, `overview.spec.mjs`, `e2e/overview.spec.mjs`
   and `e2e\overview.spec.mjs` all name the same file. Only the basename is
   matched, because the specs live in one directory; a path is accepted so the
   name can be pasted straight from `git status`, and a Windows separator is
   folded to `/` first, since that is what a PowerShell user types. */
function matchSpec(arg) {
  const wanted = String(arg).replace(/\\/g, "/");
  const base = path.posix.basename(wanted);
  if (!/^[\w.-]+$/.test(base)) return null;
  return specFiles().find(
    (file) => path.basename(file) === base || path.basename(file) === `${base}.spec.mjs`,
  ) || null;
}

const argv = process.argv.slice(2);
let port = 0;
const specs = [];
const passthrough = [];
let dry = false;
let quotationJob = false;
/* From the first flag on everything is Playwright's, so a flag's value
   (`-g "text origin"`) is not mistaken for a spec name. */
let tail = false;

for (const arg of argv) {
  if (arg === "--dry") {
    dry = true;
    continue;
  }
  if (arg === "--quotation") {
    quotationJob = true;
    continue;
  }
  if (arg === "--help" || arg === "-h") {
    const header = readFileSync(fileURLToPath(import.meta.url), "utf8").match(/\/\*([\s\S]*?)\*\//);
    console.log((header ? header[1] : "").replace(/^\s{3}/gm, ""));
    process.exit(0);
  }
  if (tail) {
    passthrough.push(arg);
    continue;
  }
  if (arg.startsWith("-")) {
    tail = true;
    passthrough.push(arg);
    continue;
  }
  if (/^\d+$/.test(arg)) {
    port = Number(arg);
    continue;
  }
  const match = matchSpec(arg);
  if (!match) fail(`no spec named "${arg}" (try a file name from e2e/ or run with --help)`);
  specs.push(match);
}

if (quotationJob) {
  if (specs.length) fail("--quotation already names the CI list; do not also pass spec files");
  specs.push(...QUOTATION_SPECS);
}

if (!port) {
  port = await pickPort();
  if (!port) fail(`no free port in ${PORT_START}-${PORT_START + 39}`);
} else if (!(await freePort(port))) {
  fail(
    `port ${port} is not free — ${await busySentence(port)}. Playwright's readiness check and the ` +
      `browser both use localhost, which reaches either family, so a server there would be the one ` +
      "a test talked to. " +
      `Pick another port (npm run e2e -- ${port + 1}) or stop that server first (netstat -ano | grep ":"${port})`,
  );
}

const args = ["test", ...specs, "--project=desktop", "--reporter=list", ...passthrough];
const env = {
  ...process.env,
  KMLABS_E2E_PORT: String(port),
  KMLABS_E2E_RESULTS: RESULTS_DIR,
  KMLABS_E2E_REPORT: REPORT_DIR,
  /* `resolveSeed`, not a second copy of the rule: the config asks it which book
     to seed and this wrapper passes the same name on, so the two cannot name
     different shops. The quotation job forces the committed
     catalogue, even when a local shop-copy exists: that copy's print-enabled
     products trip the button Save path and make the standing job look like
     eighteen product bugs. */
  KMLABS_E2E_SEED: quotationJob ? SEED_FIXTURE : resolveSeed(),
};

/* Playwright's own CLI, run by this node: no `npx`, no shell, so an argument with
   a space (`-g "text origin"`) reaches it as one argument and the line printed
   below can be pasted into bash unchanged. */
const cli = path.join(ROOT, "node_modules", "playwright", "cli.js");
const command = existsSync(cli)
  ? [process.execPath, cli, ...args]
  : ["npx", "playwright", ...args];
/* The line printed is the bare command, quoted for a shell: a human pasting it
   gets the same run this wrapper is about to make. */
const shellQuote = (value) => (/^[\w@%+=:,./-]+$/.test(value) ? value : `"${value.replace(/"/g, '\\"')}"`);
const printable =
  `KMLABS_E2E_SEED="${env.KMLABS_E2E_SEED}" KMLABS_E2E_PORT=${port} ` +
  `npx playwright ${args.map(shellQuote).join(" ")}`;
console.log(`e2e: ${specs.length ? specs.join(" ") : "every spec"} on port ${port}`);
if (dry) {
  console.log(printable);
  process.exit(0);
}

/* The copy's `test-data/shop-copy.json` is the one file `lib/db.ts` seeds from,
   and it seeds from it whenever it exists. Clear it before the server starts:
   `pglite-dev` then writes the run's seed (`--seed`, taken from
   KMLABS_E2E_SEED) back before Next boots, so it is the only writer. A run with
   no seed leaves no file, instead of seeding a book an earlier run left behind. */
function clearCopySeed() {
  rmSync(path.join(ROOT, COPY_DIR, "test-data", "shop-copy.json"), { force: true });
}

/* Only a passing run clears them. On a failure they are the evidence — the
   screenshot of the page, the error context, the trace — and the owner was left
   with a stack trace because the wrapper had already deleted them. The next run
   that exits 0 removes both, so they describe at most the latest failure. */
const ARTIFACTS = [RESULTS_DIR, REPORT_DIR];

function keptArtifacts() {
  return ARTIFACTS.filter((dir) => existsSync(path.join(ROOT, dir)));
}

function clearArtifacts() {
  for (const dir of ARTIFACTS) {
    const target = path.join(ROOT, dir);
    if (!existsSync(target)) continue;
    /* Windows can hold a trace or a video open for a moment after the runner
       exits. Deleting is housekeeping, so a file still in use must not turn a
       passing run into a red one; the next passing run tries again. */
    try {
      rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      /* Said, not swallowed: a run that passed still exits 0, but the owner knows
         the old failure's evidence is still on disk. */
      console.error(`e2e: could not clear ${dir}/ — left for the next passing run`);
    }
  }
}

clearCopySeed();

const child = spawn(command[0], command.slice(1), {
  cwd: ROOT,
  env,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  const passed = !signal && code === 0;
  if (passed) clearArtifacts();
  else {
    const kept = keptArtifacts();
    if (kept.length) {
      console.error(
        `e2e: run failed — kept ${kept.map((dir) => `${dir}/`).join(" and ")} ` +
          "(screenshot, error context, trace). The next passing run removes them.",
      );
    }
  }
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
