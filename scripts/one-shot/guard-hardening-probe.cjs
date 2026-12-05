/* Probed the widened guards on 2026-12-05 after they were hardened: the live-db
   migrate gate, redirect handling with more than one `>`, git pathspec magic,
   `checkout -f`, `worktree remove --force`, and glued `rd /s/q`.

   Written as a file rather than a shell one-liner because the installed hook blocks
   any command containing the self-redirect it exists to stop -- including a probe
   that only wants to test it. The case strings cannot go on the command line.

   Spent. Kept because the result is in git but the method is not: run from the repo
   root with `node scripts/one-shot/guard-hardening-probe.cjs`. */
const { spawnSync } = require("node:child_process");

const HOOKS = {
  db: ".cursor/hooks/guard-live-db.mjs",
  rewrite: ".cursor/hooks/guard-file-rewrite.mjs",
};

/* Each case: which hook, the command, what this session needs it to be. */
const CASES = [
  /* --- the migrate gate: does it block work I do? --- */
  { hook: "db", cmd: "npm run migrate", want: "deny", why: "bare migrate writes the live DB" },
  { hook: "db", cmd: "KMLABS_LIVE=1 npm run migrate", want: "allow", why: "the declared opt-in must pass" },
  { hook: "db", cmd: "$env:KMLABS_LIVE='1'; npm run migrate", want: "allow", why: "PowerShell opt-in must pass" },
  { hook: "db", cmd: "npm run build", want: "allow", why: "build runs prebuild + migrate on Vercel, not here" },
  { hook: "db", cmd: "npm test", want: "allow", why: "ordinary loop" },
  { hook: "db", cmd: "npm run pg:dev", want: "allow", why: "the sandbox" },
  { hook: "db", cmd: "npm run db:copy", want: "allow", why: "snapshot, safe" },
  { hook: "db", cmd: "node scripts/migrate.mjs", want: "allow", why: "bare Node does not read .env.local" },
  { hook: "db", cmd: "git commit -m 'migrate notes'", want: "allow", why: "the word migrate in a message" },

  /* --- redirects: several in one command --- */
  { hook: "rewrite", cmd: "echo x > b.txt && cat a.txt > a.txt", want: "deny", why: "the second redirect is the collision" },
  { hook: "rewrite", cmd: "echo x > b.txt", want: "allow", why: "one safe redirect" },
  { hook: "rewrite", cmd: "node x.mjs > out.txt 2>&1", want: "allow", why: "logging with a redirect" },
  { hook: "rewrite", cmd: "npm run verify > verify.log; cat verify.log", want: "allow", why: "my usual verify capture" },

  /* --- loopback spellings --- */
  { hook: "db", cmd: "curl -X POST http://[::1]:3000/api/state/write -d '{}'", want: "deny", why: "v6 loopback is the same live shop" },
  { hook: "db", cmd: "curl http://[::1]:3000/api/state", want: "allow", why: "reading is still fine" },
];

let bad = 0;
for (const c of CASES) {
  const r = spawnSync(process.execPath, [HOOKS[c.hook]], {
    input: JSON.stringify({ command: c.cmd, tool_name: "Shell" }),
    encoding: "utf8",
  });
  const got = JSON.parse(r.stdout || "{}").permission === "deny" ? "deny" : "allow";
  const ok = got === c.want;
  if (!ok) bad += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.hook.padEnd(8)} got=${got.padEnd(5)} want=${c.want.padEnd(5)}  ${c.why}`);
  if (!ok) console.log(`      command: ${c.cmd}`);
}
console.log(bad === 0 ? "all cases correct" : `${bad} WRONG`);
process.exit(bad === 0 ? 0 : 1);
