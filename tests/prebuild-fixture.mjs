/* A real prebuild in a throwaway tree.

   Why: `scripts/prebuild.mjs` writes into whatever directory it runs in. A test
   that builds "here" rewrites the working copy's `public/`, `app/globals.css` and
   `app/generated/markup.ts` while every other test file in the suite reads them
   (measured 2026-12-07: a run read a generated module as an empty string), and it
   left a bare `npm run test:unit` on a fresh clone dependent on `npm test` having
   prebuilt first, because the generated files are gitignored. Both problems are
   one: a test must neither need nor disturb generated files in the tree it runs
   from.

   The inputs come from `PREBUILD_INPUTS`, so a module added to the build is copied
   here without a second list to keep in step. */

import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PREBUILD_INPUTS } from "../scripts/prebuild.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/* Every input the build reads, at the path it reads it from. The cleanup rides on
   the test context, so a failing test still removes the tree. */
export function tempBuildTree(t) {
  const dir = mkdtempSync(join(tmpdir(), "km-prebuild-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const rel of [...PREBUILD_INPUTS, "assets/images/logo.png"]) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    cpSync(join(ROOT, rel), join(dir, rel));
  }
  return dir;
}

/* The real script, with that tree as its working directory. VERCEL is cleared so
   the deploy guard does not demand a database a local build never has. */
export function runPrebuild(dir) {
  return spawnSync(process.execPath, [join(ROOT, "scripts/prebuild.mjs")], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, VERCEL: "" },
  });
}
