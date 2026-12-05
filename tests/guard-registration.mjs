/* One statement of "this guard is registered", shared by every test that needs it.

   Four files used to spell this out themselves, and each spelling drifted as the wiring
   changed: first four entries in `.cursor/hooks.json`, then a single entry reading
   `.cursor/hooks/guard-host.mjs`. Four copies of one invariant is four places to miss.

   What has to stay true:
     - `beforeShellExecution` holds exactly one entry, and it runs the single runner.
       Two entries would ask the judges twice per command; none would arm nothing.
     - the runner is the one that reads the shared list, so a guard in the list runs
       under Cursor without a second edit.
     - every name the caller cares about is in that list.

   This is not a `.test.mjs` file: it holds no tests, and `tests/test-script-guard.mjs`
   requires every test file to be named in `npm test`. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RUNNER = "cursor-guards.mjs";
const ROSTER = "guard-host.mjs";

export function assertRegistered(guards) {
  const hooksDir = join(process.cwd(), ".cursor");
  const config = JSON.parse(readFileSync(join(hooksDir, "hooks.json"), "utf8"));
  const entries = (config.hooks.beforeShellExecution || []).map((h) => h.command);

  assert.equal(entries.length, 1, "beforeShellExecution must hold exactly one guard entry");
  assert.match(entries[0], new RegExp(RUNNER.replace(".", "\\.")), "and it must be the one runner");

  const runner = readFileSync(join(hooksDir, "hooks", RUNNER), "utf8");
  assert.match(
    runner,
    /from "\.\/guard-host\.mjs"/,
    "the runner must read the shared list, or the list below is not what runs",
  );

  const roster = readFileSync(join(hooksDir, "hooks", ROSTER), "utf8");
  for (const guard of guards) {
    assert.ok(
      roster.includes(`"${guard}"`),
      `${guard} is missing from ${ROSTER}, so Cursor never runs it`,
    );
  }
}
