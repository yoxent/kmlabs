/* Runs Playwright specs on a throwaway copy of the shop, then deletes the copy.

     npm run e2e:copy -- e2e/inventory.spec.mjs
     npm run e2e:copy -- e2e/inventory.spec.mjs --port 3985
     npm run e2e:copy -- --keep e2e/inventory.spec.mjs -g "receive"

   Why it exists: several sessions and worktrees run at once, and Playwright's
   `reuseExistingServer` attaches to whatever already answers the port, so two runs
   on one port silently test one session's spec against another's data. This picks a
   port nobody is listening on (3980-3997, or --port), gives the run a directory of
   its own (`.pglite-e2e-<port>`), runs the specs, and removes the directory after.

   The copy is in-memory PGlite seeded from test-data/shop-copy.json (see
   playwright.config.mjs), so nothing it writes outlives it and nothing reads
   .env.local. Everything after the options goes to `playwright test` unchanged.

   Options (before or among the spec paths):
     --port N   use this port instead of the first free one (not 3998 or 3999:
                3999 is the hand-run `npm run pg:dev`, 3998 the single-run default)
     --keep     leave `.pglite-e2e-<port>` behind to inspect it */

import { existsSync } from "node:fs";
import { rm, unlink } from "node:fs/promises";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const PORT_FIRST = 3980;
export const PORT_LAST = 3997;
const RESERVED = new Set([3998, 3999]);
const DIR_PREFIX = ".pglite-e2e-";

export function parseArgs(argv) {
  const out = { port: null, keep: false, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--keep") out.keep = true;
    else if (a === "--port") out.port = argv[++i];
    else if (a.startsWith("--port=")) out.port = a.slice("--port=".length);
    else out.rest.push(a);
  }
  if (out.port !== null) {
    const n = Number(out.port);
    if (!Number.isInteger(n) || n < 1024 || n > 65535) {
      throw new Error(`--port must be a whole number from 1024 to 65535, got "${out.port}"`);
    }
    if (RESERVED.has(n)) {
      throw new Error(`port ${n} is reserved (3999 is the hand-run pg:dev, 3998 the single-run default)`);
    }
    out.port = n;
  }
  return out;
}

/* The directory is derived from the port and nothing else, so it can only ever be
   one of ours; cleanup refuses anything that is not under it. */
export function copyDirFor(port) {
  if (!Number.isInteger(port)) throw new Error("copyDirFor needs a whole-number port");
  return DIR_PREFIX + port;
}

export function isFree(port) {
  return new Promise((done) => {
    const probe = createServer();
    probe.once("error", () => done(false));
    probe.once("listening", () => probe.close(() => done(true)));
    probe.listen(port);
  });
}

export async function pickPort(first = PORT_FIRST, last = PORT_LAST, free = isFree) {
  for (let p = first; p <= last; p++) {
    if (await free(p)) return p;
  }
  throw new Error(`no free port in ${first}-${last}; stop an old run or pass --port`);
}

async function removeCopy(dir) {
  const abs = resolve(dir);
  const name = abs.split(sep).pop();
  if (!name.startsWith(DIR_PREFIX) || resolve(abs, "..") !== resolve(".")) {
    throw new Error("refusing to delete " + abs);
  }
  if (!existsSync(abs)) return;
  /* node_modules in the copy is a junction to the real tree; unlink it before the
     recursive delete (same order as pglite-dev --fresh). */
  try { await unlink(resolve(abs, "node_modules")); } catch { /* absent or a real dir */ }
  await rm(abs, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const port = opts.port ?? (await pickPort());
  if (opts.port !== null && !(await isFree(port))) {
    throw new Error(`port ${port} is busy; pick another or leave --port off`);
  }
  const dir = copyDirFor(port);
  const cli = resolve("node_modules/@playwright/test/cli.js");
  if (!existsSync(cli)) throw new Error("Playwright is not installed here (npm install)");

  console.log(`e2e copy: port ${port}, directory ${dir}${opts.keep ? " (kept after)" : " (deleted after)"}`);
  const child = spawn(process.execPath, [cli, "test", ...opts.rest], {
    stdio: "inherit",
    env: { ...process.env, KMLABS_E2E_PORT: String(port), KMLABS_E2E_DIR: dir },
  });

  const stop = () => child.kill();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const code = await new Promise((done) => child.on("exit", (c) => done(c ?? 1)));

  if (!opts.keep) {
    try {
      await removeCopy(dir);
      console.log(`removed ${dir}`);
    } catch (e) {
      console.warn(`could not remove ${dir} (${e.message}); delete it once the server has stopped`);
    }
  }
  process.exit(code);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error("e2e:copy: " + e.message);
    process.exit(2);
  });
}
