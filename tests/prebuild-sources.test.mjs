import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { PREBUILD_INPUTS, PREBUILD_MODULES, deployConfigErrors } from "../scripts/prebuild.mjs";
import { runPrebuild, tempBuildTree } from "./prebuild-fixture.mjs";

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

test("the client imports no module that prebuild does not serve", async (t) => {
  /* The precise shape of the break: `kmlabs.js` was written with an import of
     `/domain-status.mjs`, and `public/domain-status.mjs` was never created.

     Built in a throwaway tree rather than read out of `public/`: the generated
     files are gitignored, so reading them made this test depend on `npm test`
     having prebuilt first, and a bare `npm run test:unit` on a fresh clone
     failed on a file only the gate creates. */
  const tree = tempBuildTree(t);
  const run = runPrebuild(tree);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const client = await readFile(join(tree, "public/kmlabs.js"), "utf8");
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

/* The database/code variables are scoped to Production in Vercel, so a Preview has
   none of them. Its build has to pass anyway; a Production deploy must still
   refuse to ship without them, which is the whole point of the guard. The
   decision is asked in-process: a spawned prebuild writes the working tree, and
   three of them per run is both slower and a source of dirty trees in CI. */
test("a Preview build needs no database, a Production build still does", () => {
  const preview = deployConfigErrors({ VERCEL: "1", VERCEL_ENV: "preview" }, "");
  assert.deepEqual(preview, [], "a Preview is built without a database on purpose");

  /* The case that actually runs here: no VERCEL at all, no database. */
  assert.deepEqual(deployConfigErrors({}, ""), [], "a local build is not a deploy and needs no database");

  const production = deployConfigErrors({ VERCEL: "1", VERCEL_ENV: "production" }, "");
  assert.match(production.join("\n"), /POSTGRES_URL is required on Vercel/, "a Production deploy with no database must fail");

  const unset = deployConfigErrors({ VERCEL: "1" }, "");
  assert.match(unset.join("\n"), /POSTGRES_URL is required/, "an unset VERCEL_ENV is a Production build, so the guard stays");

  const misspelt = deployConfigErrors({ VERCEL: "1", VERCEL_ENV: "Preview" }, "");
  assert.match(misspelt.join("\n"), /POSTGRES_URL is required/, "only the exact word skips the guard");

  const noCode = deployConfigErrors({ VERCEL: "1", VERCEL_ENV: "production" }, "postgres://example/db");
  assert.deepEqual(noCode, ["prebuild: KMLABS_ACCESS_CODE is required on Vercel."]);

  const configured = deployConfigErrors(
    { VERCEL: "1", VERCEL_ENV: "production", KMLABS_ACCESS_CODE: "secret" },
    "postgres://example/db",
  );
  assert.deepEqual(configured, [], "a configured Production deploy goes on");
});

/* The decision above is a predicate; this is the exit path it feeds. Nothing
   covered that until now — the imported function can be right while the script
   prints the errors and carries on. Spawned with a Production env and no
   database, the guard stops before `buildApp`, so this run writes nothing. */
test("a Production build with no database exits 1 and names POSTGRES_URL", () => {
  const env = { ...process.env, VERCEL: "1", VERCEL_ENV: "production" };
  for (const name of ["POSTGRES_URL", "POSTGRES_PRISMA_URL", "DATABASE_URL", "KMLABS_ACCESS_CODE"]) {
    delete env[name];
  }
  const run = spawnSync(process.execPath, ["scripts/prebuild.mjs"], {
    cwd: process.cwd(),
    env,
    encoding: "utf8",
  });
  assert.equal(run.status, 1, "a Production deploy without a database must not build");
  assert.match(run.stderr, /prebuild: POSTGRES_URL is required on Vercel/, "it names the missing variable");
  assert.doesNotMatch(run.stdout, /prebuild: ok/, "it stops before writing the generated files");
});
