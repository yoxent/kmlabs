import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

import { assertRegistered } from "./guard-registration.mjs";

/* The live-database guard is a hook: Cursor runs it on every shell command and it
   never appears in a normal test run, so a regex that silently stops matching
   would leave the shop unprotected with nothing to notice. These cases pin the
   two commands that destroyed the recorded costs on 2026-11-28, plus the
   everyday commands that must keep working.

   It runs the real hook script through the real protocol: JSON on stdin, JSON on
   stdout. Testing the rules in-process would pass even if the hook stopped being
   executable or stopped reading its input. */

const HOOK = ".cursor/hooks/guard-live-db.mjs";

/* What the hook decides for one command. */
function permission(command) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command, tool_name: "Shell" }),
    encoding: "utf8",
  });
  const parsed = JSON.parse(out.stdout || "{}");
  return parsed.permission === "deny" ? "deny" : "allow";
}

function denied(command, why) {
  assert.equal(permission(command), "deny", why);
}
function allowed(command, why) {
  assert.equal(permission(command), "allow", why);
}

/* ---------------- the two that destroyed data ---------------- */

test("writing to the live shop over HTTP is blocked", () => {
  denied(
    `node -e "fetch('http://localhost:3000/api/state/write',{method:'POST',body:'{}'})"`,
    "this is the shape that wiped the recorded costs",
  );
});

test("a SQL mutation with the live credentials is blocked", () => {
  denied(
    `node --env-file=.env.local -e "const pg=require('pg'); pg.query('update app_state set payload=1')"`,
    "the same mistake by another route",
  );
});

test("posting a public order to the live shop is blocked", () => {
  denied(
    "curl -X POST http://localhost:3000/api/orders -d '{}'",
    "an order written to the real shop cannot be undone",
  );
});

test("loopback has more than one spelling", () => {
  /* `[::1]` is the same server as `localhost`. A host pattern that knew only the two
     v4 spellings let a live write through when driven against the real hook, which is
     why this is a case and not a comment. */
  denied(
    `node -e "fetch('http://[::1]:3000/api/state/write',{method:'POST',body:'{}'})"`,
    "IPv6 loopback reaches the same live shop",
  );
  denied(
    `curl -X POST "http://[::1]:3000/api/orders" -d '{}'`,
    "IPv6 loopback reaches the same live shop",
  );
  denied(
    `curl -X POST "http://[0:0:0:0:0:0:0:1]:3000/api/orders" -d '{}'`,
    "the long form of the same address",
  );
  allowed(
    `node -e "fetch('http://[::1]:3999/api/state/write',{method:'POST',body:'{}'})"`,
    "the copy stays writable over IPv6",
  );
});

/* ---------------- reads and the safe port still work ---------------- */

test("reading the live shop is allowed", () => {
  allowed(
    `node -e "fetch('http://localhost:3000/api/state',{headers:{'x-kmlabs-code':'x'}})"`,
    "reading cannot damage anything",
  );
});

test("a SQL read with live credentials is allowed", () => {
  allowed(
    `node --env-file=.env.local -e "const pg=require('pg'); pg.query('select payload from app_state')"`,
    "an audit has to be possible",
  );
});

test("writing to the PGlite copy is allowed", () => {
  allowed(
    `node -e "fetch('http://localhost:3999/api/state/write',{method:'POST',body:'{}'})"`,
    "this is the whole point of the copy",
  );
});

/* ---------------- the one command that writes the live database ---------------- */

test("migrating the live database needs an explicit opt-in", () => {
  /* `npm run migrate` loads `.env.local` and applies migrations to Postgres. There is
     no dry run to fall back on, so an accident here is a production write with no
     undo — the marker makes it a decision instead of a default. */
  denied("npm run migrate", "it loads .env.local and writes the live database");
  denied("cd . && npm run migrate", "a prefix does not change what runs");
  denied("npm migrate", "the short spelling is the same script");
  denied("npm run --silent migrate", "a flag between run and the script");
  /* The repeat accepts flags and `run` in either order, not just flag-then-run. */
  denied("npm --silent run-script --silent migrate", "flags on both sides of the keyword");
  denied("npm run-script migrate", "the long spelling of the same subcommand");
  /* The repo installs with npm, but yarn and pnpm run a `scripts` entry just the same,
     so the habit the gate exists for reaches the live database through them too. */
  denied("yarn migrate", "another runner, same script");
  denied("pnpm run migrate", "and the long form");
});

test("a mention of the migration is not a run of it", () => {
  /* The first version matched the phrase anywhere in the command, so typing a note or
     grepping the docs was refused. What matters is the command position: the first
     word of a segment, after any environment assignments. */
  allowed(`echo "npm run migrate writes production"`, "quoted text is data");
  allowed(`echo npm run migrate`, "an unquoted mention still runs echo");
});

