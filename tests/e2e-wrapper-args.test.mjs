/* The e2e wrapper's spec-name argument.

   Why the test exists: `npm run e2e -- 4012 e2e/overview.spec.mjs` was refused with
   "no spec named e2e/overview.spec.mjs". The matcher compared a bare basename
   against the whole argument, so the form a shell, an editor tab or `git status`
   hands over — the path — was the one form it could not read, and the only
   documented alternative was a short word nobody types first. The round trip that
   cost was a run that never started.

   These spawn the wrapper with `--dry`, so no server, no browser and no copy is
   touched: `--dry` prints the Playwright command and exits. The command's spec
   argument is what is asserted, because that is the thing that reaches the runner.
   A name that matches nothing must still fail, and is checked here too: a matcher
   that accepted everything would make the first case pass without proving it. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WRAPPER = fileURLToPath(new URL("../scripts/e2e.mjs", import.meta.url));
const specs = readdirSync(new URL("../e2e/", import.meta.url)).filter((name) => name.endsWith(".spec.mjs"));

/* A name that exists, so the cases are not asserting on a stale file. */
const SPEC = specs.includes("overview.spec.mjs") ? "overview.spec.mjs" : specs[0];

function dry(arg) {
  const result = spawnSync(process.execPath, [WRAPPER, arg, "--dry"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return { status: result.status, out: result.stdout || "", err: result.stderr || "" };
}

test("the wrapper accepts a spec named the way a shell or an editor hands it over", () => {
  assert.ok(SPEC, "the shop has at least one spec to name");
  /* The four forms a person actually types: the short word, the file name, the
     path from the repo root, and the path with the Windows separator that
     PowerShell completes. */
  for (const arg of [SPEC.replace(/\.spec\.mjs$/, ""), SPEC, `e2e/${SPEC}`, `e2e\\${SPEC}`]) {
    const run = dry(arg);
    assert.equal(run.status, 0, `"${arg}" was refused:\n${run.err}`);
    assert.match(
      run.out,
      new RegExp(`npx playwright test e2e/${SPEC.replace(/\./g, "\\.")}\\b`),
      `"${arg}" did not resolve to e2e/${SPEC}, it ran:\n${run.out}`,
    );
  }
});

test("a name that matches no spec still fails, so the cases above are not vacuous", () => {
  const run = dry(`e2e/${SPEC.replace(/\.spec\.mjs$/, "")}.spec.mdj`);
  assert.equal(run.status, 2, "an unknown spec name must stop the run");
  assert.match(run.err, /no spec named/, "and say which name it could not read");
});
