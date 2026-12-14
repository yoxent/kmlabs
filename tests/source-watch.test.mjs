import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSourceWatcher, DEFAULT_SKIP, pruneCopy } from "../scripts/source-watch.mjs";

/* These drive the watcher through two real temporary directories. A mock would
   prove that functions are called; the point of this module is that a file
   really lands in the copy, and that `.env.local` really does not. */

async function workspace() {
  const root = await mkdtemp(join(tmpdir(), "km-watch-root-"));
  const dest = await mkdtemp(join(tmpdir(), "km-watch-dest-"));
  await mkdir(join(root, "lib"), { recursive: true });
  await mkdir(join(dest, "lib"), { recursive: true });
  return { root, dest, done: async () => { await rm(root, { recursive: true, force: true }); await rm(dest, { recursive: true, force: true }); } };
}

test("a changed source file is copied into the copy", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 1;\n");
    const seen = [];
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10, onChange: (e) => seen.push(e) });
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 2;\n");
    await w.flush();
    const copied = await readFile(join(ws.dest, "lib/state.ts"), "utf8");
    assert.match(copied, /a = 2/, "the copy has the new contents");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].copied, 1);
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("the copy's environment file is never overwritten", async () => {
  const ws = await workspace();
  let w = null;
  try {
    /* The working tree holds the live database URL; the copy holds an empty one. */
    await writeFile(join(ws.root, ".env.local"), "POSTGRES_URL=postgres://live\n");
    await writeFile(join(ws.dest, ".env.local"), "POSTGRES_URL=\n");
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: [".", "lib"], debounceMs: 10 });
    await w.flush();
    const inCopy = await readFile(join(ws.dest, ".env.local"), "utf8");
    assert.equal(inCopy, "POSTGRES_URL=\n", "the copy still points at nothing");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a skip rule covers a file inside a skipped directory", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await mkdir(join(ws.root, "node_modules"), { recursive: true });
    await writeFile(join(ws.root, "node_modules/x.js"), "throw 1;\n");
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: [".", "lib"], debounceMs: 10 });
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "node_modules/x.js")), false);
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("log files are not copied", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await writeFile(join(ws.root, "lib/dev.log"), "noise\n");
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/dev.log")), false);
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a generated-file source asks for a rebuild", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await writeFile(join(ws.root, "lib/shop-model.mjs"), "export const m = 1;\n");
    const events = [];
    w = createSourceWatcher({
      root: ws.root, dest: ws.dest, dirs: ["lib"],
      needsBuild: [/^lib\/shop-model\.mjs$/, /^webapp\/index\.html$/],
      debounceMs: 10, onChange: (e) => events.push(e),
    });
    await writeFile(join(ws.root, "lib/shop-model.mjs"), "export const m = 2;\n");
    await w.flush();
    assert.equal(events[0].rebuild, true, "the injected model changed, so the copy needs rebuilding");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("an ordinary source file does not ask for a rebuild", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 1;\n");
    const events = [];
    w = createSourceWatcher({
      root: ws.root, dest: ws.dest, dirs: ["lib"],
      needsBuild: [/^lib\/shop-model\.mjs$/],
      debounceMs: 10, onChange: (e) => events.push(e),
    });
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 2;\n");
    await w.flush();
    assert.equal(events[0].rebuild, false, "a plain component edit only needs copying");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a deleted source file leaves the copy while the server runs", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await writeFile(join(ws.root, "lib/gone.ts"), "export const x = 1;\n");
    await writeFile(join(ws.dest, "lib/gone.ts"), "export const x = 1;\n");
    const events = [];
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10, onChange: (e) => events.push(e) });
    await rm(join(ws.root, "lib/gone.ts"));
    /* Let fs.watch report the deletion; the flush is the decision point. */
    await new Promise((r) => setTimeout(r, 80));
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/gone.ts")), false, "no --sync needed to drop it");
    const last = events.at(-1);
    assert.deepEqual(last.removedPaths, ["lib/gone.ts"], "the caller can say which file left");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("two deletions in one batch are both reported", async () => {
  const ws = await workspace();
  let w = null;
  try {
    for (const name of ["a.ts", "b.ts"]) {
      await writeFile(join(ws.root, "lib", name), "export {};\n");
      await writeFile(join(ws.dest, "lib", name), "export {};\n");
    }
    const events = [];
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10, onChange: (e) => events.push(e) });
    await rm(join(ws.root, "lib/a.ts"));
    await rm(join(ws.root, "lib/b.ts"));
    await new Promise((r) => setTimeout(r, 80));
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/a.ts")), false);
    assert.equal(existsSync(join(ws.dest, "lib/b.ts")), false);
    /* Both files are reported, though not always in the same batch: fs.watch may
       hand the second deletion to the next flush, and which batch carries it is
       not something this module promises. The facts are that both left and that
       the copy dropped both. */
    const removed = events.flatMap((e) => e.removedPaths).sort();
    assert.deepEqual(removed, ["lib/a.ts", "lib/b.ts"]);
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a deleted directory leaves no stale module in the copy", async () => {
  const ws = await workspace();
  let w = null;
  try {
    for (const name of ["a.ts", "b.ts"]) {
      await mkdir(join(ws.root, "lib/gone"), { recursive: true });
      await mkdir(join(ws.dest, "lib/gone"), { recursive: true });
      await writeFile(join(ws.root, "lib/gone", name), "export {};\n");
      await writeFile(join(ws.dest, "lib/gone", name), "export {};\n");
    }
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    /* Which paths arrive is the platform's business: one directory, or one per
       child. The copy has to lose the modules either way, or the next page served
       from it imports a file the tree no longer has. */
    await rm(join(ws.root, "lib/gone"), { recursive: true });
    await new Promise((r) => setTimeout(r, 120));
    await w.flush();
    const left = existsSync(join(ws.dest, "lib/gone")) ? await readdir(join(ws.dest, "lib/gone")) : [];
    assert.deepEqual(left, [], "no module survives the directory");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a directory moved out of the tree takes its modules out of the copy", async () => {
  const ws = await workspace();
  let w = null;
  try {
    /* A move reports the directory and nothing under it — the same shape a
       platform may report for a recursive delete. Handling the children only
       leaves every module in the copy, which is the shelf this pins against. */
    await mkdir(join(ws.root, "lib/gone"), { recursive: true });
    await mkdir(join(ws.dest, "lib/gone"), { recursive: true });
    for (const name of ["a.ts", "b.ts"]) {
      await writeFile(join(ws.root, "lib/gone", name), "export {};\n");
      await writeFile(join(ws.dest, "lib/gone", name), "export {};\n");
    }
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    await rename(join(ws.root, "lib/gone"), join(ws.root, "gone-away"));
    await new Promise((r) => setTimeout(r, 120));
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/gone")), false, "the whole directory leaves the copy");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a directory moved into the tree arrives with its modules", async () => {
  const ws = await workspace();
  let w = null;
  try {
    /* Staged outside the watched directory, so the move is the only event: it
       reports the directory and nothing under it. */
    await mkdir(join(ws.root, "staging/gone"), { recursive: true });
    for (const name of ["a.ts", "b.ts"]) {
      await writeFile(join(ws.root, "staging/gone", name), "export const n = 1;\n");
    }
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    await rename(join(ws.root, "staging/gone"), join(ws.root, "lib/gone"));
    await new Promise((r) => setTimeout(r, 120));
    await w.flush();
    for (const name of ["a.ts", "b.ts"]) {
      const copied = await readFile(join(ws.dest, "lib/gone", name), "utf8").catch(() => "");
      assert.equal(copied, "export const n = 1;\n", name + " reaches the copy");
    }
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a directory gained with its files in one batch copies each file once", async () => {
  const ws = await workspace();
  let w = null;
  try {
    const seen = [];
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 60, onChange: (e) => seen.push(e) });
    await mkdir(join(ws.root, "lib/fresh"), { recursive: true });
    for (const name of ["a.ts", "b.ts"]) await writeFile(join(ws.root, "lib/fresh", name), "export const n = 1;\n");
    await new Promise((r) => setTimeout(r, 250));
    await w.flush();
    const copied = seen.reduce((n, e) => n + e.copied, 0);
    assert.equal(existsSync(join(ws.dest, "lib/fresh/b.ts")), true, "the modules arrive");
    assert.equal(copied, 2, "the directory event and the file events do not copy twice");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a directory moved in over a stale one drops the modules the tree lacks", async () => {
  const ws = await workspace();
  let w = null;
  try {
    /* The copy already has lib/kept, from a tree that used to hold old.ts. The
       move reports lib/kept alone, so adding the new tree over it would leave
       old.ts behind under a name the tree says is current. */
    await mkdir(join(ws.dest, "lib/kept"), { recursive: true });
    await writeFile(join(ws.dest, "lib/kept/old.ts"), "export const old = 1;\n");
    await mkdir(join(ws.root, "staging/kept"), { recursive: true });
    await writeFile(join(ws.root, "staging/kept/new.ts"), "export const next = 1;\n");
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    await rename(join(ws.root, "staging/kept"), join(ws.root, "lib/kept"));
    await new Promise((r) => setTimeout(r, 120));
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/kept/new.ts")), true, "the tree's module arrives");
    assert.equal(existsSync(join(ws.dest, "lib/kept/old.ts")), false, "the copy's stale module goes");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("an atomic save is not a deletion, because the decision waits for the flush", async () => {
  const ws = await workspace();
  let w = null;
  try {
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 1;\n");
    await writeFile(join(ws.dest, "lib/state.ts"), "export const a = 1;\n");
    const events = [];
    w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 50, onChange: (e) => events.push(e) });
    /* What an editor does: the file is gone for a moment, then back with new
       contents. The delete event is already pending when the file returns. */
    await rm(join(ws.root, "lib/state.ts"));
    /* Mid-save, before the flush: the copy must still have the module, because
       nothing has decided yet. This is what an implementation acting on the event
       fails — the end state cannot tell the two apart, since the flush copies the
       file back either way. */
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(
      existsSync(join(ws.dest, "lib/state.ts")),
      true,
      "the module stays in the copy while the save is in flight",
    );
    await new Promise((r) => setTimeout(r, 10));
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 2;\n");
    await new Promise((r) => setTimeout(r, 80));
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/state.ts")), true, "a save does not delete a live module");
    assert.match(await readFile(join(ws.dest, "lib/state.ts"), "utf8"), /a = 2/, "and the copy has the new contents");
    assert.equal(events.every((e) => e.removedPaths.length === 0), true, "nothing was reported as removed");
  } finally {
    await w?.close();
    await ws.done();
  }
});

test("a file the tree no longer has is pruned from the copy, and named", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.dest, "lib/gone.ts"), "export const x = 1;\n");
    await writeFile(join(ws.dest, "lib/still.ts"), "export const y = 1;\n");
    await writeFile(join(ws.root, "lib/still.ts"), "export const y = 1;\n");
    const removed = await pruneCopy({ root: ws.root, dest: ws.dest, dirs: ["lib"] });
    assert.deepEqual(removed, ["lib/gone.ts"], "only the deleted file is reported");
    assert.equal(existsSync(join(ws.dest, "lib/gone.ts")), false, "the stale module is gone");
    assert.equal(existsSync(join(ws.dest, "lib/still.ts")), true, "the file the tree still has survives");
  } finally { await ws.done(); }
});

