import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/* A recursive delete whose target contains a junction is the shape that lost
   `node_modules/@next/env` once. The mechanism was never isolated — Node `fs.rm`,
   `Remove-Item -Recurse` and `cmd rmdir /s` were each tested and all *preserved* a
   junction's target — so this guard is insurance, not a proven fix, and it must
   never claim more than that in its message.

   The fixtures are real junctions in temp directories: a mocked `isSymbolicLink`
   would pass even if the hook stopped asking the filesystem.

   Allow cases matter as much as deny cases. Every one of these commands is
   ordinary cleanup, and a guard that blocks it gets switched off. */

const HOOK = join(process.cwd(), ".cursor", "hooks", "guard-junction-delete.mjs");

function withJunction() {
  const root = mkdtempSync(join(tmpdir(), "kmlabs-junction-"));
  const target = join(root, "target");
  const parent = join(root, "parent");
  mkdirSync(target);
  mkdirSync(parent);
  writeFileSync(join(target, "sentinel.txt"), "alive");
  try {
    symlinkSync(target, join(parent, "link"), "junction");
  } catch {
    /* A platform that refuses junctions must skip, not silently pass — a green
       run that never built a link is not evidence of anything. */
    return null;
  }
  return { root, target, parent, link: join(parent, "link") };
}

function permissionIn(command, cwd) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command, tool_name: "Shell", cwd }),
    encoding: "utf8",
    cwd,
  });
  assert.equal(out.status, 0, "the hook must always exit 0");
  const parsed = JSON.parse(out.stdout || "{}");
  return parsed.permission === "deny" ? "deny" : "allow";
}

/* ---------------- the shape that must be refused ---------------- */

test("a recursive delete over a junction is denied", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");

  for (const cmd of [
    `Remove-Item -Recurse -Force "${f.parent}"`,
    `Remove-Item "${f.parent}" -Recurse`,
    `rm -rf "${f.parent}"`,
    `rm -r "${f.parent}"`,
    `rm --recursive --force "${f.parent}"`,
    `rmdir /s /q "${f.parent}"`,
  ]) {
    assert.equal(permissionIn(cmd, f.root), "deny", cmd + " must be denied");
    /* The guard is a gate, not an action: nothing it denies may have been run.
       If a deny case ever leaves a sentinel missing, the test itself did damage. */
    assert.ok(existsSync(join(f.target, "sentinel.txt")), cmd + " must not have run");
  }
});

/* ---------------- the fix the deny message names ---------------- */

test("unlinking the link itself is allowed", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");
  assert.equal(
    permissionIn(`Remove-Item "${f.link}"`, f.root),
    "allow",
    "removing the link itself is the fix the deny message recommends",
  );
});

test("a plain directory with no links inside is allowed", () => {
  const plain = mkdtempSync(join(tmpdir(), "kmlabs-plain-"));
  mkdirSync(join(plain, "d"));
  writeFileSync(join(plain, "d", "x.txt"), "x");
  assert.equal(
    permissionIn(`Remove-Item -Recurse -Force "${join(plain, "d")}"`, plain),
    "allow",
    "no link inside, ordinary cleanup",
  );
  assert.ok(existsSync(join(plain, "d", "x.txt")), "an allowed command must not have run");
});

test("a target that does not exist cannot be walked", () => {
  const plain = mkdtempSync(join(tmpdir(), "kmlabs-absent-"));
  assert.equal(
    permissionIn(`Remove-Item -Recurse -Force .pglite-probe`, plain),
    "allow",
    "non-existent target, nothing to walk",
  );
});

test("a path outside the repo is allowed", () => {
  assert.equal(permissionIn(`rm -rf /tmp/somewhere-else`, process.cwd()), "allow",
    "the guard only judges paths in the tree it was given");
});

/* ---------------- ordinary work keeps running ---------------- */

test("deletes that are not recursive are allowed", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");
  for (const cmd of [
    `Remove-Item "${f.link}"`,
    `Remove-Item -Force "${join(f.root, "target", "sentinel.txt")}"`,
    `del "${join(f.root, "target", "sentinel.txt")}"`,
  ]) {
    assert.equal(permissionIn(cmd, f.root), "allow", cmd + " must stay allowed");
  }
});

test("npm and git cleanup commands are not judged", () => {
  for (const cmd of [
    "npm test",
    "npm run pg:fresh",
    "git status --porcelain",
    "node scripts/pglite-dev.mjs --fresh",
  ]) {
    assert.equal(permissionIn(cmd, process.cwd()), "allow", cmd + " must not be blocked");
  }
});

test("an unparseable or empty command is allowed", () => {
  assert.equal(permissionIn("", process.cwd()), "allow", "empty");
  assert.equal(permissionIn("some-tool --flag", process.cwd()), "allow", "no delete verb");
});

/* ---------------- registration ---------------- */

test("the guard is registered alongside the other shell guards", () => {
  const config = JSON.parse(readFileSync(join(process.cwd(), ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.beforeShellExecution || []).map((h) => h.command).join(" ");
  assert.match(commands, /guard-junction-delete\.mjs/, "the junction guard must be registered");
  assert.match(commands, /guard-live-db\.mjs/, "the live-db guard must survive the edit");
  assert.match(commands, /guard-file-rewrite\.mjs/, "the rewrite guard must survive the edit");
  assert.match(commands, /guard-destructive-git\.mjs/, "the destructive-git guard must survive the edit");
});
