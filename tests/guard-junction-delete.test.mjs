import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/* `file-safety.mdc` records both experiments: deleting a directory that *contains* a
   junction left the target intact (Node `fs.rm`, `Remove-Item -Recurse` and
   `cmd rmdir /s` all tested), while deleting the junction itself is the shape nobody
   ruled out. Driven with a real junction on 2026-12-05, the old guard had it backwards:
   it allowed `Remove-Item -Recurse -Force <link>` and denied `<parent>`, the case the
   experiments call safe. So the deny is the link target, and the directory around it
   needs no walk and no budget.

   The fixtures are real junctions in temp directories: a mocked `isSymbolicLink` would
   pass even if the hook stopped asking the filesystem.

   Allow cases matter as much as deny cases. Every one of these commands is ordinary
   cleanup, and a guard that blocks it gets switched off. */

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

/* ---------------- the shape nobody ruled out ---------------- */

test("a recursive delete of the link itself is denied", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");

  for (const cmd of [
    `Remove-Item -Recurse -Force "${f.link}"`,
    `Remove-Item "${f.link}" -Recurse`,
    `rm -rf "${f.link}"`,
    `rm -r "${f.link}"`,
    `rm --recursive --force "${f.link}"`,
    `rmdir /s /q "${f.link}"`,
    `rd /s/q "${f.link}"`,
    `del /s/q "${f.link}"`,
  ]) {
    assert.equal(permissionIn(cmd, f.root), "deny", cmd + " must be denied");
    /* The guard is a gate, not an action: nothing it denies may have been run.
       If a deny case ever leaves a sentinel missing, the test itself did damage. */
    assert.ok(existsSync(join(f.target, "sentinel.txt")), cmd + " must not have run");
  }
});

test("a trailing separator does not hide that the target is the link", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");

  for (const cmd of [
    `Remove-Item -Recurse -Force "${f.link}/"`,
    `Remove-Item -Recurse -Force "${f.link}\\"`,
    `rm -rf "${f.link}/"`,
  ]) {
    assert.equal(permissionIn(cmd, f.root), "deny", cmd + " must be denied");
    assert.ok(existsSync(join(f.target, "sentinel.txt")), cmd + " must not have run");
  }
});

/* ---------------- the shape the experiments call safe ---------------- */

test("a recursive delete of the directory containing the link is allowed", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");

  for (const cmd of [
    `Remove-Item -Recurse -Force "${f.parent}"`,
    `Remove-Item "${f.parent}" -Recurse`,
    `rm -rf "${f.parent}"`,
    `rm -r "${f.parent}"`,
    `rm --recursive --force "${f.parent}"`,
    `rmdir /s /q "${f.parent}"`,
    `rd /s/q "${f.parent}"`,
  ]) {
    assert.equal(permissionIn(cmd, f.root), "allow", cmd + " must stay allowed");
    assert.ok(existsSync(join(f.target, "sentinel.txt")), cmd + " must not have run");
  }
});

test("the link may sit any depth below the target, because nothing is walked", (t) => {
  const root = mkdtempSync(join(tmpdir(), "kmlabs-junction-deep-"));
  const target = join(root, "target");
  const tree = join(root, "tree", "a", "b");
  mkdirSync(target);
  mkdirSync(tree, { recursive: true });
  writeFileSync(join(target, "sentinel.txt"), "alive");
  try {
    symlinkSync(target, join(tree, "link"), "junction");
  } catch {
    return t.skip("this platform refuses junctions");
  }
  assert.equal(
    permissionIn(`Remove-Item -Recurse -Force "${join(root, "tree")}"`, root),
    "allow",
    "the old guard's depth limit is gone: only the target itself is inspected",
  );
});

/* ---------------- the fix the deny message names ---------------- */

test("unlinking the link without recursion is allowed", (t) => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");
  for (const cmd of [
    `Remove-Item "${f.link}"`,
    `rm "${f.link}"`,
  ]) {
    assert.equal(
      permissionIn(cmd, f.root),
      "allow",
      "removing the link itself is the fix the deny message recommends",
    );
  }
});

test("a plain directory with no links inside is allowed", () => {
  const plain = mkdtempSync(join(tmpdir(), "kmlabs-plain-"));
  mkdirSync(join(plain, "d"));
  writeFileSync(join(plain, "d", "x.txt"), "x");
  assert.equal(
    permissionIn(`Remove-Item -Recurse -Force "${join(plain, "d")}"`, plain),
    "allow",
    "ordinary cleanup",
  );
  assert.ok(existsSync(join(plain, "d", "x.txt")), "an allowed command must not have run");
});

test("a target that does not exist is allowed", () => {
  const plain = mkdtempSync(join(tmpdir(), "kmlabs-absent-"));
  assert.equal(
    permissionIn(`Remove-Item -Recurse -Force .pglite-probe`, plain),
    "allow",
    "nothing there to be a link",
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
  /* Cursor runs one entry now, so the names live in the runner's shared list instead of
     in the registry. Both halves are checked: a guard dropped from either the entry or
     the list stops running. */
  const config = JSON.parse(readFileSync(join(process.cwd(), ".cursor", "hooks.json"), "utf8"));
  const commands = (config.hooks.beforeShellExecution || []).map((h) => h.command).join(" ");
  assert.match(commands, /cursor-guards\.mjs/, "Cursor must run the shell guards");

  const host = readFileSync(join(process.cwd(), ".cursor", "hooks", "guard-host.mjs"), "utf8");
  for (const guard of [
    "guard-junction-delete.mjs",
    "guard-live-db.mjs",
    "guard-file-rewrite.mjs",
    "guard-destructive-git.mjs",
  ]) {
    assert.ok(host.includes(`"${guard}"`), guard + " must stay in the shared guard list");
  }
});
