import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/* This guard exists because a pipeline emptied `package.json`:
   `(Get-Content package.json -Raw) -replace ... | Set-Content package.json`.
   Set-Content truncates the destination while Get-Content is still reading it.

   A guard that blocks real work gets switched off, and then it guards nothing — so
   the cases that must keep running matter as much as the ones that must stop. Both
   are tested here through the real protocol: JSON on stdin, JSON on stdout. */

const HOOK = join(process.cwd(), ".cursor", "hooks", "guard-file-rewrite.mjs");

function permission(command) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command, tool_name: "Shell" }),
    encoding: "utf8",
  });
  assert.equal(out.status, 0, "the hook must always exit 0");
  const parsed = JSON.parse(out.stdout || "{}");
  return parsed.permission === "deny" ? "deny" : "allow";
}

const denied = (command, why) => assert.equal(permission(command), "deny", why);
const allowed = (command, why) => assert.equal(permission(command), "allow", why);

/* ---------------- the command that did the damage ---------------- */

test("rewriting a file through its own path is blocked", () => {
  denied(
    `(Get-Content package.json -Raw) -replace 'old', 'new' | Set-Content package.json`,
    "this is the command that emptied package.json",
  );
  denied(
    `(Get-Content lib/numbers.ts -Raw) -replace 'x', 'y' | Out-File lib/numbers.ts`,
    "Out-File truncates the same way Set-Content does",
  );
  denied(`Get-Content README.md | Set-Content README.md`, "no transform needed to still truncate");
});

test("a redirect onto the same file is blocked", () => {
  /* The case a pipe-shaped detector misses entirely: there is no pipe here. */
  denied(`Get-Content a.txt > a.txt`, "a single > empties the file first");
  denied(`Get-Content package.json > package.json`, "same shape, the file that was lost");
  /* The target ends where the shell's separator begins. A regex taking `\S+` ate the
     `;`, so `a.txt;` never matched the `a.txt` that was read and the truncation was
     allowed - seen live through the installed Freebuff hook, not deduced. */
  denied(`cat a.txt > a.txt; echo done`, "a trailing ; must not hide the target");
  denied(`Get-Content a.txt > a.txt && echo done`, "so must &&");
  denied(`Get-Content a.txt > a.txt | Out-Null`, "and a pipe");
  /* Every redirect, not only the first. A safe `> b.txt` in front moved the real
     collision out of the single match the guard looked at, and a command with no
     pipe never reached the second branch, so it was allowed. */
  denied(`echo x > b.txt && cat a.txt > a.txt`, "the second redirect truncates");
  denied(`node build.mjs > out.log; Get-Content package.json > package.json`,
    "a separator hides it the same way");
});

test("an extensionless file is still a path", () => {
  /* The path token required a dot-plus-extension, so `Makefile` and `.gitignore` were
     invisible to every rule here — the same truncation, one filename shape further out. */
  denied(`cat Makefile > Makefile`, "no extension, same truncation");
  denied(`type .gitignore > .gitignore`, "a dotfile without an extension");
  allowed(`cat Makefile > Makefile.bak`, "writing elsewhere is the safe form");
  allowed(`Get-Content .gitignore | Set-Content .gitignore.tmp`, "the staging pattern");
});

test("a different quoting or path style does not slip past", () => {
  /* Normalisation is the whole point: `.\a.json` and `"a.json"` are the same file. */
  denied(`Get-Content "./a.json" | Set-Content a.json`, "quoted on one side only");
  denied(`Get-Content .\\a.json | Set-Content a.json`, "explicit relative path");
});

/* ---------------- what must keep working ---------------- */

test("writing to a different file is allowed", () => {
  allowed(`Get-Content a.json | Set-Content b.json`, "the correct pattern");
  allowed(`node scripts/verify.mjs > out.txt`, "a redirect elsewhere is ordinary work");
  allowed(`node scripts/verify.mjs > out.txt; cat out.txt`, "a separator after a safe target changes nothing");
  allowed(`npm test 2>&1 > log.txt`, "logging is not a collision");
  allowed(`echo x > b.txt && cat a.txt > c.txt`, "neither redirect rewrites what it reads");
  /* Two redirects writing the SAME file is ordinary (`> log; echo done > log`). The
     second redirect's target must not be counted as a path read before it — found by
     probing a command that redirected to /dev/null twice and being refused. */
  allowed(`echo a > log.txt; echo b > log.txt`, "writing twice is not reading");
  allowed(`cmd > out.txt && echo done > out.txt`, "same, with &&");
});

test("the staging pattern is allowed, because it is the fix for the bug", () => {
  /* `write a .tmp, then move it` is what the rule recommends. Blocking it would
     leave no safe way to do the thing the guard is protecting. */
  allowed(`(Get-Content package.json -Raw) -replace 'a', 'b' | Set-Content package.json.tmp`,
    "the .tmp destination is a different file");
});

test("appending is allowed", () => {
  /* `>>` adds to the file; it does not empty what was read. */
  allowed(`Get-Content a.txt >> a.txt`, "appending does not truncate");
});

test("reading without writing is allowed", () => {
  allowed(`Get-Content package.json | Select-String "version"`, "a pipe to a filter writes nothing");
  allowed(`Select-String -Path tests/*.test.mjs -Pattern "assert" | Select-Object -First 10`, "grep");
  allowed(`git diff --stat | Select-Object -Last 3`, "git output through a pager");
});

test("commands with no file paths are allowed", () => {
  allowed(`npm test`, "no read, no write");
  allowed(`node -e "console.log(1)"`, "nothing to truncate");
});

test("an ordinary piped command from real work is allowed", () => {
  /* Taken from this session's own history, because a guard tuned against invented
     examples is a guard that will block the real ones. */
  allowed(`node scripts/verify.mjs 2>&1 | Select-String -Pattern "^verify:"`);
  allowed(`npm run prebuild 2>&1 | Select-String "prebuild: ok"`);
});

/* ---------------- registration ---------------- */

test("the guard is registered alongside the live-database guard", () => {
  /* Cursor runs one entry now (`.cursor/hooks/cursor-guards.mjs`), so a guard is
     registered by being in the shared list that entry reads. */
  const config = JSON.parse(readFileSync(join(process.cwd(), ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.beforeShellExecution || []).map((h) => h.command).join(" ");
  assert.match(commands, /cursor-guards\.mjs/, "Cursor must run the shell guards");
  const host = readFileSync(join(process.cwd(), ".cursor", "hooks", "guard-host.mjs"), "utf8");
  for (const name of ["guard-file-rewrite.mjs", "guard-live-db.mjs"]) {
    assert.ok(host.includes(`"${name}"`), name + " must stay in the shared guard list");
  }
});
