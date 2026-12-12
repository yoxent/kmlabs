import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { GIT_ENV, scrubGitEnv, pathsOffTheIndex, holdIndexTree, restoreIndexTree, recoverIndexTree } from "../scripts/verify.mjs";

/* `npm run verify` is the gate a commit passes through, so the things worth pinning
   are the properties that make it trustworthy rather than the steps themselves:

   - it checks all four things, in the cheap-first order
   - it stops at the first failure, because a wall of later output is what makes a
     red run expensive to read
   - the hook that calls it is stored in the repo, not only in .git/hooks
   - the hook can be skipped, because being unable to commit is worse than a bad
     commit

   The behaviour was verified by hand: a deliberate type error was blocked with
   `verify: FAILED at typecheck`, and a clean tree committed through the hook in
   2.1s. Running git inside this suite would need a scratch repository and would
   still not prove more than those two runs did. */

const verify = await readFile("scripts/verify.mjs", "utf8");
const hook = await readFile("scripts/pre-commit.sh", "utf8");
const pkg = JSON.parse(await readFile("package.json", "utf8"));

test("verify checks prebuild, typecheck, tests and reconcile", () => {
  for (const step of ["prebuild", "typecheck", "tests", "reconcile"]) {
    assert.ok(verify.includes(`name: "${step}"`), `verify does not run ${step}`);
  }
});

test("verify runs the cheapest check first", () => {
  /* A failure caught in 0.1s costs a fraction of what the same failure costs after
     two seconds of other output. */
  const order = ["prebuild", "typecheck", "tests", "reconcile"].map((s) => verify.indexOf(`name: "${s}"`));
  assert.deepEqual([...order].sort((a, b) => a - b), order, "the steps are not in cheap-first order");
});

test("verify stops at the first failure instead of piling on output", () => {
  assert.match(verify, /break;/, "the loop has to stop after a failed step");
  assert.match(verify, /failed\.push\(step\.name\)/);
});

test("reconcile is skipped, not failed, when there is no copy to read", () => {
  /* A fresh clone has no test-data/shop-copy.json. Failing on that would make the
     gate unusable exactly where someone first meets it. */
  assert.match(verify, /optional:/);
  assert.match(verify, /npm run db:copy/);
});

