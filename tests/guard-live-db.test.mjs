import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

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

/* ---------------- everyday work is never interrupted ---------------- */

test("the ordinary commands are not blocked", () => {
  for (const command of [
    "npm test",
    "npm run dev",
    "npm run pg:dev",
    "npm run db:copy",
    "npm run migrate",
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
