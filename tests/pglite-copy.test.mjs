import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* A pg:dev copy is built from an explicit list, and anything outside that list is
   simply not there. That bit us: `tsconfig.json` includes `types/react-dom.d.ts`,
   the copy did not carry `types/`, and a `next build` run inside a copy died on
   `TS7016: Could not find a declaration file for module 'react-dom'` — a failure
   with no obvious link to the copy list.

   So: every literal path tsconfig pulls in has to be reachable in the copy,
   either because its top directory is mirrored or because the file is copied by
   name. Glob includes are not checked here — they describe the tree, not a file
   a copy could be missing. Errors are read from the source rather than the
   module, because importing `scripts/pglite-dev.mjs` would start a server. */

const include = JSON.parse(await readFile("tsconfig.json", "utf8")).include ?? [];
const source = await readFile("scripts/pglite-dev.mjs", "utf8");

function declared(name) {
  const match = source.match(new RegExp("^const " + name + " = \\[([^\\]]*)\\]", "m"));
  assert.ok(match, name + " is not declared in scripts/pglite-dev.mjs");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

const copy = declared("COPY");
const files = declared("FILES");

/* Next writes this into whatever directory it runs in; a copy gets its own. The
   `.next/...` includes hold a glob, so the glob filter drops them first. */
const GENERATED = [/^next-env\.d\.ts$/];

test("every literal path tsconfig includes is inside the pglite-dev copy", () => {
  const literal = include.filter((path) => !path.includes("*") && !GENERATED.some((rule) => rule.test(path)));
  assert.ok(literal.length > 0, "tsconfig includes at least one literal path");
  assert.ok(literal.includes("types/react-dom.d.ts"), "the shim this test exists for is still included");

  const missing = literal.filter((path) => !files.includes(path) && !copy.includes(path.split("/")[0]));
  assert.deepEqual(
    missing,
    [],
    "these tsconfig includes are not copied into a pg:dev copy, so a build there cannot resolve them:\n"
      + missing.map((path) => "  " + path).join("\n")
      + "\nAdd the top-level directory to COPY in scripts/pglite-dev.mjs.",
  );
});
