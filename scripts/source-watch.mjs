/* Keeps a copy directory in step with the working tree it was made from.

   Why this exists: `scripts/pglite-dev.mjs` serves the shop out of a copy
   (`.pglite-dev`), because Next refuses two dev servers in one directory and the
   copy needs its own `.env.local` with an empty POSTGRES_URL. A copy is a
   snapshot, so an edit to the real tree does not reach the running server, and
   the page goes on serving markup that no longer matches its source. Nothing
   says so. `npm run pg:sync` fixes it, but only if someone remembers — and a
   restart cannot stand in for it, because restarting re-seeds the in-memory
   database and throws away whatever was being tested.

   So the refresh is automatic while the server runs. This module holds that
   logic without starting anything, so it can be exercised directly: that it
   copies a changed file, that it never copies `.env.local`, that it asks for a
   rebuild only when a source of the generated files changed, and that a file the
   tree has deleted leaves the copy.

   Deliberately no dependency on Next, PGlite, or the prebuild script: the test
   drives this through its own two temporary directories. */

import { existsSync, watch } from "node:fs";
import { cp, lstat, mkdir, readdir, rm, rmdir, stat, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";

/* Never copied, whatever the caller passes in `dirs`. `.env.local` is first
   because copying the working tree's one into the copy — or the copy's empty one
   back out — is the only way this directory could stop being safe to run. */
export const DEFAULT_SKIP = [
  ".env.local",
  ".env",
  "node_modules",
  ".next",
  ".git",
  ".pglite-dev",
  "test-data",
];

function normalise(rel) {
  return String(rel).replace(/\\/g, "/");
}

function isSkipped(rel, skip) {
  if (rel.endsWith(".log")) return true;
  return skip.some((rule) => {
    if (typeof rule === "string") return rel === rule || rel.startsWith(rule + "/") || rel.includes("/" + rule + "/");
    return rule.test(rel);
  });
}

/* Copies one file into the copy, and says whether it did. A file the tree no
   longer has is handled by `removeOne`, not here. */
async function copyOne(root, dest, rel) {
  const from = resolve(root, rel);
  const to = resolve(dest, rel);
  const info = await stat(from).catch(() => null);
  if (!info || !info.isFile()) return false;
  await mkdir(dirname(to), { recursive: true });
  await cp(from, to, { force: true });
  return true;
}

/* `fs.watch` reports a delete and an editor's atomic save the same way: a
   `rename` event with the file briefly absent while it is rewritten through a
   temp file. Acting on the event would delete a live module from the copy, so
   the decision waits for the flush that follows the debounce — by then a save
   has its file back, and only a real deletion is still missing. */
async function removeOne(root, dest, rel) {
  if (existsSync(resolve(root, rel))) return false;
  const to = resolve(dest, rel);
  if (!existsSync(to)) return false;
  /* A deleted directory arrives as its own path on one platform and as each of its
     children on another. Removing the directory whole covers the first; the
     children's own events cover the second. */
  const info = await lstat(to).catch(() => null);
  if (info && info.isDirectory()) await rm(to, { recursive: true, force: true }).catch(() => {});
  else await unlink(to).catch(() => {});
  return !existsSync(to);
}

/* Every file under `directory`, as paths relative to it. Symlinks are never
   followed, which is what keeps the `node_modules` junction out of the walk. */
async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      for (const rel of await listFiles(resolve(directory, entry.name))) out.push(entry.name + "/" + rel);
    } else if (entry.isFile()) {
      out.push(entry.name);
    }
  }
  return out;
}

/* Removes directories a prune emptied, but never the mirrored ones themselves:
   the next start copies into them again. */
async function removeEmptyDirs(directory, isBase) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => null);
  if (!entries) return;
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      await removeEmptyDirs(resolve(directory, entry.name), false);
    }
  }
  const left = await readdir(directory).catch(() => null);
  if (isBase || !left || left.length) return;
  await rmdir(directory).catch(() => {});
}

/* Removes files from the copy that the working tree no longer has.

   Why: the copy is served by `next dev`, so a deleted route or middleware left
   behind is still read. That is not hypothetical — a stale `proxy.ts` kept the
   PGlite copy returning 500 for every page after the middleware was removed.
   The watcher settles a deletion it sees (`removeOne`), but it only sees paths an
   editor or a tool touched, and it never runs for `--sync` or for the copy a
   fresh start adopts. This is the full reconcile of the same rule, run at
   startup and by `--sync`, and the only path that also clears emptied
   directories.

   The skip list applies as it does to copying, `.env.local` included, so this
   can never remove the copy's environment or an in-copy database. Returns the
   paths removed, relative to the copy, for a caller to report. */
