/* Every e2e spec must load. `npm test` does not import them — Playwright does,
   in a run the owner owns — so a spec-level error such as a duplicate `const`
   passed the whole suite and failed the owner's run at load time instead.

   `node --check` is the same parser the runner uses, so it reports what the run
   would: a re-declared binding, a stray brace, a top-level `await` outside a
   module. The temp file below is parsed first, so this test is only green when
   the check can fail.
*/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const E2E = new URL("../e2e/", import.meta.url);
const specs = readdirSync(E2E).filter((name) => name.endsWith(".spec.mjs")).sort();

const check = (file) => {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  return { ok: result.status === 0, message: (result.stderr || "").trim() };
};

test("every e2e spec parses, so a load-time error cannot reach a run", () => {
  /* A green scan of no files is not a pass. */
  assert.ok(specs.length >= 10, `expected the shop's specs in e2e/, found ${specs.length}`);

  /* Prove the check can fail before trusting it. */
  const dir = mkdtempSync(path.join(tmpdir(), "e2e-parse-"));
  try {
    const broken = path.join(dir, "broken.spec.mjs");
    writeFileSync(broken, "const twice = 1;\nconst twice = 2;\n");
    assert.equal(check(broken).ok, false, "node --check accepted a duplicate declaration");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const failures = specs
    .map((name) => ({ name, ...check(fileURLToPath(new URL(name, E2E))) }))
    .filter((result) => !result.ok)
    .map((result) => `${result.name}\n${result.message}`);
  assert.deepEqual(failures, [], "an e2e spec does not parse:\n" + failures.join("\n\n"));
});
