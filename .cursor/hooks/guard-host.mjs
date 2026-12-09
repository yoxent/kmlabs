/* One home for the guard list and the deadline-bounded call both hooks use.

   Two hosts read this: `freebuff-guards.mjs` (Claude Code protocol, exit 2) and
   `cursor-guards.mjs` (Cursor's `beforeShellExecution`, JSON out). They differ only in
   how they speak; which rules run, and how long one may take, is the same question, so
   it is answered once here. A guard added to `GUARDS` is wired into both.

   The judges run in a worker (`.cursor/hooks/guard-runner.mjs`) because a hung judge
   cannot be interrupted from the thread it blocks — a `setTimeout` there never fires,
   and the hook wedges. A worker is the only thing a host can `terminate()`. */

import { Worker } from "node:worker_threads";
import { logDecision } from "./log-decision.mjs";

/* Every guard in this directory. A new guard is added here once. */
export const GUARDS = [
  "guard-live-db.mjs",
  "guard-file-rewrite.mjs",
  "guard-destructive-git.mjs",
  "guard-junction-delete.mjs",
];

/* How long one judge may run before the runner is terminated. A judge is string work
   plus, for the git rule, one `git status` that already bounds itself at 5 s; the
   deadline exists for the case that has no bound, and 3 s is far above any measured
   run (the four together cost about 10 ms). */
export const JUDGE_DEADLINE_MS = Number(process.env.KMLABS_GUARD_DEADLINE_MS) || 3000;

/* How long the worker gets to start and report its first judge, charged separately
   from a judge's own deadline. A cold boot competes with whatever else the machine
   is doing, and charging it to the first judge wrote `judge timed out` for a judge
   that never ran — measured 2026-12-07, a 337 ms boot under load against a 200 ms
   budget. Generous on purpose: it only bounds a runner that is broken and would
   otherwise hang the hook. */
export const STARTUP_MS = Number(process.env.KMLABS_GUARD_STARTUP_MS) || 5000;

/* The judges' answers, in `GUARDS` order, with a deadline per judge.

   Resolves to an array of reason strings or nulls, and always resolves: a worker that
   will not start, exits early, or overruns a judge's deadline fails those judges open,
   exactly as a crashed child would have.

   A killed worker writes nothing on its own, so a wedged rule would leave no trace: the
   command is allowed, the hook says nothing, and the guard looks armed. The deadline
   therefore logs which judge was running and what never ran after it, in the same
   opt-in file the guards write to. */
export function askAll(runnerPath, guards, command, cwd, timeoutMs = JUDGE_DEADLINE_MS, startupMs = STARTUP_MS) {
  return new Promise((resolveAnswers) => {
    const answers = new Array(guards.length).fill(null);
    /* Which budget the running timer is: the startup one, or a judge's. */
    let budgetMs = startupMs;
    let timer = null;
    let settled = false;
    let worker;
    /* The judge whose `start` arrived last, which is the one the deadline applies to. */
    let running = -1;

    const onDeadline = () => {
      /* Before any `start`, nothing has hung: the runner itself did not come up. Saying
         otherwise would blame the first guard for a problem it never reached. */
      logDecision(running < 0 ? "guard-runner.mjs" : guards[running] ?? "guard-runner.mjs",
        "error", {
          command,
          error: running < 0
            ? `runner did not report a judge within ${budgetMs} ms`
            : `judge timed out after ${budgetMs} ms`,
          ...(running >= 0 ? { skipped: guards.slice(running + 1) } : {}),
        });
      finish();
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (worker) {
        try { worker.terminate(); } catch { /* already gone */ }
      }
      resolveAnswers(answers);
    };

    const arm = (ms) => {
      budgetMs = ms;
      if (timer) clearTimeout(timer);
      timer = setTimeout(onDeadline, ms);
      /* A timer alone does not hold the hook open; the worker does. */
      if (typeof timer.unref === "function") timer.unref();
    };

    try {
      worker = new Worker(runnerPath, { workerData: { guards, command, cwd } });
    } catch {
      finish();
      return;
    }

    worker.on("message", (msg) => {
      if (!msg || settled) return;
      if (msg.type === "start") {
        running = msg.index;
        /* The worker is up, so from here the budget belongs to this judge. */
        arm(timeoutMs);
      }
      else if (msg.type === "result") answers[msg.index] = msg.reason ?? null;
      else if (msg.type === "done") finish();
    });
    worker.on("error", finish);
    worker.on("exit", finish);
    /* Nothing has reported yet: this budget covers the boot, not a judge. */
    arm(startupMs);
  });
}
