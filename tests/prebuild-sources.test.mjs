import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PREBUILD_INPUTS, PREBUILD_MODULES } from "../scripts/prebuild.mjs";

/* Prebuild reads a set of modules and writes each one into `public/`. Two watch
   lists — `scripts/dev.mjs` and `scripts/pglite-dev.mjs` — used to repeat that set
   by hand, and neither was updated when `domain-status.mjs` landed. Every page on
   the copy server then died on a module 404, because the client imported a file
   its own `public/` never received. Nothing failed: the unit tests import `lib/`
   directly, and prebuild only regenerates when it is asked to.

   These tests pin the one list everything now shares, and the direction that
   actually broke: a module served to the client has to be built. */

const prebuild = await readFile("scripts/prebuild.mjs", "utf8");
const dev = await readFile("scripts/dev.mjs", "utf8");
const pglite = await readFile("scripts/pglite-dev.mjs", "utf8");

test("every module prebuild writes is also watched", () => {
  /* The failure was one-directional: a module was read and copied, but its edit
     never triggered a rebuild. PREBUILD_INPUTS is derived from PREBUILD_MODULES,
     so this pins that derivation rather than two lists that could disagree. */
  const watched = new Set(PREBUILD_INPUTS);
  const missing = PREBUILD_MODULES.filter((m) => !watched.has(m));
  assert.deepEqual(
    missing,
    [],
    "these modules are built but not watched, so an edit to them leaves a stale client:\n"
      + missing.map((m) => "  " + m).join("\n"),
  );
});

test("the client imports no module that prebuild does not serve", async () => {
  /* The precise shape of the break: `kmlabs.js` was written with an import of
     `/domain-status.mjs`, and `public/domain-status.mjs` was never created. */
  const client = await readFile("public/kmlabs.js", "utf8");
  const imported = [...client.matchAll(/from\s+"\/([\w.-]+\.mjs)/g)].map((m) => m[1]);
  assert.ok(imported.length > 0, "the client imports at least one module");

  const served = new Set(PREBUILD_MODULES.map((m) => m.replace(/^lib\//, "")));
  const missing = [...new Set(imported)].filter((name) => !served.has(name));
  assert.deepEqual(
    missing,
    [],
    "the client imports modules prebuild does not copy to public/, which 404s at boot:\n"
      + missing.map((m) => "  /" + m).join("\n")
      + "\nAdd them to PREBUILD_MODULES in scripts/prebuild.mjs.",
  );
});

test("both watchers take the list from prebuild instead of repeating it", () => {
  /* A fourth copy is the whole defect coming back. */
  for (const [name, source] of [["scripts/dev.mjs", dev], ["scripts/pglite-dev.mjs", pglite]]) {
    assert.match(
      source,
      /PREBUILD_INPUTS/,
      name + " must import PREBUILD_INPUTS rather than keep its own list",
    );
    assert.doesNotMatch(
      source,
      /^\s*const PREBUILD_INPUTS\s*=/m,
      name + " must not declare its own PREBUILD_INPUTS",
    );
  }
});

test("the watched list names the real files", () => {
  /* A typo in the list is a silent no-watch, which reads exactly like the bug. */
  for (const input of PREBUILD_INPUTS) {
    assert.match(input, /^(lib|webapp|styles|assets)\//, input + " is not a source path");
  }
  assert.ok(PREBUILD_INPUTS.includes("webapp/index.html"), "the markup is watched");
  assert.ok(PREBUILD_INPUTS.includes("lib/shop-model.mjs"), "the model is watched");
});

test("every module source exists", async () => {
  for (const module of PREBUILD_MODULES) {
    await assert.doesNotReject(
      readFile(module, "utf8"),
      module + " is listed as a module but does not exist",
    );
  }
});
