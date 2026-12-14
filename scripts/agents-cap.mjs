/* Lower the AGENTS.md cap to the file's current size.

   A ratchet, not a setter: it can only move the number DOWN. If the file is over the
   cap this refuses and says to cut bytes first, so the cap can never be raised to
   fit growth — which is what a cap set above the file quietly does.

   Usage: npm run agents:cap   (after a change that shrank the file) */

import { readFile, writeFile } from "node:fs/promises";
import { AGENTS_CAP } from "../lib/agents-size-cap.mjs";

const CAP_FILE = "lib/agents-size-cap.mjs";
const AGENTS = "AGENTS.md";

const text = await readFile(AGENTS, "utf8");
const bytes = Buffer.byteLength(text, "utf8");

if (bytes > AGENTS_CAP) {
  console.error(
    `AGENTS.md is ${bytes} bytes, ${bytes - AGENTS_CAP} over the ${AGENTS_CAP}-byte cap.\n`
    + "This script only lowers the cap. Cut bytes first — relocate detail to `docs/`\n"
    + "and leave a one-line rule plus a pointer (see `docs/shop-internals.md`).",
  );
  process.exit(1);
}

if (bytes === AGENTS_CAP) {
  console.log(`AGENTS.md is already at the ${AGENTS_CAP}-byte cap; nothing to do.`);
  process.exit(0);
}

const source = await readFile(CAP_FILE, "utf8");
const next = source.replace(/^export const AGENTS_CAP = \d+;$/m, `export const AGENTS_CAP = ${bytes};`);
if (next === source) {
  console.error(`could not find the AGENTS_CAP line in ${CAP_FILE}`);
  process.exit(1);
}

await writeFile(CAP_FILE, next, "utf8");
console.log(`AGENTS.md cap ratcheted ${AGENTS_CAP} -> ${bytes} (${bytes - AGENTS_CAP} B).`);
