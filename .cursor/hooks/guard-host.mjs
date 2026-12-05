/* One home for the guard list and the deadline-bounded call both hooks use.

   Two hosts read this: `freebuff-guards.mjs` (Claude Code protocol, exit 2) and
   `cursor-guards.mjs` (Cursor's `beforeShellExecution`, JSON out). They differ only in
   how they speak; which rules run, and how long one may take, is the same question, so
   it is answered once here. A guard added to `GUARDS` is wired into both.

   The judges run in a worker (`.cursor/hooks/guard-runner.mjs`) because a hung judge
   cannot be interrupted from the thread it blocks — a `setTimeout` there never fires,
   and the hook wedges. A worker is the only thing a host can `terminate()`. */

import { Worker } from "node:worker_threads";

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

/* The judges' answers, in `GUARDS` order, with a deadline per judge.

   Resolves to an array of reason strings or nulls, and always resolves: a worker that
   will not start, exits early, or overruns a judge's deadline fails those judges open,
   exactly as a crashed child would have. */
export function askAll(runnerPath, guards, command, cwd, timeoutMs = JUDGE_DEADLINE_MS) {
  return new Promise((resolveAnswers) => {
    const answers = new Array(guards.length).fill(null);
    let timer = null;
    let settled = false;
    let worker;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (worker) {
        try { worker.terminate(); } catch { /* already gone */ }
      }
      resolveAnswers(answers);
    };

    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(finish, timeoutMs);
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
      if (msg.type === "start") arm();
      else if (msg.type === "result") answers[msg.index] = msg.reason ?? null;
      else if (msg.type === "done") finish();
    });
    worker.on("error", finish);
    worker.on("exit", finish);
    arm();
  });
}
