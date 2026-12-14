/* Starts the shop on in-memory PGlite, as its own directory copy, so it can run
   beside the normal `npm run dev` without touching the live database.

   Why a copy: Next refuses a second dev server in the same directory (it keeps a
   lock under .next/dev). A separate directory gets its own lock, its own .next,
   and — the point — its own environment, because .env.local is not copied.

   What it does:
     1. copies the source into .pglite-dev (node_modules is linked, not copied)
     2. writes a .env.local there with POSTGRES_URL empty, so lib/db.ts opens
        PGlite instead of Postgres
     3. optionally seeds it from a shop-copy.json made by make-test-db.mjs
     4. starts `next dev` on the port given

   Usage:
     node scripts/pglite-dev.mjs [--port 3999] [--seed test-data/shop-copy.json]
                                 [--fresh] [--keep]
*/
import { cp, mkdir, readFile, rm, symlink, writeFile, readdir, stat, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { buildApp, PREBUILD_INPUTS } from "./prebuild.mjs";
import { createSourceWatcher, pruneCopy } from "./source-watch.mjs";
import { busySentence, portIsFree } from "../e2e/port.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes("--" + name);
const opt = (name, fallback) => {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const port = opt("port", "3999");
const seed = opt("seed", "");
const dir = resolve(opt("dir", ".pglite-dev"));
const root = process.cwd();

/* Everything the app needs at runtime. Deliberately excludes .env.local: the
   whole point is a server that cannot reach the live database. */
const COPY = ["app", "assets", "components", "hooks", "lib", "migrations", "public", "scripts", "styles", "types", "webapp"];
const FILES = ["next.config.mjs", "package.json", "package-lock.json", "postcss.config.mjs", "tsconfig.json"];

/* `--sync` refreshes the copy from the working tree and stops there.

   Why it exists: this directory is a copy, so editing the real files does not
   reach the running server, and the alternative was starting a second instance
   on another port — a whole extra server to exercise one edit.

   What it will NOT touch: `.env.local`, because rewriting it is the one way this
   could ever point somewhere it should not.

   What it MAY reset, and you should know before using it: the in-memory database
   survives a recompile only because lib/db.ts now caches it on `globalThis`. It
   did not before: `next dev` re-evaluates lib/ on a server-side recompile, the
   module-level cache went with it, and the seed loaded again — so a sync touching
   lib/ quietly reset the shop to test-data/shop-copy.json. Any save made since
   startup was lost, with nothing said. Keep that cache if this script is edited.

   Changing only webapp/, styles/, or a .tsx component recompiles without
   re-running db.ts, so the data is untouched then. */
const syncOnly = flag("sync");

if (flag("fresh") && existsSync(dir)) {
  /* node_modules here is a junction to the real tree (see below). Remove the link
     itself before the recursive delete. Deleting a parent that contains a junction
     was tested and does not follow the link on this platform, but unlinking first
     costs nothing and removes the whole class of question. */
  const linked = resolve(dir, "node_modules");
  try { await unlink(linked); } catch { /* absent, or a real directory */ }
  await rm(dir, { recursive: true, force: true });
  console.log("removed the previous copy");
}

await mkdir(dir, { recursive: true });

for (const name of COPY) {
  const from = resolve(root, name);
  if (!existsSync(from)) continue;
  await cp(from, resolve(dir, name), { recursive: true, force: true });
  console.log("copied " + name + "/");
}
for (const name of FILES) {
  const from = resolve(root, name);
  if (!existsSync(from)) continue;
  await cp(from, resolve(dir, name), { force: true });
}

/* Drop what the tree no longer has. Copying only adds, so a deleted file stays in
   the copy and `next dev` keeps reading it — a removed `proxy.ts` left the copy
   answering 500 for every page. Done here as well as in the watcher, because a
   `--sync` and a fresh start have no watcher yet to see the deletion. */
const pruned = await pruneCopy({ root, dest: dir, dirs: COPY, files: FILES });
if (pruned.length) {
  console.log("pruned " + pruned.length + " file(s) the tree no longer has");
  for (const rel of pruned) console.log("  - " + rel + " removed from the copy");
}

/* node_modules is linked, not copied: it is hundreds of megabytes and nothing in
   it is written to. A junction on Windows, a symlink elsewhere. */
const modules = resolve(dir, "node_modules");
if (!existsSync(modules)) {
  try {
    await symlink(resolve(root, "node_modules"), modules, "junction");
    console.log("linked node_modules/");
  } catch (e) {
    console.warn("could not link node_modules (" + e.message + "); run npm install in " + dir);
  }
}

/* Regenerate the copy's own CSS, client script, and markup from the HTML that
   was just copied into it.

   This is the step that makes --sync trustworthy. `app/globals.css` and
   `public/kmlabs.js` are generated files, so copying them from the working tree
   copies whatever prebuild last produced there — which can be older than the
   `webapp/index.html` beside it. The copy would then serve a page that does not
   match its own source, and an edit would look applied when it was not.
   Regenerating here is cheap and removes the whole class of problem, sync or
   not, so it is not conditional. */
async function rebuildGenerated() {
  const here = process.cwd();
  try {
    process.chdir(dir);
    await buildApp();
  } finally {
    process.chdir(here);
  }
}
await rebuildGenerated();

/* The generated app files come from prebuild; copying the source is not enough.
   Skipped by --sync on purpose: overwriting .env.local on every code refresh is
   one more chance to point the wrong way, and its value never changes. */
if (!syncOnly) {
  await writeFile(resolve(dir, ".env.local"), [
    "# Generated by scripts/pglite-dev.mjs. An empty POSTGRES_URL is what selects",
    "# the in-memory PGlite path in lib/db.ts. Do not put a real URL here.",
    "POSTGRES_URL=",
    "POSTGRES_URL_NON_POOLING=",
    "# A local access code. It never leaves this directory.",
    "KMLABS_ACCESS_CODE=" + (process.env.KMLABS_TEST_CODE || "test"),
    /* Local stand-in for the EddyB role — same pattern as KMLABS → "test". */
    "EDDYB_ACCESS_CODE=" + (process.env.EDDYB_TEST_CODE || "admintest"),
    "",
  ].join("\n"), "utf8");
  console.log("wrote .env.local with POSTGRES_URL empty (PGlite)");
}

if (seed) {
  const from = resolve(root, seed);
  if (!existsSync(from)) {
    console.error("seed file not found: " + seed + "\nrun: node scripts/make-test-db.mjs " + seed);
    process.exit(1);
  }
  await mkdir(resolve(dir, "test-data"), { recursive: true });
  await cp(from, resolve(dir, "test-data", "shop-copy.json"), { force: true });
  console.log("seeded from " + seed);
}

if (syncOnly) {
  console.log("\nrefreshed " + dir + " from the working tree.");
  console.log("The server on :" + port + " reloads on its own; its data is untouched.");
  console.log("A running pg:dev now does this by itself as files change, so --sync is");
  console.log("only needed when no server is watching. A start or --sync also prunes");
  console.log("files the tree has deleted, which copying alone would leave behind.");
  process.exit(0);
}

/* Refuse a port that something already answers, on either family.

   Playwright's webServer declares the run ready when `http://localhost:PORT`
   answers, and it has no way to know who answered: a leftover server on the
   other family satisfied readiness once, and the run then sent the browser to a
   port whose owner had gone (`net::ERR_CONNECTION_REFUSED` at the first
   navigation). This server therefore never starts beside one that answers — the
   run fails here, with the reason, before Playwright can call anything ready. */
if (!(await portIsFree(Number(port)))) {
  console.error(
    "pglite-dev: " + (await busySentence(Number(port))) + " — that server would answer the " +
      "readiness check, not this one. Stop it first (netstat -ano | grep \":" + port + "\").",
  );
  process.exit(1);
}

console.log("\nstarting the shop on http://localhost:" + port);
console.log("  database : in-memory PGlite (nothing is written to the live shop)");
console.log("  directory: " + dir);
console.log(
    "  access   : " + (process.env.KMLABS_TEST_CODE || "test")
    + " (kmlabs) / " + (process.env.EDDYB_TEST_CODE || "admintest") + " (eddyb)",
  );
console.log("  data is lost when this process stops. --seed to reload a copy.\n");

/* Watch the working tree so an edit reaches the running server without anyone
   remembering `--sync`.

   Without this the copy is a snapshot: the real files change, the server keeps
   serving the old ones, and nothing says so. `--sync` fixes it only when someone
   remembers, and restarting cannot stand in for it — a restart re-seeds the
   in-memory database and throws away whatever was being tested. So the refresh
   is automatic while the server runs.

   What it copies and what it refuses to is in scripts/source-watch.mjs, tested
   in tests/source-watch.test.mjs. `.env.local` is never touched: rewriting it is
   the one way this directory could stop pointing at PGlite. */
const watcher = createSourceWatcher({
  root,
  dest: dir,
  /* The directories COPY mirrors. Root-level files are not followed; the ones
     that matter there (next.config.mjs, tsconfig.json) are read once at start. */
  dirs: COPY.filter((name) => name !== "public" && name !== "scripts"),
  /* A change to any prebuild input means the generated CSS, client script or markup
     in the copy is now stale, so it is rebuilt rather than only copied — the HTML
     and shadcn shell for CSS/markup; every module is copied into public/ and the
     client import block is regenerated. The list comes from prebuild itself: this
     one used to be a hand-kept copy and had already fallen behind by two modules.
     `assets/images/` is not a single input but a directory the build reads, so it
     keeps its own prefix rule. */
  needsBuild: [
    ...PREBUILD_INPUTS.map((p) => new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$")),
    /^assets\/images\//,
  ],
  debounceMs: 200,
  onChange: function (change) {
    for (const rel of change.removedPaths) console.log("  - " + rel + " removed from the copy");
    if (!change.copied && !change.rebuild) return;
    const touched = change.paths.length === 1 ? change.paths[0] : change.paths.length + " files";
    if (change.rebuild) {
      /* Rebuilding here rather than in the page keeps the browser's own reload
         honest: it picks up a client script that already matches the HTML. */
      rebuildGenerated()
        .then(() => console.log("  ↻ " + touched + " → rebuilt the copy"))
        .catch((e) => console.warn("  ! rebuild failed (" + e.message + "); run npm run pg:sync"));
    } else {
      console.log("  ↻ " + touched);
    }
  },
});
console.log("watching the working tree; edits reach this server without --sync.\n");

const child = spawn(
  process.execPath,
  [resolve(root, "node_modules/next/dist/bin/next"), "dev", "--port", port],
  { cwd: dir, stdio: "inherit", env: { ...process.env, POSTGRES_URL: "", POSTGRES_URL_NON_POOLING: "" } },
);

const stop = async () => {
  await watcher.close();
  child.kill();
  await new Promise((r) => setTimeout(r, 300));
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => { watcher.close(); process.exit(code ?? 0); });
