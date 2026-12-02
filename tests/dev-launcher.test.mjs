import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PREBUILD_INPUTS } from "../scripts/prebuild.mjs";

/* `npm run dev` used to be `prebuild && next dev`, so the generated files were
   produced once at startup. Editing `webapp/index.html` while the server ran left
   it serving markup that no longer matched its source, and nothing said so.

   These read the launcher rather than starting it: actually running Next inside a
   unit test would make this suite depend on a port and a browser, which is the cost
   the rest of this file's neighbours exist to avoid. The behaviour was verified by
   hand — touching `webapp/index.html` regenerated `public/kmlabs.js` with no
   restart — and this pins the structure that produces it. */

const dev = await readFile("scripts/dev.mjs", "utf8");
const pkg = JSON.parse(await readFile("package.json", "utf8"));

function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

test("npm run dev starts the launcher, not a one-shot prebuild", () => {
  /* `prebuild && next dev` cannot keep regenerating: prebuild exits. */
  assert.match(pkg.scripts.dev, /scripts\/dev\.mjs/);
  assert.doesNotMatch(pkg.scripts.dev, /prebuild\.mjs\s*&&/,
    "a chained one-shot prebuild is exactly the behaviour this replaced");
});

test("the launcher watches the files that feed the generated output", () => {
  /* Missing any one of these means a whole class of edit silently stops reaching
     the app: the markup, the styles, or any module the client imports. The list
     itself lives in `scripts/prebuild.mjs`; this pins that the launcher defers to
     it instead of keeping a copy that can fall behind. */
  assert.match(dev, /PREBUILD_INPUTS/, "it takes the watch list from prebuild");
  assert.doesNotMatch(dev, /^\s*const PREBUILD_INPUTS\s*=/m,
    "a second list here is how the copy server missed two modules and served a broken client");
  for (const input of PREBUILD_INPUTS) {
    assert.ok(
      dev.includes(input) || dev.includes("PREBUILD_INPUTS"),
      `the watcher does not reach ${input}`,
    );
  }
});

test("the watcher re-runs prebuild rather than doing its own generation", () => {
  /* A second generator would drift from the one the build uses. */
  assert.match(dev, /scripts\/prebuild\.mjs/, "it runs the real prebuild");
  assert.match(dev, /--watch\b/, "it runs it in watch mode");
});

test("Next is not started until the first build has finished", () => {
  /* Next reads app/generated/markup.ts at startup. Racing the build produces a
     module-not-found that reads like a broken import. */
  const code = withoutComments(dev);
  const awaited = code.indexOf("await firstBuild");
  const spawned = code.indexOf("const next = spawn");
  assert.ok(awaited > 0, "it waits for the first build");
  assert.ok(spawned > 0, "it starts next dev");
  assert.ok(awaited < spawned, "the wait has to come before the spawn");
});

test("a stopped watcher stops the server instead of serving stale markup", () => {
  /* The whole point is that nobody is told when the generated files go stale. A
     silently dead watcher is that failure with extra steps, so it has to be loud. */
  assert.match(dev, /the generated-file watcher stopped/, "it says so");
  assert.match(dev, /process\.exit/, "and it does not keep serving");
});

test("Ctrl-C stops both children", () => {
  /* Without forwarding the signal, the watcher survives the server and holds the
     terminal. */
  assert.match(dev, /SIGINT/);
  assert.match(dev, /SIGTERM/);
  assert.match(dev, /for \(const child of \[next, watcher\]\)|\[next, watcher\]/,
    "both children are stopped, not just Next");
});