export async function pruneCopy(options) {
  const { root, dest, dirs = [], files = [], skip = DEFAULT_SKIP } = options;
  const removed = [];

  /* Only a path that is really gone is reported: a locked file on Windows fails
     to unlink, and a caller that logged the attempt as a prune would lie. */
  const drop = async (path) => {
    const target = resolve(dest, path);
    await unlink(target).catch(() => {});
    if (!existsSync(target)) removed.push(path);
  };

  for (const name of dirs) {
    const from = resolve(root, name);
    for (const rel of await listFiles(resolve(dest, name))) {
      const path = name + "/" + rel;
      if (isSkipped(path, skip)) continue;
      if (existsSync(resolve(from, rel))) continue;
      await drop(path);
    }
  }

  for (const name of files) {
    if (isSkipped(name, skip)) continue;
    if (existsSync(resolve(root, name)) || !existsSync(resolve(dest, name))) continue;
    await drop(name);
  }

  if (removed.length) {
    for (const name of dirs) await removeEmptyDirs(resolve(dest, name), true);
  }
  return removed;
}

/* Watches `dirs` under `root` and mirrors changed files into `dest`.

   Returns `{ close, flush }`. `flush` is exposed so a caller (or a test) can
   force the pending batch without waiting out the debounce. */
export function createSourceWatcher(options) {
  const {
    root,
    dest,
    dirs = [],
    skip = DEFAULT_SKIP,
    /* Paths whose change requires the generated CSS, client script and markup to
       be rebuilt in the copy. A plain source file only has to be copied. */
    needsBuild = [],
    debounceMs = 250,
    onChange = () => {},
  } = options;

  const pending = new Set();
  const watchers = [];
  let timer = null;
  let closed = false;
  let running = null;

  function schedule() {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, debounceMs);
  }

  async function flush() {
    /* A save during a copy would otherwise queue a second pass over the same
       files; one at a time is enough because the watcher will fire again. */
    if (running) return running;
    const paths = [...pending];
    pending.clear();
    if (!paths.length) return null;

    running = (async () => {
      let copied = 0;
      let build = false;
      const gone = [];
      /* A directory gained with its files in one batch arrives as the directory
         and every file under it, so a file can be named twice: once by `copyTree`
         and once by its own event. `done` makes each file copy once per batch. */
      const done = new Set();
      const note = (path) => {
        done.add(path);
        copied++;
        if (needsBuild.some((rule) => (rule instanceof RegExp ? rule.test(path) : path === rule))) build = true;
      };
      /* A directory the tree just gained arrives as its own path, never as its
         children, so it is mirrored by walking it. Deleting took the mirror image
         of this in `removeOne`; without it the copy lacks the subtree until a
         restart, and every page importing from it fails. */
      const copyTree = async (rel) => {
        const base = resolve(root, rel);
        for (const inner of await listFiles(base)) {
          const path = rel + "/" + inner;
          if (isSkipped(path, skip) || done.has(path)) continue;
          if (await copyOne(root, dest, path)) note(path);
        }
        /* The copy may already hold a directory of that name, holding modules the
           tree dropped while nothing was watching. The subtree is reconciled, not
           only added to, so the copy is not left with a shelf under the new name. */
        for (const inner of await listFiles(resolve(dest, rel))) {
          const path = rel + "/" + inner;
          if (isSkipped(path, skip)) continue;
          if (existsSync(resolve(base, inner))) continue;
          if (await removeOne(root, dest, path)) gone.push(path);
        }
      };
      for (const rel of paths) {
        if (isSkipped(rel, skip) || done.has(rel)) continue;
        if (needsBuild.some((rule) => (rule instanceof RegExp ? rule.test(rel) : rel === rule))) build = true;
        if (await copyOne(root, dest, rel)) {
          note(rel);
        } else if (await removeOne(root, dest, rel)) {
          gone.push(rel);
        } else {
          await copyTree(rel);
        }
      }
      const change = { copied, removedPaths: gone, paths, rebuild: build };
      onChange(change);
      return change;
    })();

    try {
      return await running;
    } finally {
      running = null;
      if (pending.size) schedule();
    }
  }

  for (const name of dirs) {
    let handle;
    try {
      handle = watch(resolve(root, name), { recursive: true }, (event, filename) => {
        if (!filename) return schedule();
        pending.add(name + "/" + normalise(filename));
        schedule();
      });
      handle.on("error", () => { /* a vanished directory stops the watch, not the server */ });
      watchers.push(handle);
    } catch {
      /* recursive watch is not available everywhere, and a missing directory is
         normal. Either way the caller keeps `--sync`. */
    }
  }

  return {
    /* Awaitable: a copy already running finishes first. The spec closes and then
       deletes its temporary directories, and deleting the source of a copy still
       in flight fails an unrelated test with ENOENT when the machine is busy. */
    async close() {
      closed = true;
      if (timer) clearTimeout(timer);
      for (const w of watchers) {
        try { w.close(); } catch { /* already gone */ }
      }
      if (running) { try { await running; } catch { /* the caller sees it in onChange */ } }
    },
    flush,
  };
}
