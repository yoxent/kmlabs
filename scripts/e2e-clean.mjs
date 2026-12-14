/* Sweep the throwaway copies browser runs leave behind.

   `npm run e2e` makes one `.pglite-e2e/` and reuses it: `e2e/global-setup.mjs`
   compiles every route in that copy before the first test, so keeping it is the
   point. A second run on this tree sets `KMLABS_E2E_DIR` (README "Browser tests")
   so it does not share that copy, and `scripts/e2e.mjs` then keeps that run's
   artifacts under the same name (`${KMLABS_E2E_DIR}-results`, `-report`). Nothing
   removes those copies: one evening of lettered runs left 65 directories and
   9.25 GB here on 2026-12-13.

   This is that removal as a command rather than a hand-typed `Remove-Item`,
   because two things about a copy make the hand-typed version wrong:

     1. A copy belonging to a *running* run has a `pglite-dev` and a `next dev`
        inside it, and deleting it kills that suite in a way that reads as a
        product bug. The refusal uses `runningPgliteServers()` — the same list
        `npm run pg:list` prints and `npm run pg:kill -- all` acts on — so what is
        refused here is exactly what is running.
     2. A copy carries a `node_modules` junction to the real tree
        (`scripts/pglite-dev.mjs` links it). Deleting a directory *around* a link
        was tested safe on this platform, and the link is unlinked first anyway:
        that is the shape `.cursor/hooks/guard-junction-delete.mjs` exists to stop
        a person doing by hand.

   What it will not touch: `.pglite-dev/` (the sandbox `pg:dev` serves from, seeded
   from the real book's copy — same prefix for four characters, so the name test
   is a prefix-plus-hyphen rather than a glob), `node_modules/`, `test-results/`
   (the wrapper already clears that on a green run), and the default `.pglite-e2e/`
   without `--all` — that one is the warm copy the next suite starts from.

   Usage:
     npm run e2e:clean            # every per-run copy and its artifacts
     npm run e2e:clean -- --all   # and the default `.pglite-e2e/` as well
     npm run e2e:clean -- --dry   # print the plan, remove nothing
*/
import { existsSync, readdirSync, statSync } from "node:fs";
import { lstat, unlink, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runningPgliteServers } from "./pg-list.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/* The default copy, and the stem every per-run copy shares. */
export const DEFAULT_DIR = ".pglite-e2e";
/* `scripts/e2e.mjs` keys a per-run copy's artifacts off the copy's own name. */
const ARTIFACT_SUFFIXES = ["-results", "-report"];

export function kindOf(name) {
  return ARTIFACT_SUFFIXES.some((suffix) => name.endsWith(suffix)) ? "artifacts" : "copy";
}

/* The busy map is keyed by the copy's own name (case-folded), not by `resolve` of
   the absolute path `runningPgliteServers()` returns. On a POSIX host, `resolve`
   of a Windows-spelled `dir` (`E:\…\.pglite-e2e-ab`) does not land on
   `resolve(ROOT, ".pglite-e2e-ab")` — backslash is not a separator there — so a
   full-path compare deleted a live copy on Linux CI while the same fixture
   passed on Windows (owner, 2026-12-14). Entries are only root children, so the
   basename is enough; slashes are normalised first so either spelling yields the
   same leaf. */
export function copyKey(nameOrPath) {
  const leaf = basename(String(nameOrPath || "").replace(/\\/g, "/"));
  return leaf.toLowerCase();
}

/* Pure: the directory listing in, the plan out. Exported so the rule is tested
   without a filesystem and without starting anything.

   `servers` is what `runningPgliteServers()` returned. A run writes its copy and
   its artifacts at the same time, so both of that run's directories are kept:
   deleting the trace of a failing test while Playwright is still filling it in is
   the same mistake as deleting the copy under the server. */
export function cleanPlan({ entries, servers = [], all = false }) {
  const busy = new Map();
  for (const server of servers) {
    const why = `in use by the run on :${server.port}`;
    const key = copyKey(server.dir);
    if (!key) continue;
    busy.set(key, why);
    busy.set(copyKey(key + "-results"), why);
  }

  const remove = [];
  const keep = [];
  for (const entry of entries) {
    /* Only real directories. A junction with one of these names would have to be
       deleted as the link itself, which is the one shape this platform has not
       ruled out, and no copy is a link: `pglite-dev` creates a directory. */
    if (!entry.isDirectory || entry.isSymbolicLink) continue;
    /* `.pglite-e2e` itself, or `.pglite-e2e-<something>`. A bare prefix test would
       also match `.pglite-e2eXYZ`, and a wider one (`.pglite*`) would reach the
       sandbox `.pglite-dev/`. */
    const named = entry.name === DEFAULT_DIR || entry.name.startsWith(DEFAULT_DIR + "-");
    if (!named) continue;

    const dir = resolve(ROOT, entry.name);
    const why = busy.get(copyKey(entry.name));
    if (why) {
      keep.push({ name: entry.name, dir, why });
      continue;
    }
    if (entry.name === DEFAULT_DIR && !all) {
      keep.push({ name: entry.name, dir, why: "the default copy; --all removes it" });
      continue;
    }
    remove.push({ name: entry.name, dir, kind: kindOf(entry.name) });
  }
  return { remove, keep };
}

