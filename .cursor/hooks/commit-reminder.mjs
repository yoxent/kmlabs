/* Says when the working tree has drifted far enough that a commit is due.

   Why a hook: "I don't know when to commit" is a timing problem, and a note in a
   document cannot solve it — the moment you need the reminder is the moment you are
   not reading that document. This runs as a process and costs nothing per prompt.

   The cost rule this is built around: **it is silent unless a commit is actually
   due.** A reminder that fires every turn is a reminder nobody reads, and one that
   injects text into every prompt spends the tokens it was meant to save. So the
   threshold is deliberately high and there is a state file to stop it repeating.

   What it measures, and why:

   - **files changed** rather than lines. One 400-line edit to one file is a single
     coherent change; twelve files is a session's worth that has grown past review.
   - **untracked source files** separately, because a new script or test is the thing
     most likely to be forgotten — `git diff` does not show them at all.
   - **elapsed time**, as a backstop. Someone can edit one file for two hours.

   Protocol: JSON on stdin, JSON on stdout, exit 0. It only ever adds a sentence to
   the agent's context. */

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const STATE = resolve(process.cwd(), ".git", "commit-reminder.json");

/* A commit is due when any one of these is true. Tuned so a small, finished change
   does not nag: three files is a normal task, ten is a session. */
const THRESHOLDS = {
  changedFiles: 10,
  untrackedSourceFiles: 4,
  minutesSinceCommit: 90,
  /* Once reminded, stay quiet until something changes again or this much time
     passes. Without this the same reminder repeats on every turn. */
  quietMinutes: 45,
};

function readInput() {
  /* stdin may already be closed in some events; never hang waiting for it. */
  return new Promise((done) => {
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { raw += chunk; });
    process.stdin.on("end", () => {
      try { done(JSON.parse(raw)); } catch { done({}); }
    });
    process.stdin.on("error", () => done({}));
    setTimeout(() => done({}), 1500);
  });
}

function git(args) {
  const out = spawnSync("git", args, { encoding: "utf8", cwd: process.cwd() });
  return out.status === 0 ? out.stdout.trim() : "";
}

function isRepo() {
  return git(["rev-parse", "--git-dir"]) !== "";
}

/* Source files worth noticing. Documentation and generated files are excluded on
   purpose: updating a README mid-session is not a reason to interrupt. */
const SOURCE = /\.(mjs|js|ts|tsx|html|css|sql)$/;

function measure() {
  const changed = git(["diff", "--name-only", "HEAD"]).split("\n").filter(Boolean);
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split("\n").filter(Boolean);

  return {
    changedFiles: changed.length,
    untrackedSourceFiles: untracked.filter((f) => SOURCE.test(f)).length,
    untrackedTotal: untracked.length,
  };
}

function lastCommitMinutes() {
  const iso = git(["log", "-1", "--format=%cI"]);
  if (!iso) return Infinity;
  const then = Date.parse(iso);
  if (!isFinite(then)) return Infinity;
  return (Date.now() - then) / 60000;
}

function readState() {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return {};
  }
}

function writeState(next) {
  try {
    mkdirSync(dirname(STATE), { recursive: true });
    writeFileSync(STATE, JSON.stringify(next), "utf8");
  } catch {
    /* A hook that cannot write its own state must not fail the turn. */
  }
}

function fingerprint(m) {
  return `${m.changedFiles}:${m.untrackedSourceFiles}:${m.untrackedTotal}`;
}

function verdict(m, minutes) {
  if (m.changedFiles >= THRESHOLDS.changedFiles) {
    return `${m.changedFiles} files have uncommitted changes`;
  }
  if (m.untrackedSourceFiles >= THRESHOLDS.untrackedSourceFiles) {
    return `${m.untrackedSourceFiles} new source files are untracked, so a diff will not show them`;
  }
  if (minutes >= THRESHOLDS.minutesSinceCommit) {
    return `${Math.round(minutes)} minutes since the last commit`;
  }
  return "";
}

async function main() {
  await readInput();

  /* Anything unexpected means stay quiet. The cost of a missed reminder is one
     commit later than ideal; the cost of a broken hook is a wasted turn. */
  try {
    if (!isRepo()) return;

    const m = measure();
    const minutes = lastCommitMinutes();
    const reason = verdict(m, minutes);
    if (!reason) return;

    const state = readState();
    const now = Date.now();
    const sameShape = state.fingerprint === fingerprint(m);
    const quiet = state.at && now - state.at < THRESHOLDS.quietMinutes * 60000;

    /* Already said this, recently, and nothing has moved since. Saying it again is
       noise that costs tokens on every turn. */
    if (sameShape && quiet) return;

    writeState({ at: now, fingerprint: fingerprint(m) });

    const summary = [
      `Commit reminder: ${reason}.`,
      `${m.changedFiles} modified, ${m.untrackedTotal} untracked.`,
      "Run `npm run verify` (about 2.5s), then commit or ask for the commit.",
    ].join(" ");

    process.stdout.write(JSON.stringify({ additional_context: summary }));
  } catch {
    /* Silent by design. */
  }
}

main().then(() => process.exit(0), () => process.exit(0));