test("a wrapper is judged by the command it runs", () => {
  /* Quoted text is blanked so a mention is not a run — but a shell interpreter's
     argument is a command, not data: `bash -c "npm run migrate"` runs the migration
     with the phrase hidden inside the quotes. The inner text is judged on its own. */
  denied(`bash -c "npm run migrate"`, "the interpreter runs what it is given");
  denied(`sh -c 'npm run migrate'`, "single quotes are the same door");
  denied(`bash -lc "npm run migrate"`, "a login shell is still a shell");
  denied(`cmd /c "npm run migrate"`, "cmd spells the flag differently");
  denied(`powershell -Command "npm run migrate"`, "so does PowerShell");
  denied(`bash -c "sh -c 'npm run migrate'"`, "nested wrappers count too");
  allowed(`bash -c "echo npm run migrate"`, "the inner command is an echo");
  allowed(`bash -c "echo done" && echo "npm run migrate"`,
    "an earlier wrapper must not turn a later mention into a run");
});

test("the opt-in marker lets a migration through", () => {
  /* The hook sees the command text, not the environment, so the marker has to be in
     the command. Both shell spellings are accepted. */
  allowed("KMLABS_LIVE=1 npm run migrate", "declared intent");
  allowed("$env:KMLABS_LIVE='1'; npm run migrate", "the PowerShell spelling");
});

/* ---------------- everyday work is never interrupted ---------------- */

test("the ordinary commands are not blocked", () => {
  for (const command of [
    "npm test",
    "npm run dev",
    "npm run pg:dev",
    "npm run db:copy",

    'rg "costSnapshot" lib',
    "git status --short",
    "git commit -m 'x'",
  ]) {
    allowed(command, command + " must not be blocked, or the guard gets switched off");
  }
});

/* ---------------- it cannot be tricked into silence ---------------- */

test("an unreadable payload allows rather than blocking", () => {
  /* Fail-open on purpose: a guard that breaks the workflow when it is confused
     is a guard someone disables. */
  const out = spawnSync(process.execPath, [HOOK], { input: "not json", encoding: "utf8" });
  const parsed = JSON.parse(out.stdout || "{}");
  assert.notEqual(parsed.permission, "deny");
});

test("an empty command allows", () => {
  allowed("", "nothing to judge");
});

test("the safe port does not launder a live-port write", () => {
  /* A command mentioning both ports is still writing to :3000. */
  denied(
    `node -e "fetch('http://localhost:3999/x'); fetch('http://localhost:3000/api/state/write',{method:'POST'})"`,
    "mentioning the safe port must not excuse the live one",
  );
});
/* ---------------- a new write route cannot slip past ---------------- */

/* The route list in the guard is hand-kept. A new `app/api/…` handler with a POST
   used to mean a live write the guard did not recognise, with every existing case
   still green — the guard's own tests only cover the routes that existed when they
   were written. This walks the API surface instead, and reads the list out of the
   guard's source rather than copying it: a second copy drifts like the first one. */
function writeRoutes() {
  const root = join(process.cwd(), "app", "api");
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (entry.name !== "route.ts" && entry.name !== "route.js") continue;
      const source = readFileSync(full, "utf8");
      const methods = [...source.matchAll(
        /export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g,
      )].map((m) => m[1]);
      const writes = [...new Set(methods)].filter((m) => m !== "GET");
      if (!writes.length) continue;
      const routePath = "/api/" + relative(root, dirname(full)).split(sep).join("/");
      found.push({ path: routePath, methods: writes });
    }
  };
  walk(root);
  return found;
}

test("every write route under app/api is named by the guard's route list", () => {
  const source = readFileSync(HOOK, "utf8");
  /* Read the route list out of the guard's own source. A regex literal here would
     need its backslashes doubled twice over; a scan does not. */
  const declAt = source.indexOf("const hitsApi = /");
  assert.ok(
    declAt >= 0,
    "guard-live-db must keep 'const hitsApi = /…/;' for this test to read its route list",
  );
  let at = source.indexOf("/", declAt) + 1;
  let pattern = "";
  for (; at < source.length; at += 1) {
    const ch = source[at];
    if (ch === "\\") { pattern += ch + source[at + 1]; at += 1; continue; }
    if (ch === "/") break;
    pattern += ch;
  }
  /* The guard writes `/…/i.test(command)`, so the flags stop at the first non-letter. */
  const flags = (/^[A-Za-z]*/.exec(source.slice(at + 1)) || [""])[0];
  const routes = new RegExp(pattern, flags);

  const found = writeRoutes();
  assert.ok(found.length > 0, "the walk found no write routes, so this check would pass vacuously");

  const missing = found.filter((route) => !routes.test(route.path));
  assert.deepEqual(
    missing,
    [],
    "write routes the guard does not know, so a live write to them would be allowed:\n"
      + missing.map((r) => `  ${r.path} (${r.methods.join(", ")})`).join("\n"),
  );
});

/* ---------------- registration ---------------- */

test("the guard is registered in the shared list", () => {
  /* Stated once in `tests/guard-registration.mjs`: one entry runs the one runner, the
     runner reads the shared list, and this guard's name is in it. The other three guards
     each say the same about themselves; this file was the one that did not, so its place
     in the list was covered only by the bridge test's comparison against the directory. */
  assertRegistered(["guard-live-db.mjs"]);
});