test("verify does not run the browser suite", () => {
  /* Twenty seconds and a server per commit is the cost that would make people stop
     using the gate at all. */
  assert.doesNotMatch(verify, /playwright|e2e\//);
});

test("verify calls the binaries, not `npm run`", () => {
  /* Spawning npm.cmd on Windows fails with EINVAL without a shell, and a shell with
     an argument array warns about unescaped arguments. This was a real failure. */
  assert.doesNotMatch(verify, /spawnSync\(npm/);
  assert.match(verify, /node_modules\/typescript\/bin\/tsc/);
});

test("the hook source lives in the repo, not only in .git/hooks", () => {
  /* A hook written straight into .git/hooks is tracked by nothing and reviewed by
     nobody, and a fresh clone does not have it. */
  assert.ok(existsSync("scripts/pre-commit.sh"), "scripts/pre-commit.sh must exist");
  assert.match(hook, /node scripts\/verify\.mjs --staged/, "the hook runs verify on the index");
  assert.match(hook, /--no-verify/, "the escape hatch is documented where it is used");
});

test("the gate reads the tree the commit makes, not the working copy", () => {
  /* Three commits on 2026-12-11 shipped a pin without the code it read: each was
     green through this gate, which read the working copy, and red in CI, which
     reads the pushed tree. So the hook passes --staged, and a manual run keeps
     reading the working copy, which is what someone checking their work wants. */
  assert.match(hook, /verify\.mjs --staged/);
  assert.doesNotMatch(pkg.scripts.verify || "", /--staged/, "`npm run verify` stays on the working copy");
  assert.doesNotMatch(verify, /export function gitDir/, "gitDir is this module's own business");
  /* Unguarded on purpose: a condition here would skip the recovery in one mode,
     which is exactly the hole this closes. */
  assert.match(verify, /\n  const recovered = recoverIndexTree\(root\);\n/, "recovery is not behind the mode branch");
  assert.ok(
    verify.indexOf("const recovered = recoverIndexTree(root);") < verify.indexOf("if (!stagedRun)"),
    "and it runs before the branch, so a manual run clears a kill too",
  );
  assert.match(verify, /function holdIndexTree/, "verify holds the index content");
  assert.match(verify, /finally\s*\{[\s\S]*restoreIndexTree/, "and puts the working copies back");
});

test("holding the index swaps the file, and restoring brings the work back", () => {
  /* A real scratch repository, because the question is what git says, not what a
     mock answers. Fixtures live in the system temp folder (see AGENTS). */
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-staged-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  try {
    git(["init", "--quiet"]);
    writeFileSync(join(repo, "pin.txt"), "index version\n");
    git(["add", "pin.txt"]);
    writeFileSync(join(repo, "pin.txt"), "working version\n");

    assert.deepEqual(pathsOffTheIndex(repo), ["pin.txt"], "the staged path is the one that differs");
    const state = holdIndexTree(repo);
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "index version\n", "the file reads the index");
    assert.equal(
      readFileSync(join(repo, ".git", "verify-staged", "work", "pin.txt"), "utf8"),
      "working version\n",
      "the backup is named by the path it stands for, so the folder is the record",
    );
    const manifest = JSON.parse(readFileSync(join(repo, ".git", "verify-staged", "manifest.json"), "utf8"));
    assert.deepEqual(
      manifest.map((entry) => [entry.path, entry.backup]),
      [["pin.txt", "work/pin.txt"]],
      "the manifest names the path and its backup",
    );

    restoreIndexTree(state);
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "working version\n", "the work comes back");
    assert.equal(existsSync(join(repo, ".git", "verify-staged")), false, "and the backups go with it");

    /* A save during the run is newer than the backup: the restore leaves it and
       says so, instead of putting the older work back over it. */
    const during = holdIndexTree(repo);
    writeFileSync(join(repo, "pin.txt"), "saved during the run\n");
    assert.deepEqual(restoreIndexTree(during), ["pin.txt"], "the changed path is named, not overwritten");
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "saved during the run\n", "the newer save stands");

    /* A kill: the manifest is on disk and the tree is held. A path edited after the
       kill stays; an untouched path comes back. Both modes recover, so this is the
       same call a manual `npm run verify` makes. */
    writeFileSync(join(repo, "keep.txt"), "keep index\n");
    git(["add", "keep.txt"]);
    writeFileSync(join(repo, "keep.txt"), "keep working\n");
    holdIndexTree(repo);
    writeFileSync(join(repo, "pin.txt"), "edited after the kill\n");
    const late = recoverIndexTree(repo);
    assert.deepEqual(late, { restored: 1, left: ["pin.txt"] }, "one path back, the edited one spared");
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "edited after the kill\n", "the newer edit stands");
    assert.equal(readFileSync(join(repo, "keep.txt"), "utf8"), "keep working\n", "the untouched path is back");
    assert.equal(existsSync(join(repo, ".git", "verify-staged")), false, "and the folder is gone");

    /* A file in a folder: the first version copied back every entry a recursive
       listing named, folders included, which threw and left the whole tree held. */
    mkdirSync(join(repo, "src"), { recursive: true });
    writeFileSync(join(repo, "src", "deep.txt"), "deep index\n");
    git(["add", "pin.txt", "src/deep.txt"]);
    writeFileSync(join(repo, "pin.txt"), "working version\n");
    writeFileSync(join(repo, "src", "deep.txt"), "deep working\n");
    const nested = holdIndexTree(repo);
    assert.equal(readFileSync(join(repo, "src", "deep.txt"), "utf8"), "deep index\n", "a nested file is held too");
    restoreIndexTree(nested);
    assert.equal(readFileSync(join(repo, "src", "deep.txt"), "utf8"), "deep working\n", "and it comes back");
    assert.equal(existsSync(join(repo, ".git", "verify-staged")), false, "the folder goes with it");

    /* The other direction: a path the index holds and the working copy does not.
       The hold writes it in, so the restore has to take it out again. */
    writeFileSync(join(repo, "extra.txt"), "in the index only\n");
    git(["add", "extra.txt"]);
    rmSync(join(repo, "extra.txt"));
    const held = holdIndexTree(repo);
    assert.equal(readFileSync(join(repo, "extra.txt"), "utf8"), "in the index only\n", "the hold writes it in");
    restoreIndexTree(held);
    assert.equal(existsSync(join(repo, "extra.txt")), false, "the restore takes it out again");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("the manifest is renamed into place, so a kill cannot leave half of it", () => {
  /* A direct write truncates the manifest first: a kill there left JSON that threw
     on parse, so the run died instead of putting the tree back. The write now goes
     to a temp name and a rename, which is atomic within a folder. */
  /* Two assertions, not three: that the JSON lands under the temp name is already
     held by the pin below, which parses the manifest a hold leaves and counts it. */
  assert.match(verify, /const temp = join\(dir, "manifest\.json\.tmp"\);/, "the manifest is written to a temp name");
  assert.match(verify, /renameSync\(temp, join\(dir, "manifest\.json"\)\)/, "and it is renamed into place");
});

test("an unreadable manifest keeps the backups and says where they are", () => {
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-manifest-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  try {
    git(["init", "--quiet"]);
    writeFileSync(join(repo, "pin.txt"), "index version\n");
    git(["add", "pin.txt"]);
    writeFileSync(join(repo, "pin.txt"), "working version\n");

    const state = holdIndexTree(repo);
    assert.equal(existsSync(join(repo, ".git", "verify-staged", "manifest.json.tmp")), false, "the temp name does not stay");
    assert.equal(JSON.parse(readFileSync(join(repo, ".git", "verify-staged", "manifest.json"), "utf8")).length, 1);
    restoreIndexTree(state);

    /* The kill case: the hold finished, then the manifest was cut short. Recovery has
       to keep the backups and report, not throw and not delete the only copy. */
    holdIndexTree(repo);
    writeFileSync(join(repo, ".git", "verify-staged", "manifest.json"), '[{"path":"pin.txt","back');
    const result = recoverIndexTree(repo);
    assert.equal(result.restored, 0, "nothing is put back from a manifest it cannot read");
    assert.equal(result.kept, join(repo, ".git", "verify-staged"), "the folder is named");
    assert.ok(result.why, "and the parse error is reported");
    assert.equal(
      readFileSync(join(repo, ".git", "verify-staged", "work", "pin.txt"), "utf8"),
      "working version\n",
      "the backup is still there",
    );
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "index version\n", "and the tree is left as it was");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a manifest it cannot read stops the run before any hold, in both modes", () => {
  /* The message said where the backups were and then the gate ran anyway, on the
     tree the hold still had: a manual run tested the index content in silence, and a
     staged run whose working copy still differed somewhere cleared the folder first
     (holdIndexTree opens with rmSync), so the backups the message promised were
     gone and the corrupt manifest with them. */
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-stop-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  const staged = join(repo, ".git", "verify-staged");
  const gate = fileURLToPath(new URL("../scripts/verify.mjs", import.meta.url));
  const run = (args) => spawnSync(process.execPath, [gate, ...args], { cwd: repo, env: scrubGitEnv(), encoding: "utf8" });
  try {
    git(["init", "--quiet"]);
    writeFileSync(join(repo, "pin.txt"), "index version\n");
    writeFileSync(join(repo, "other.txt"), "other index\n");
    git(["add", "pin.txt", "other.txt"]);
    writeFileSync(join(repo, "pin.txt"), "working version\n");
    writeFileSync(join(repo, "other.txt"), "other working\n");
    holdIndexTree(repo);
    writeFileSync(join(repo, "third.txt"), "third working\n");
    git(["add", "third.txt"]);
    writeFileSync(join(repo, "third.txt"), "third edited\n");
    const corrupt = '[{"path":"pin';
    writeFileSync(join(staged, "manifest.json"), corrupt);

    for (const args of [[], ["--staged"]]) {
      const result = run(args);
      const out = result.stdout + result.stderr;
      assert.equal(result.status, 1, `\`verify ${args.join(" ")}\` did not stop`);
      assert.match(out, /not recovered/, "the run says what it could not read");
      assert.doesNotMatch(out, /— prebuild:/, "no step ran on the held tree");
      assert.doesNotMatch(out, /— staged: /, "and nothing held or cleared the folder");
      assert.equal(readFileSync(join(staged, "manifest.json"), "utf8"), corrupt, "the manifest it could not read is untouched");
      assert.equal(
        readFileSync(join(staged, "work", "pin.txt"), "utf8"),
        "working version\n",
        "the backup is still the working copy",
      );
    }

    /* A manifest that parses but names no usable entry is the same stop, not a
       throw from inside the restore. */
    writeFileSync(join(staged, "manifest.json"), "[{}]");
    const invalid = recoverIndexTree(repo);
    assert.equal(invalid.restored, 0);
    assert.equal(invalid.kept, staged, "an entry with no path keeps the folder too");
    assert.ok(invalid.why);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a nested file is held even when its folder went with the file", () => {
  /* Git tracks no folders: deleting the last file in `src/` can leave the folder
     gone, and the hold then had no parent to write the index content into. Measured
     on a scratch repo: `hold THREW: ENOENT` and the backups stayed on disk with no
     restore, so the commit died with a stack instead of a message. */
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-nofolder-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  try {
    git(["init", "--quiet"]);
    mkdirSync(join(repo, "src"));
    writeFileSync(join(repo, "src", "deep.txt"), "deep index\n");
    git(["add", "src/deep.txt"]);
    rmSync(join(repo, "src"), { recursive: true });

    const state = holdIndexTree(repo);
    assert.equal(
      readFileSync(join(repo, "src", "deep.txt"), "utf8"),
      "deep index\n",
      "the hold makes the folder and writes the index content",
    );
    restoreIndexTree(state);
    assert.equal(existsSync(join(repo, "src", "deep.txt")), false, "and the restore takes the path out again");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a held file whose folder went during the run is reported, not rebuilt", () => {
  /* The restore makes no folder of its own, because a path is held only while its
     file still holds the index bytes and a file always has its folder. So a working
     copy that deletes the file and its folder during the run gets the path named as
     left, not a file written back from the index under a folder nobody asked for. */
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-gonefolder-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  try {
    git(["init", "--quiet"]);
    mkdirSync(join(repo, "src"));
    writeFileSync(join(repo, "src", "deep.txt"), "deep index\n");
    git(["add", "src/deep.txt"]);
    writeFileSync(join(repo, "src", "deep.txt"), "deep working\n");

    const state = holdIndexTree(repo);
    assert.equal(readFileSync(join(repo, "src", "deep.txt"), "utf8"), "deep index\n", "the nested file is held");
    assert.equal(
      readFileSync(join(repo, ".git", "verify-staged", "work", "src", "deep.txt"), "utf8"),
      "deep working\n",
      "and its work is on disk as a backup",
    );

    /* During the run: the file goes, and the folder with it, as deleting the last
       file in one can leave it. */
    rmSync(join(repo, "src"), { recursive: true });

    assert.deepEqual(restoreIndexTree(state), ["src/deep.txt"], "the path is reported, not restored");
    assert.equal(existsSync(join(repo, "src", "deep.txt")), false, "no file is written back from the index");
    assert.equal(existsSync(join(repo, "src")), false, "and no folder is made for it");
    assert.equal(existsSync(join(repo, ".git", "verify-staged")), false, "the backups go with the run");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a path the index only names is not held, so new work keeps its content", () => {
  /* `git add -N` puts a path in the index with no content, and `git diff` reports it
     as added. Treated as a held path, it was written over with an empty file for the
     length of the run, so prebuild and the suite read a tree no commit would make. */
  const repo = mkdtempSync(join(tmpdir(), "kmlabs-intent-"));
  const git = (args) => execFileSync("git", args, { cwd: repo, env: scrubGitEnv() });
  try {
    git(["init", "--quiet"]);
    writeFileSync(join(repo, "pin.txt"), "index version\n");
    git(["add", "pin.txt"]);
    writeFileSync(join(repo, "pin.txt"), "working version\n");
    writeFileSync(join(repo, "draft.txt"), "new work\n");
    git(["add", "-N", "draft.txt"]);

    assert.deepEqual(pathsOffTheIndex(repo), ["pin.txt"], "only the path with index content is listed");
    const state = holdIndexTree(repo);
    assert.equal(readFileSync(join(repo, "draft.txt"), "utf8"), "new work\n", "the new work is not emptied for the run");
    assert.deepEqual(state.manifest.map((entry) => entry.path), ["pin.txt"], "and it is not in the manifest");
    restoreIndexTree(state);
    assert.equal(readFileSync(join(repo, "pin.txt"), "utf8"), "working version\n", "the held path still comes back");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("every step runs without this repository's git environment", () => {
  /* git exports GIT_INDEX_FILE to a pre-commit hook, and GIT_DIR when the commit runs
     in a linked worktree. Inherited by the suite, a fixture's `git add -A` wrote into
     THIS repository's index: a commit built from it deleted all 277 files on
     2026-12-05 (reset before it left the machine). Pinned at the child boundary,
     because a source grep would keep passing if the variables were dropped then
     re-added around the check. */
  const dirty = { ...process.env, GIT_DIR: "C:/leak/.git", GIT_INDEX_FILE: "C:/leak/.git/index", KMLABS_KEEP: "yes" };
  const env = scrubGitEnv(dirty);
  for (const key of GIT_ENV) assert.equal(env[key], undefined, `${key} survived the scrub`);
  assert.equal(env.KMLABS_KEEP, "yes", "the scrub removes git variables, not the environment");

  const child = spawnSync(
    process.execPath,
    ["-e", "process.stdout.write(JSON.stringify([process.env.GIT_DIR ?? null, process.env.GIT_INDEX_FILE ?? null]))"],
    { env, encoding: "utf8" },
  );
  assert.equal(child.status, 0);
  assert.deepEqual(JSON.parse(child.stdout), [null, null], "a real child must not see them");

  /* Every step hands that environment to its spawn; one left out would inherit the
     hook's variables again. Five: the four steps, and the prebuild that rebuilds
     the generated files after a staged run puts the working copies back. */
  assert.equal((verify.match(/env: ENV/g) || []).length, 5, "a step spawns without the scrubbed env");
});

test("hooks:install is wired up", () => {
  assert.match(pkg.scripts["hooks:install"] || "", /hooks-install\.mjs/);
});