test("a root-level file the tree no longer has is pruned too", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.dest, "proxy.ts"), "export function middleware() {}\n");
    const removed = await pruneCopy({ root: ws.root, dest: ws.dest, files: ["proxy.ts", "tsconfig.json"] });
    assert.deepEqual(removed, ["proxy.ts"]);
    assert.equal(existsSync(join(ws.dest, "proxy.ts")), false);
  } finally { await ws.done(); }
});

test("a prune never removes the copy's environment or walks node_modules", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.dest, ".env.local"), "POSTGRES_URL=\n");
    await mkdir(join(ws.dest, "node_modules/pkg"), { recursive: true });
    await writeFile(join(ws.dest, "node_modules/pkg/x.js"), "throw 1;\n");
    const removed = await pruneCopy({ root: ws.root, dest: ws.dest, dirs: ["node_modules"], files: [".env.local"] });
    assert.deepEqual(removed, [], "a skipped path is not a stale path");
    assert.equal(existsSync(join(ws.dest, ".env.local")), true, "the copy still points at nothing");
    assert.equal(existsSync(join(ws.dest, "node_modules/pkg/x.js")), true, "the linked tree is left alone");
  } finally { await ws.done(); }
});

test("a stale path that cannot be unlinked is not reported as pruned", async () => {
  const ws = await workspace();
  try {
    /* A directory sitting where a file used to be: `unlink` fails on every
       platform (EISDIR / EPERM), which is the same branch a locked file takes on
       Windows. The report is what a caller logs as a prune, so a failed removal
       must not appear in it. */
    await mkdir(join(ws.dest, "next.config.mjs"), { recursive: true });
    const removed = await pruneCopy({ root: ws.root, dest: ws.dest, files: ["next.config.mjs"] });
    assert.deepEqual(removed, [], "a failed unlink is not a prune");
    assert.equal(existsSync(join(ws.dest, "next.config.mjs")), true, "and the path is still there");
  } finally { await ws.done(); }
});