/* lstat, and a link is never walked or counted: a copy's `node_modules` is a
   junction to the real tree, so following it would report the tree's size and
   spend minutes doing it. Sync on purpose — this is a one-shot CLI and the walk
   covers hundreds of thousands of files in a copy with a Next build in it. */
export function measure(dir) {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let children;
    try {
      children = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children) {
      if (child.isSymbolicLink()) continue;
      const full = join(current, child.name);
      if (child.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!child.isFile()) continue;
      try {
        total += statSync(full).size;
      } catch {
        /* Vanished or locked: it contributes what it contributes. */
      }
    }
  }
  return total;
}

export function bytesLabel(bytes) {
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(2) + " GB";
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toFixed(1) + " MB";
  return Math.round(bytes / 1024) + " KB";
}

/* A copy's `node_modules` is unlinked before the recursive delete. Node's `rm`
   removes a junction as a link rather than walking it, and so does
   `Remove-Item -Recurse` (tested 2026-12-05, `file-safety.mdc`), but the
   recursive form aimed at the link itself is the shape nobody ruled out, and
   `scripts/pglite-dev.mjs --fresh` unlinks for the same reason. */
export async function removeCopy(dir) {
  const linked = join(dir, "node_modules");
  try {
    if ((await lstat(linked)).isSymbolicLink()) await unlink(linked);
  } catch {
    /* Absent, or a real directory: nothing to unlink. */
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

function pad(text, width) {
  return text + " ".repeat(Math.max(0, width - text.length));
}

async function main(argv) {
  const args = argv.slice(2);
  const unknown = args.filter((arg) => arg !== "--all" && arg !== "--dry");
  if (unknown.length) {
    console.error(`e2e:clean: unknown argument ${unknown.join(" ")}`);
    console.error("  use --all (also remove the default .pglite-e2e/) or --dry (print only).");
    process.exit(2);
  }
  const all = args.includes("--all");
  const dry = args.includes("--dry");

  /* A copy a live run holds must not be deleted, so a list that could not be
     read is a stop rather than a guess. This is the one failure with no safe
     default: the wrong answer deletes a copy mid-suite. */
  let servers;
  try {
    servers = await runningPgliteServers();
  } catch (e) {
    console.error(`e2e:clean: could not list the running shops (${e.message}), so nothing was removed.`);
    console.error("  A live run's copy must not be deleted. Check `npm run pg:list`, then try again.");
    process.exit(1);
  }

  /* Only direct children of the repo root, by name. No path from the command
     line is ever turned into a delete target, which is what keeps a typo from
     reaching the tree. */
  const entries = readdirSync(ROOT, { withFileTypes: true }).map((entry) => ({
    name: entry.name,
    isDirectory: entry.isDirectory(),
    isSymbolicLink: entry.isSymbolicLink(),
  }));

  const { remove, keep } = cleanPlan({ entries, servers, all });
  const width = Math.max(0, ...[...remove, ...keep].map((item) => item.name.length));
  const sizes = new Map([...remove, ...keep].map((item) => [item.name, measure(item.dir)]));

  for (const item of keep) {
    console.log(`  keep    ${pad(item.name, width)}  ${pad(bytesLabel(sizes.get(item.name)), 9)}  ${item.why}`);
  }
  for (const item of remove) {
    console.log(`  remove  ${pad(item.name, width)}  ${pad(bytesLabel(sizes.get(item.name)), 9)}  ${item.kind}`);
  }

  if (remove.length === 0) {
    console.log("e2e:clean: nothing to remove");
    return;
  }

  const reclaim = remove.reduce((sum, item) => sum + sizes.get(item.name), 0);
  if (dry) {
    console.log(`e2e:clean: would remove ${remove.length} director${remove.length === 1 ? "y" : "ies"} (${bytesLabel(reclaim)})`);
    return;
  }

  const failed = [];
  for (const item of remove) {
    try {
      await removeCopy(item.dir);
    } catch (e) {
      /* Windows can hold a trace open for a moment after the runner exits. One
         directory that would not go is reported and the rest still go. */
      failed.push(`${item.name}: ${e.message}`);
    }
  }

  const done = remove.length - failed.length;
  console.log(`e2e:clean: removed ${done} of ${remove.length} (${bytesLabel(reclaim)})`);
  if (failed.length) {
    console.error("e2e:clean: could not remove:");
    for (const line of failed) console.error("  " + line);
    process.exit(1);
  }
}

function invokedDirectly() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  /* `existsSync` is imported for the guard below rather than left to fail late:
     running this from somewhere that is not the repo root would otherwise plan
     against an empty listing and report success. */
  if (!existsSync(join(ROOT, "package.json"))) {
    console.error(`e2e:clean: ${ROOT} does not look like the repo root, so nothing was removed.`);
    process.exit(1);
  }
  await main(process.argv);
}
