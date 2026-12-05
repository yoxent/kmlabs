/* Drives `.cursor/hooks/freebuff-guards.mjs` through its real protocol.

   This test exists because the failure mode of an adapter is silence: a bridge that
   reads the wrong stdin field, or prints Cursor's JSON where Claude Code expects an
   exit code, allows everything and looks healthy. So each case asserts the exit code
   itself (2 blocks, 0 allows), not just that the process ran.

   The deny cases are chosen to hit different guards, so a list that only ever reaches
   one guard fails here rather than in the shop. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertRegistered } from "./guard-registration.mjs";

import { readmeBlock } from "../scripts/check-freebuff-hooks.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = join(REPO, ".cursor", "hooks", "freebuff-guards.mjs");

function drive(payload) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(payload),
    encoding: "utf8",
  });
  return { status: out.status, stderr: out.stderr || "", stdout: out.stdout || "" };
}

/* The payload captured from the installed hook: `cwd` sits beside `tool_input`, not
   inside it, and the tool name is `Bash` — the matcher that selected it, which covers
   `process_start` too. Driving anything else here would leave a branch untested and a
   fallback unproven. */
function command(text, cwd = REPO) {
  return drive({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: text }, cwd });
}

test("a self-truncating rewrite is blocked", () => {
  const r = command("cat a.txt > a.txt");
  assert.equal(r.status, 2, "exit 2 is the only code that blocks a PreToolUse call");
  assert.match(r.stderr, /same path|temporary file/i, "the model must be told why, and what to do instead");
});

test("a write to the live shop API is blocked", () => {
  const r = command("curl -X POST http://localhost:3000/api/state/write -d '{}'");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /:3999|PGlite/i, "the deny names the safe port");
});

test("ordinary commands are allowed", () => {
  for (const cmd of ["npm test", "git status --porcelain"]) {
    const r = command(cmd);
    assert.equal(r.status, 0, cmd + " must be allowed");
    assert.equal(r.stderr, "", cmd + " must say nothing");
  }
});

test("a non-shell tool is not judged", () => {
  const r = drive({
    hook_event_name: "PreToolUse",
    tool_name: "read_files",
    tool_input: { command: "cat a.txt > a.txt" },
    cwd: REPO,
  });
  assert.equal(r.status, 0);
});

test("a payload with no command is not judged", () => {
  /* `process_write` also arrives under `Bash`, and carries stdin rather than a command.
     Pinned so the gap is a decision on record rather than an accident: there is no
     command string to judge, so it passes. */
  const stdinTyping = drive({
    hook_event_name: "PreToolUse",
    tool_name: "Bash",
    tool_input: { id: "p1", data: "rm -rf build\n" },
  });
  assert.equal(stdinTyping.status, 0, "stdin typing has no command string to judge");
});

test("another project's commands are left alone", () => {
  const elsewhere = mkdtempSync(join(tmpdir(), "kmlabs-bridge-"));
  writeFileSync(join(elsewhere, "a.txt"), "original\n");

  const r = command("cat a.txt > a.txt", elsewhere);
  assert.equal(r.status, 0, "these guards encode this repo's hazards, not every repo's");
  assert.equal(readFileSync(join(elsewhere, "a.txt"), "utf8"), "original\n");
});

test("an unreadable payload allows", () => {
  const out = spawnSync(process.execPath, [HOOK], { input: "not json", encoding: "utf8" });
  assert.equal(out.status, 0);
  const empty = drive({});
  assert.equal(empty.status, 0);
});

test("every guard in the shared list exists and the runner can call it", () => {
  /* Compare the bridge's list against the DIRECTORY, not against a written-out
     list. An earlier version of this test hardcoded the four names it expected,
     so adding a fifth guard would leave it green while that guard — and only that
     one — was silently unarmed under Freebuff. A guard missing from the list is a
     guard that stopped running.

     The comparison runs one way because the directory also holds helpers the guards
     import (`log-decision.mjs`) that the bridge must NOT run as guards. Equality could
     not tell them apart by name, and it failed for a reason unrelated to the rule: a
     guard caught mid-rename made the two sets disagree for a second, so this test
     failed about one run in two while the bridge was entirely correct. */
  const host = readFileSync(join(REPO, ".cursor", "hooks", "guard-host.mjs"), "utf8");
  /* The `GUARDS` array itself, not every quoted `guard-*.mjs` in the file: the host also
     names the worker in a log label (`logDecision(… "guard-runner.mjs")`), and reading
     that as a listed guard fails on an entry point that is not one. */
  const array = host.match(/export const GUARDS = \[([\s\S]*?)\];/);
  assert.ok(array, "guard-host.mjs must export a `GUARDS` array");
  const listed = [...array[1].matchAll(/"([^"]+\.mjs)"/g)].map((m) => m[1]).sort();
  assert.ok(listed.length > 0, "the shared list names at least one guard");
  /* A name the bridge lists but that is gone means every Freebuff command pays a
     spawn that fails. Equality used to catch this incidentally; check it directly. */
  for (const name of listed) {
    assert.ok(
      readdirSync(join(REPO, ".cursor", "hooks")).includes(name),
      `the shared list names ${name}, which is not in .cursor/hooks`,
    );
  }
  /* A name the runner lists must also be callable by it: the host hands the file to the
     worker, which imports it and calls `judgeCommand`. A guard rewritten back to the old
     CLI shape — no export — would still be "listed" and still stop nothing. */
  for (const name of listed) {
    assert.match(
      readFileSync(join(REPO, ".cursor", "hooks", name), "utf8"),
      /export function judgeCommand/,
      `${name} is in the shared list but exports no judgeCommand, so the runner never calls it`,
    );
  }
});

