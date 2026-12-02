/* Starts the shop, and keeps the generated files in step while it runs.

   Why this exists: `npm run dev` used to be `prebuild && next dev`. Prebuild runs
   once, at startup, and produces `app/generated/markup.ts`, `app/globals.css` and
   `public/kmlabs.js` from `webapp/index.html`, `styles/shadcn.css`,
   `lib/shop-model.mjs`, `lib/dom.mjs`, and `lib/section-path.mjs`. Edit any of those
   while the server is running and nothing regenerates: Next goes on serving markup that
   no longer matches its source, and nothing says so.

   The copy server has solved this for itself since `source-watch.mjs` was added —
   but the server a person actually develops against did not, which is the wrong way
   round.

   Prebuild takes about 70ms, so keeping it on a watcher costs nothing. The watch is
   limited to those four inputs rather than the whole tree: watching everything would
   re-run it on every save of every file for no benefit, and would pick up the very
   files it writes.

   Shell `&` was not an option: npm runs scripts through cmd.exe on Windows, where
   that syntax does not exist. Spawning two children here works everywhere and
   lets a failure in either stop the session. */

import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { PREBUILD_INPUTS } from "./prebuild.mjs";

const root = process.cwd();
const passthrough = process.argv.slice(2);

/* Was a hand-kept list here, duplicated in `scripts/pglite-dev.mjs`. Neither copy
   was updated when a domain module landed, so the dev copy served a client
   importing `domain-status.mjs` and `domain-line-fields.mjs` from a `public/`
   that never received them: every page died on a module 404. The list lives in
   `prebuild.mjs` now, beside the code that consumes it. */

/* Prebuild in watch mode. `--watch` runs the script once before it starts
   watching, so the first build happens here rather than in a separate call.

   stdout is piped rather than inherited so this process can see the "prebuild: ok"
   that means the generated files exist. With `inherit`, `watcher.stdout` is null
   and there is nothing to listen to — the first version of this file waited forever
   for a signal it had thrown away. The output is forwarded by hand to keep it
   visible. */
const watcher = spawn(
  process.execPath,
  [
    "--watch",
    ...PREBUILD_INPUTS.map((p) => `--watch-path=${p}`),
    "scripts/prebuild.mjs",
  ],
  { cwd: root, stdio: ["ignore", "pipe", "inherit"] },
);

/* Next, started only once prebuild has produced the generated files. Without this
   wait, Next can read `app/generated/markup.ts` before it exists and fail with a
   module-not-found that looks like a broken import. */
const firstBuild = new Promise((resolveFirst) => {
  let seen = false;
  watcher.on("exit", () => resolveFirst(seen));
  /* Prebuild prints "prebuild: ok" when it has written everything. Watching stdout
     is the only signal it offers, so it is the one used. Every chunk is forwarded
     so the build stays visible. */
  watcher.stdout.on("data", (buf) => {
    process.stdout.write(buf);
    if (!seen && /prebuild: ok/.test(buf.toString())) {
      seen = true;
      resolveFirst(true);
    }
  });
});

const built = await firstBuild;
if (!built) {
  console.error("\nprebuild did not complete, so the shop was not started.\n");
  process.exit(1);
}

const next = spawn(
  process.execPath,
  [resolve(root, "node_modules/next/dist/bin/next"), "dev", ...passthrough],
  { cwd: root, stdio: "inherit" },
);

/* Ctrl-C should stop both children, not just Next. Without this the watcher keeps
   the terminal alive after the server looks gone. */
let stopping = false;
const stop = (signal) => {
  if (stopping) return;
  stopping = true;
  for (const child of [next, watcher]) {
    if (child && !child.killed) {
      try { child.kill(signal); } catch { /* already gone */ }
    }
  }
};
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

next.on("exit", (code) => {
  stop("SIGTERM");
  process.exit(code == null ? 0 : code);
});
watcher.on("exit", (code) => {
  /* The watcher stopping while Next runs means regeneration is dead: the app would
     silently go stale. Say so instead of serving markup nobody can trust. */
  if (!stopping) {
    console.error("\nthe generated-file watcher stopped; edits to the markup would not reach the app.\n");
    stop("SIGTERM");
    process.exit(code == null ? 1 : code);
  }
});
