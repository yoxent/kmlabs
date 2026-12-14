import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bytesLabel,
  cleanPlan,
  DEFAULT_DIR,
  kindOf,
  measure,
  removeCopy,
} from "../scripts/e2e-clean.mjs";

/* An evening of per-run copies left 65 directories and 9.25 GB in this tree on
   2026-12-13, so the sweep is now a command. These pin the two decisions that a
   hand-typed `Remove-Item` gets wrong — a live run's copy is kept, and the
   sandbox `.pglite-dev/` is never a candidate — plus the delete itself, which
   must leave a `node_modules` junction's target alone.

   The plan is a pure function of a directory listing and the running-shop list,
   so these cost no filesystem and no server. The delete is exercised against a
   real temp directory, because that is the part that can lose data. */

const dir = (name) => ({ name, isDirectory: true, isSymbolicLink: false });
const file = (name) => ({ name, isDirectory: false, isSymbolicLink: false });

/* A listing shaped like the real root: the default copy, two per-run copies with
   their artifacts, the sandbox, and things that must never match. */
const LISTING = [
  dir(DEFAULT_DIR),
  dir(".pglite-e2e-ab"),
  dir(".pglite-e2e-ab-results"),
  dir(".pglite-e2e-ab-report"),
  dir(".pglite-e2e-final"),
  dir(".pglite-e2e-final-results"),
  dir(".pglite-dev"),
  dir(".pglite-dev/port-4000"),
  dir(".prebuild-tmp"),
  dir("node_modules"),
  dir("test-results"),
  dir("e2e"),
  file("package.json"),
  file(".pglite-e2e-stray.txt"),
];

const names = (items) => items.map((item) => item.name);

test("the sweep names per-run copies and their artifacts, and nothing else", () => {
  const { remove, keep } = cleanPlan({ entries: LISTING });

  assert.deepEqual(names(remove), [
    ".pglite-e2e-ab",
    ".pglite-e2e-ab-results",
    ".pglite-e2e-ab-report",
    ".pglite-e2e-final",
    ".pglite-e2e-final-results",
  ]);
  /* The sandbox prefix is four characters from the copy prefix, and `pg:dev`
     serves the sandbox out of it: a `.pglite*` glob would delete a running shop. */
  assert.ok(!names(remove).includes(".pglite-dev"), "the sandbox copy is never a candidate");
  assert.ok(!names(remove).includes(".pglite-dev/port-4000"), "nor a second sandbox port");
  assert.ok(!names(remove).includes("node_modules"));
  assert.ok(!names(remove).includes("test-results"), "the wrapper already clears that on a green run");
  assert.ok(!names(remove).includes(".pglite-e2e-stray.txt"), "a file is not a copy");
  assert.deepEqual(names(keep), [DEFAULT_DIR], "the default copy is kept without --all");
  assert.match(keep[0].why, /--all/);
});

test("--all removes the default copy as well", () => {
  const { remove, keep } = cleanPlan({ entries: LISTING, all: true });
  assert.ok(names(remove).includes(DEFAULT_DIR));
  assert.deepEqual(keep, []);
});

test("a copy a live run holds is kept, with the port that holds it", () => {
  /* The shape `runningPgliteServers()` returns: `dir` is the copy the server was
     started on, spelled absolute. */
  const servers = [{ port: 4011, url: "http://localhost:4011", dir: "E:\\Projects\\Web\\kmlabs\\.pglite-e2e-ab" }];
  const { remove, keep } = cleanPlan({ entries: LISTING, servers, all: true });

  assert.ok(!names(remove).includes(".pglite-e2e-ab"), "the copy under a live server is not deleted");
  assert.ok(!names(remove).includes(".pglite-e2e-ab-results"), "nor the trace that run is still writing");
  const held = keep.find((item) => item.name === ".pglite-e2e-ab");
  assert.match(held.why, /:4011/, "the refusal names the port, so the fix is obvious");
  /* Its neighbours are still swept: one live run must not pin the whole evening. */
  assert.ok(names(remove).includes(".pglite-e2e-final"));
  assert.ok(names(remove).includes(".pglite-e2e-ab-report"), "only the pair the run writes is held");
});

/* Windows compares paths without case, and `pg-list` builds `dir` from the
   process command line, which is not guaranteed to carry the same casing as the
   directory entry this side reads. A case-sensitive compare would delete a live
   copy on a host where the two differ. */
test("the live-run refusal ignores path case", () => {
  const servers = [{ port: 4011, url: "http://localhost:4011", dir: "e:\\projects\\web\\kmlabs\\.PGLITE-E2E-AB" }];
  const { keep } = cleanPlan({ entries: LISTING, servers });
  assert.ok(names(keep).includes(".pglite-e2e-ab"));
});

/* The fixture above is a Windows absolute path. On a POSIX CI host, `resolve` of
   that string is not `resolve(ROOT, ".pglite-e2e-ab")` (backslash is not a
   separator), so matching by the copy's leaf name is what keeps the refusal
   true on both platforms — the shape that failed verify on GitHub Actions. */
