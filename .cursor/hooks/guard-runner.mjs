/* Worker: runs the guards' `judgeCommand` for the adapter, one after another, and
   reports each start and result so the host can time them individually.

   Why a worker at all: the four judges now live in one process, and a hung judge blocks
   the event loop it runs on — a `setTimeout` in the same thread can never fire. A worker
   is the only thing a host can actually interrupt (`terminate()`), so the deadline in
   `freebuff-guards.mjs` is enforced by killing this thread and failing open.

   Protocol, worker -> host:
     { type: "start", index }              judge `index` is about to run
     { type: "result", index, reason }     it finished; `reason` is a string or null
     { type: "done" }                      all guards answered
   The `start` message is what makes the deadline per judge rather than per hook: the
   host resets its timer on every one. */

import { parentPort, workerData } from "node:worker_threads";

const { guards, command, cwd } = workerData;

for (let index = 0; index < guards.length; index += 1) {
  parentPort.postMessage({ type: "start", index });
  let reason = null;
  try {
    const mod = await import(new URL("./" + guards[index], import.meta.url));
    if (typeof mod.judgeCommand === "function") {
      const hit = mod.judgeCommand(command, cwd);
      if (hit) reason = String(hit.why + (hit.instead ? " " + hit.instead : "")).trim();
    }
  } catch {
    /* A guard that cannot be loaded or that throws is a rule that is off, not a reason
       to block: the four are separate files so one can fail alone. */
    reason = null;
  }
  parentPort.postMessage({ type: "result", index, reason });
}

parentPort.postMessage({ type: "done" });
