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
   copies a changed file, that it never copies `.env.local`, and that it asks for
   a rebuild only when a source of the generated files changed.

   Deliberately no dependency on Next, PGlite, or the prebuild script: the test
   drives this through its own two temporary directories. */

import { watch } from "node:fs";
import { cp, mkdir, stat } from "node:fs/promises";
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

/* Copies one file into the copy. A file that has been deleted in the working
   tree is left alone rather than removed: the copy is a running server, and
   deleting a module under it would break the page for no benefit. The next
   `--sync` or `--fresh` settles deletions. */
async function copyOne(root, dest, rel) {
  const from = resolve(root, rel);
  const to = resolve(dest, rel);
  const info = await stat(from).catch(() => null);
  if (!info || !info.isFile()) return false;
  await mkdir(dirname(to), { recursive: true });
  await cp(from, to, { force: true });
  return true;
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
      for (const rel of paths) {
        if (isSkipped(rel, skip)) continue;
        if (needsBuild.some((rule) => (rule instanceof RegExp ? rule.test(rel) : rel === rule))) build = true;
        if (await copyOne(root, dest, rel)) copied++;
      }
      onChange({ copied, paths, rebuild: build });
      return { copied, paths, rebuild: build };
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
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      for (const w of watchers) {
        try { w.close(); } catch { /* already gone */ }
      }
    },
    flush,
  };
}