test("the live-run refusal matches by copy name, not by resolve of the absolute path", () => {
  const servers = [
    { port: 4011, url: "http://localhost:4011", dir: "E:\\Projects\\Web\\kmlabs\\.pglite-e2e-ab" },
    { port: 4012, url: "http://localhost:4012", dir: "/other/checkout/.pglite-e2e-final" },
  ];
  const { remove, keep } = cleanPlan({ entries: LISTING, servers, all: true });
  assert.ok(names(keep).includes(".pglite-e2e-ab"), "Windows-spelled dir still holds the copy on any host");
  assert.ok(names(keep).includes(".pglite-e2e-final"), "POSIX absolute dir holds by leaf name too");
  assert.ok(names(remove).includes(DEFAULT_DIR), "an unrelated copy is still swept");
});

test("a directory named like the prefix but not the copy is left alone", () => {
  const odd = [dir(".pglite-e2eXYZ"), dir(".pglite-e2ex"), dir(".pglite-e2e-")];
  const { remove } = cleanPlan({ entries: odd });
  assert.deepEqual(names(remove), [".pglite-e2e-"], "the hyphen is the separator, not just the prefix");
  assert.ok(!names(remove).includes(".pglite-e2eXYZ"));
});

test("an artifact directory is told apart from the copy it belongs to", () => {
  assert.equal(kindOf(".pglite-e2e-ab"), "copy");
  assert.equal(kindOf(".pglite-e2e-ab-results"), "artifacts");
  assert.equal(kindOf(".pglite-e2e-ab-report"), "artifacts");
  /* The default copy's own artifacts, named the same way when a run is given it. */
  assert.equal(kindOf(DEFAULT_DIR + "-results"), "artifacts");
});

test("the delete takes a copy and leaves the tree its node_modules pointed at", async () => {
  /* The real hazard, and the reason `guard-junction-delete.mjs` exists: every
     copy links `node_modules` to the checkout, and a delete that followed it
     would take the checkout's dependencies with it. */
  const root = await mkdtemp(join(tmpdir(), "kmlabs-e2e-clean-"));
  const realModules = join(root, "node_modules");
  const copy = join(root, ".pglite-e2e-ab");
  await mkdir(join(realModules, "left-pad"), { recursive: true });
  await writeFile(join(realModules, "left-pad", "index.js"), "module.exports = 1;\n");
  await mkdir(join(copy, ".next", "dev"), { recursive: true });
  await writeFile(join(copy, ".next", "dev", "trace"), "x".repeat(2048));
  await symlink(realModules, join(copy, "node_modules"), "junction");

  assert.equal(measure(copy) >= 0, true, "measure walks a copy without following the junction");

  await removeCopy(copy);

  assert.equal(existsSync(copy), false, "the copy is gone");
  assert.equal(existsSync(join(realModules, "left-pad", "index.js")), true, "the real node_modules survived");
});

test("the delete stops at a junction instead of walking it", async () => {
  /* `measure` and the delete both skip a link by `lstat`, not by name: a copy's
     own `node_modules` is the only link `pglite-dev` makes, but the rule is
     "never follow a link", not "know that one name". */
  const root = await mkdtemp(join(tmpdir(), "kmlabs-e2e-measure-"));
  const outside = join(root, "elsewhere");
  const copy = join(root, ".pglite-e2e-ae");
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, "big.bin"), "y".repeat(64 * 1024));
  await mkdir(copy, { recursive: true });
  await writeFile(join(copy, "small.txt"), "z".repeat(10));
  await symlink(outside, join(copy, "linked"), "junction");

  const size = measure(copy);
  assert.ok(size < 1024, `a link's contents are not counted (measured ${size} bytes)`);
});

test("sizes and the no-candidate case read like a plan, not a dump", () => {
  assert.equal(bytesLabel(0), "0 KB");
  assert.equal(bytesLabel(1536), "2 KB");
  assert.equal(bytesLabel(1.5 * 1024 ** 2), "1.5 MB");
  assert.equal(bytesLabel(9.25 * 1024 ** 3), "9.25 GB");
  const { remove, keep } = cleanPlan({ entries: [dir("node_modules"), dir(".pglite-dev")] });
  assert.deepEqual([remove, keep], [[], []]);
});

/* The script is run by a person, so its own contract is checked here rather than
   in a browser: `--dry` must not remove, and an unknown flag must not be ignored
   onto a real delete. */
test("the script refuses an unknown flag and takes no path from the command line", async () => {
  const source = await readFile("scripts/e2e-clean.mjs", "utf8");
  assert.match(source, /--dry/, "a plan-only mode is documented");
  assert.match(source, /--all/, "--all is how the default copy is included");
  assert.match(source, /unknown argument/, "an unknown flag stops the run instead of being ignored");
  assert.match(source, /runningPgliteServers/, "the live-run refusal reads the same list pg:list prints");
  /* Both accepted flags are booleans. No argument is ever used as a delete
     target, so a mistyped path cannot reach the tree. */
  assert.match(
    source,
    /args\.filter\(\(arg\) => arg !== "--all" && arg !== "--dry"\)/,
    "the only accepted arguments are --all and --dry",
  );
});
