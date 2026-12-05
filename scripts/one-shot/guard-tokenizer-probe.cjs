/* Probed the widened path tokenizer in guard-file-rewrite.mjs after it stopped
   requiring an extension, on 2026-12-05.

   The tokenizer now takes any bare word, so a collision needs only the same token to
   appear once on each side of a pipe. That is cheap for `Makefile` (the reason it was
   widened) and also cheap for ordinary words. These cases ask whether the widening
   costs real workflow commands, and whether it is order-dependent.

   Spent. Kept because the result is in git but the method is not: run from the repo
   root with `node scripts/one-shot/guard-tokenizer-probe.cjs`. */
const { spawnSync } = require("node:child_process");

const HOOK = ".cursor/hooks/guard-file-rewrite.mjs";

const CASES = [
  /* the reason the tokenizer was widened — must deny */
  { cmd: "cat Makefile > Makefile", want: "deny", why: "extensionless truncation" },
  { cmd: "Get-Content LICENSE > LICENSE", want: "deny", why: "all caps, no extension" },
  { cmd: "type .gitignore > .gitignore", want: "deny", why: "dotfile, no extension" },

  /* ordinary work that must survive */
  { cmd: "cat Makefile > Makefile.bak", want: "allow", why: "writing elsewhere" },
  { cmd: "Get-Content .gitignore | Set-Content .gitignore.tmp", want: "allow", why: "staging" },

  /* the shape the widened tokenizer makes possible: a shared bare WORD */
  { cmd: "Get-Content a.txt | Select-String foo | Set-Content b.txt", want: "allow", why: "filter chain" },
  { cmd: "git diff | Set-Content diff.txt", want: "allow", why: "capture a diff" },
  { cmd: "Get-Content log.txt | Set-Content log.txt.new", want: "allow", why: "staging a log" },
  { cmd: "node x.mjs | tee out.txt | Set-Content out.txt", want: "deny", why: "same file both sides" },

  /* verbs and prose must not be mistaken for paths */
  { cmd: "Get-Content a.json | ConvertFrom-Json | Set-Content b.json", want: "allow", why: "a third stage" },
  { cmd: "type a.txt | findstr x | Set-Content b.txt", want: "allow", why: "type alias plus filter" },
];

let bad = 0;
for (const c of CASES) {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command: c.cmd, tool_name: "Shell" }),
    encoding: "utf8",
  });
  const got = JSON.parse(r.stdout || "{}").permission === "deny" ? "deny" : "allow";
  const ok = got === c.want;
  if (!ok) bad += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  got=${got.padEnd(5)} want=${c.want.padEnd(5)}  ${c.why}`);
  if (!ok) console.log(`      ${c.cmd}`);
}
console.log(bad === 0 ? "all cases correct" : `${bad} WRONG`);
process.exit(bad === 0 ? 0 : 1);
