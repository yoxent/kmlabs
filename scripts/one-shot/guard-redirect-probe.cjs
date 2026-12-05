/* Probed `guard-file-rewrite.mjs`'s redirect detector through its real stdin
   protocol on 2026-12-05.

   Written as a file rather than a shell one-liner because the installed hook blocks
   any command containing the self-redirect it exists to stop -- including a probe
   that only wants to test it. The case strings cannot go on the command line.

   The bug it found: the redirect target took `\S+`, so `cat a.txt > a.txt; echo
   done` yielded the target `a.txt;`, which never matched the `a.txt` that was read,
   and a real self-truncation was allowed. The fix stops the target at the shell's
   separators.

   Spent. Kept because the result is in git but the method is not: run from the repo
   root with `node scripts/one-shot/guard-redirect-probe.cjs`. */
const { spawnSync } = require("node:child_process");

const CASES = [
  { cmd: "cat a.txt > a.txt; echo done", want: "deny", why: "a trailing ; must not hide the target" },
  { cmd: "Get-Content a.txt > a.txt && echo done", want: "deny", why: "&& likewise" },
  { cmd: "Get-Content a.txt > a.txt | Out-Null", want: "deny", why: "a pipe likewise" },
  { cmd: "Get-Content a.txt > a.txt", want: "deny", why: "the original shape still works" },
  { cmd: "node scripts/verify.mjs > out.txt; cat out.txt", want: "allow", why: "a separator after a safe target" },
  { cmd: "Get-Content a.json | Set-Content b.json", want: "allow", why: "different files" },
  { cmd: "npm test 2>&1 > log.txt", want: "allow", why: "logging" },
];

let bad = 0;
for (const c of CASES) {
  const r = spawnSync(process.execPath, [".cursor/hooks/guard-file-rewrite.mjs"], {
    input: JSON.stringify({ command: c.cmd, tool_name: "Shell" }),
    encoding: "utf8",
  });
  const got = JSON.parse(r.stdout || "{}").permission === "deny" ? "deny" : "allow";
  const ok = got === c.want;
  if (!ok) bad += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  got=${got.padEnd(5)} want=${c.want.padEnd(5)}  ${c.why}`);
  if (!ok) console.log(`      command: ${c.cmd}`);
}
console.log(bad === 0 ? "all cases correct" : `${bad} WRONG`);
process.exit(bad === 0 ? 0 : 1);