/* Whether a hook file may exist is now a property of the directory, not of one filter.
   The export-based filter that used to stand here had a hole: a guard file written back
   in the old CLI shape exports no `judgeCommand`, so it was dropped from the comparison
   before the comparison ran, and a new guard left out of the shared list stayed invisible.

   So: a file is accounted for when something can reach it — a command in
   `.cursor/hooks.json`, the README block that arms the other harnesses, or a sibling
   that imports or spawns it by name. Anything else is dead or unregistered.

   Limit worth naming: one hop, not a closure. Two mutually-referencing files that
   nothing runs would pass. The failure this exists to catch — a file nobody mentions at
   all — is caught, and the closure would cost a walk for a case no edit has produced. */
test("every hook file is registered or imported by a sibling", () => {
  const DIR = join(REPO, ".cursor", "hooks");
  /* A leading dot marks data kept beside the hooks rather than a hook: `.bench-floor.mjs`
     is a recorded baseline the bench writes. Nothing runs it, and it is not a rule —
     the convention is what tells the two apart, so it is asserted rather than implied. */
  const files = readdirSync(DIR).filter((name) => name.endsWith(".mjs") && !name.startsWith(".")).sort();
  assert.ok(files.length > 0, "the hooks directory holds at least one file");

  const config = JSON.parse(readFileSync(join(REPO, ".cursor", "hooks.json"), "utf8"));
  const registered = new Set();
  for (const groups of Object.values(config.hooks || {})) {
    for (const group of groups) {
      /* Two shapes in the wild: Cursor's `{command}` entries and Claude Code's
         `{matcher, hooks:[{command}]}` groups. */
      const commands = Array.isArray(group && group.hooks)
        ? group.hooks.map((hook) => String((hook && hook.command) || ""))
        : [String((group && group.command) || "")];
      for (const command of commands) {
        for (const match of command.matchAll(/[A-Za-z0-9._-]+\.mjs/g)) registered.add(match[0]);
      }
    }
  }
  /* The Freebuff adapter is registered on the machine, not in the repo. The README's
     arming block is this checkout's record of that registration, and `npm run hooks:check`
     already treats it as the source of truth, so it counts as reachable here too. */
  for (const match of readmeBlock(readFileSync(join(REPO, "README.md"), "utf8")).matchAll(/[A-Za-z0-9._-]+\.mjs/g)) {
    registered.add(match[0]);
  }

  const orphans = files.filter((name) => {
    if (registered.has(name)) return false;
    const literal = new RegExp("[\"'`](?:\\./)?" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"'`]");
    return !files.some((sibling) => {
      if (sibling === name) return false;
      /* A quoted literal or a `./` path — something that would load the file. A name in
         prose is not a reference, so a bare substring is deliberately not enough. */
      return literal.test(readFileSync(join(DIR, sibling), "utf8"));
    });
  });

  assert.deepEqual(
    orphans,
    [],
    "these files sit in .cursor/hooks but nothing runs or imports them, so they are dead or unregistered:\n"
      + orphans.map((name) => `  ${name}`).join("\n"),
  );
});

test("every guard the adapter runs is also registered for Cursor", () => {
  /* The other direction. Each guard's own test asserts its name is in hooks.json, and
     the test above compares the adapter's list to the directory — nothing went from
     the list to Cursor's registry. Add a guard, wire it into the adapter, forget
     `.cursor/hooks.json`, and Cursor alone was silently unarmed with every suite green. */
  /* Registration itself is one assertion, in `guard-registration.mjs`. What belongs here
     is the direction this file exists for: the names Cursor runs are the names the
     adapter runs, and both read them from the same list rather than restating them. */
  const host = readFileSync(join(REPO, ".cursor", "hooks", "guard-host.mjs"), "utf8");
  const listed = [...new Set([...host.matchAll(/"guard-[a-z-]+\.mjs"/g)].map((m) => m[0].slice(1, -1)))];
  assert.ok(listed.length > 0, "the shared list names at least one guard");
  assertRegistered(listed);

  const adapter = readFileSync(HOOK, "utf8");
  assert.match(adapter, /from "\.\/guard-host\.mjs"/, "the adapter must read the shared list too");
});
