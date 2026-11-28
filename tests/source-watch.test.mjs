import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSourceWatcher, DEFAULT_SKIP } from "../scripts/source-watch.mjs";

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
  try {
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 1;\n");
    const seen = [];
    const w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10, onChange: (e) => seen.push(e) });
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 2;\n");
    await w.flush();
    const copied = await readFile(join(ws.dest, "lib/state.ts"), "utf8");
    assert.match(copied, /a = 2/, "the copy has the new contents");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].copied, 1);
    w.close();
  } finally { await ws.done(); }
});

test("the copy's environment file is never overwritten", async () => {
  const ws = await workspace();
  try {
    /* The working tree holds the live database URL; the copy holds an empty one. */
    await writeFile(join(ws.root, ".env.local"), "POSTGRES_URL=postgres://live\n");
    await writeFile(join(ws.dest, ".env.local"), "POSTGRES_URL=\n");
    const w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: [".", "lib"], debounceMs: 10 });
    await w.flush();
    const inCopy = await readFile(join(ws.dest, ".env.local"), "utf8");
    assert.equal(inCopy, "POSTGRES_URL=\n", "the copy still points at nothing");
    w.close();
  } finally { await ws.done(); }
});

test("a skip rule covers a file inside a skipped directory", async () => {
  const ws = await workspace();
  try {
    await mkdir(join(ws.root, "node_modules"), { recursive: true });
    await writeFile(join(ws.root, "node_modules/x.js"), "throw 1;\n");
    const w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: [".", "lib"], debounceMs: 10 });
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "node_modules/x.js")), false);
    w.close();
  } finally { await ws.done(); }
});

test("log files are not copied", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.root, "lib/dev.log"), "noise\n");
    const w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/dev.log")), false);
    w.close();
  } finally { await ws.done(); }
});

test("a generated-file source asks for a rebuild", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.root, "lib/shop-model.mjs"), "export const m = 1;\n");
    const events = [];
    const w = createSourceWatcher({
      root: ws.root, dest: ws.dest, dirs: ["lib"],
      needsBuild: [/^lib\/shop-model\.mjs$/, /^webapp\/index\.html$/],
      debounceMs: 10, onChange: (e) => events.push(e),
    });
    await writeFile(join(ws.root, "lib/shop-model.mjs"), "export const m = 2;\n");
    await w.flush();
    assert.equal(events[0].rebuild, true, "the injected model changed, so the copy needs rebuilding");
    w.close();
  } finally { await ws.done(); }
});

test("an ordinary source file does not ask for a rebuild", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 1;\n");
    const events = [];
    const w = createSourceWatcher({
      root: ws.root, dest: ws.dest, dirs: ["lib"],
      needsBuild: [/^lib\/shop-model\.mjs$/],
      debounceMs: 10, onChange: (e) => events.push(e),
    });
    await writeFile(join(ws.root, "lib/state.ts"), "export const a = 2;\n");
    await w.flush();
    assert.equal(events[0].rebuild, false, "a plain component edit only needs copying");
    w.close();
  } finally { await ws.done(); }
});

test("a deleted source file is left alone rather than removing it under the server", async () => {
  const ws = await workspace();
  try {
    await writeFile(join(ws.dest, "lib/gone.ts"), "export const x = 1;\n");
    const w = createSourceWatcher({ root: ws.root, dest: ws.dest, dirs: ["lib"], debounceMs: 10 });
    await w.flush();
    assert.equal(existsSync(join(ws.dest, "lib/gone.ts")), true, "still there; --fresh settles deletions");
    w.close();
  } finally { await ws.done(); }
});

test("the default skip list protects the environment and the database directory", () => {
  for (const name of [".env.local", ".env", ".pglite-dev", "node_modules", "test-data"]) {
    assert.ok(DEFAULT_SKIP.includes(name), name + " must be skipped by default");
  }
});
