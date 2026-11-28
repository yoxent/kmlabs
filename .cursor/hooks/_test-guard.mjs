/* Exercises the guard with real commands, including the exact shapes that
   destroyed the recorded costs. Prints ALLOW or DENY for each. */
import { spawnSync } from "node:child_process";

const cases = [
  ["reads the live shop", `node -e "fetch('http://localhost:3000/api/state',{headers:{'x-kmlabs-code':'x'}})"`, "allow"],
  ["WRITES to the live shop", `node -e "fetch('http://localhost:3000/api/state/write',{method:'POST',body:'{}'})"`, "deny"],
  ["POSTs a public order to the live shop", `curl -X POST http://localhost:3000/api/orders -d '{}'`, "deny"],
  ["WRITES to the PGlite copy", `node -e "fetch('http://localhost:3999/api/state/write',{method:'POST',body:'{}'})"`, "allow"],
  ["SQL mutation with live creds", `node --env-file=.env.local -e "const pg=require('pg'); pg.query('update app_state set payload=1')"`, "deny"],
  ["SQL read with live creds", `node --env-file=.env.local -e "const pg=require('pg'); pg.query('select payload from app_state')"`, "allow"],
  ["runs the tests", "npm test", "allow"],
  ["starts the dev server", "npm run dev", "allow"],
  ["starts the PGlite copy", "npm run pg:dev", "allow"],
  ["runs migrations", "npm run migrate", "allow"],
  ["grep for something", 'rg "costSnapshot" lib', "allow"],
  ["git status", "git status --short", "allow"],
];

let failed = 0;
for (const [label, cmd, want] of cases) {
  const r = spawnSync(process.execPath, [".cursor/hooks/guard-live-db.mjs"], {
    input: JSON.stringify({ command: cmd, tool_name: "Shell" }),
    encoding: "utf8",
  });
  let got = "allow";
  try {
    const out = JSON.parse(r.stdout || "{}");
    if (out.permission === "deny") got = "deny";
  } catch { got = "unparseable: " + r.stdout; }
  const ok = got === want;
  if (!ok) failed++;
  console.log((ok ? "  ok   " : "  FAIL ") + label.padEnd(42) + got + (ok ? "" : "  (wanted " + want + ")"));
}

console.log(failed ? "\n" + failed + " case(s) wrong" : "\nall cases correct");
process.exit(failed ? 1 : 0);