test("pruning the last file of a directory leaves the mirrored directory itself", async () => {
  const ws = await workspace();
  try {
    await mkdir(join(ws.dest, "lib/gone"), { recursive: true });
    await writeFile(join(ws.dest, "lib/gone/only.ts"), "export {};\n");
    await pruneCopy({ root: ws.root, dest: ws.dest, dirs: ["lib"] });
    assert.equal(existsSync(join(ws.dest, "lib/gone")), false, "the emptied subdirectory goes");
    assert.equal(existsSync(join(ws.dest, "lib")), true, "the mirrored directory stays for the next copy");
  } finally { await ws.done(); }
});

test("the default skip list protects the environment and the database directory", () => {
  for (const name of [".env.local", ".env", ".pglite-dev", "node_modules", "test-data"]) {
    assert.ok(DEFAULT_SKIP.includes(name), name + " must be skipped by default");
  }
});

/* `close()` returns a promise because the spec deletes its two temporary
   directories straight after it: a copy still in flight then failed an unrelated
   test with ENOENT when the machine was busy. Nothing asserted that, so the
   `await` inside `close()` could go and every test would still pass. */
test("close waits for a copy that is already running", async () => {
  const ws = await workspace();
  let w = null;
  try {
    /* Large enough that the copy is still running when `close()` is called: a
       small file can land inside the few synchronous lines below, and then this
       test would prove nothing. */
    const source = join(ws.root, "lib/big.txt");
    const bytes = 4 * 1024 * 1024;
    await writeFile(source, "x".repeat(bytes));
    const seen = [];
    w = createSourceWatcher({
      root: ws.root,
      dest: ws.dest,
      dirs: ["lib"],
      debounceMs: 10,
      onChange: (e) => seen.push(e),
    });
    await writeFile(source, "y".repeat(bytes));
    const inFlight = w.flush();
    const target = join(ws.dest, "lib/big.txt");
    assert.equal(existsSync(target), false, "the copy is still in flight when close is called");

    await w.close();
    assert.equal(seen.length, 1, "close waited, so the batch finished and reported");
    assert.equal((await readFile(target, "utf8")).length, bytes, "and the file landed in the copy");

    /* The delete below is the real ENOENT: it runs while nothing is copying. */
    await inFlight;
  } finally {
    await w?.close();
    await ws.done();
  }
});
