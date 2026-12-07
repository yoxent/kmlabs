import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* The e2e suite drives a real browser against a real server, so the one thing
   that must never be wrong is *which* server. `AGENTS.md` is explicit: never test
   against the live shop, because `app_state` is one JSONB row with no history and a
   bad write cannot be undone.

   These read the config rather than starting it: the property being checked is
   "this suite cannot point at the live database", and that is decided entirely by
   the command the config spawns. */

const config = await readFile("playwright.config.mjs", "utf8");

/* Strip comments before scanning. A guard that reads prose as well as code would
   fail on the comment explaining *why* the environment is not read — and the
   tempting fix for that is to delete the explanation, which is the opposite of
   what is wanted. */
function withoutComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const code = withoutComments(config);

test("the e2e server is its own copy on its own port", async () => {
  /* A separate directory is what makes a separate .env.local possible, and an
     empty POSTGRES_URL is what makes lib/db.ts open PGlite instead of Postgres.
     The same script a person runs by hand is used on purpose, so the test server
     cannot drift from the thing it stands in for. */
  assert.match(code, /scripts\/pglite-dev\.mjs/, "it starts the copy server, not `next dev`");
  assert.match(code, /--dir\s+\$\{COPY_DIR\}|--dir/, "it uses its own directory");
  assert.match(code, /\.pglite-e2e/, "the directory is the e2e copy, not .pglite-dev");

  /* A port of its own, so a copy someone is already using is not disturbed and
     the suite cannot attach to the wrong server. */
  assert.match(code, /KMLABS_E2E_PORT|3998/);
  /* Concurrent sessions each need a directory of their own, not just a port. */
  assert.match(code, /KMLABS_E2E_DIR/, "the copy directory is overridable per run");
  assert.doesNotMatch(code, /--port\s+3999/, "3999 is the port a person uses by hand");
});

test("the e2e config never names the live database", async () => {
  assert.doesNotMatch(code, /POSTGRES_URL/, "the copy sets that itself; naming it here is how a leak starts");
  assert.doesNotMatch(code, /\.env\.local/, "reading the real environment is the failure this guards");
  assert.doesNotMatch(code, /supabase/i, "no hosted database anywhere near the tests");
});

test("the renderer is the shop's own Chrome, not a downloaded one", async () => {
  /* Two reasons, both worth a test so it is not "optimised" away later: measuring a
     different build's font metrics answers a question nobody asked, and it avoids a
     ~300 MB download on every machine. */
  assert.match(code, /channel:\s*"chrome"/);
});

