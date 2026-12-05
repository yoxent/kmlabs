/* Opt-in decision log for the shell guards.

   Why: every guard fails open on a crash, and the adapter turns a guard's timeout into
   "allow" as well. That trade is right — a guard that wedges the shell gets switched
   off — but it makes a broken guard invisible: the command simply runs, and nothing
   says it was never judged. Setting `KMLABS_GUARD_LOG` to a file path writes one JSON
   line per decision, including the ones that ended in an error, so "was that command
   actually checked?" has an answer after the fact.

   Off unless the variable is set. Nothing here may throw or block: a guard that cannot
   write its log must still decide, unchanged. */

import { appendFileSync } from "node:fs";

export function logDecision(guard, verdict, fields = {}) {
  const file = process.env.KMLABS_GUARD_LOG;
  if (!file) return;
  try {
    appendFileSync(
      file,
      JSON.stringify({ at: new Date().toISOString(), guard, verdict, ...fields }) + "\n",
    );
  } catch {
    /* A log that cannot be written must not change a decision. */
  }
}
