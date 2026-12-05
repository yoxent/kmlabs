import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/* A `!` escape on a utility means "beat the shop sheet". Once the shop sheet is
   in @layer components, a plain utility already beats it, so an escape left
   behind is either dead weight or — worse — a rule now beating a utility that
   should have won. This guard makes the removal stick.

   Scanned in class strings only, so `!==`, `!x` and `!!` in JS are not counted. */

async function shopTsx() {
  const dir = "components/shop";
  const names = await readdir(dir);
  return names.filter((n) => n.endsWith(".tsx")).map((n) => join(dir, n));
}

test("no escaped utility classes remain in the shop panels", async () => {
  const offenders = [];
  for (const file of await shopTsx()) {
    const src = await readFile(file, "utf8");
    for (const m of src.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
      const literal = m[1] ?? m[2] ?? m[3];
      if (!literal) continue;
      /* Template expressions are JS, not classes: `!snap.folds.client` inside a
         `${...}` is a negation, and counting it would make the expected number
         wrong. Strip them before tokenising. */
      const cleaned = literal.replace(/\$\{[^}]*\}/g, " ");
      for (const token of cleaned.split(/\s+/)) {
        const bare = token.replace(/^["'`]+|["'`]+$/g, "");
        if (!bare) continue;
        /* Escapes may be bare (`!px-2`) or after variant prefixes (`[&_td]:!px-2`). */
        const colon = bare.lastIndexOf(":");
        const utility = colon >= 0 ? bare.slice(colon + 1) : bare;
        if (!utility.startsWith("!")) continue;
        /* `!important` is a declaration value, not a class; the next test owns it. */
        if (/important/i.test(utility)) continue;
        const inner = utility.slice(1);
        /* `px-2.5` has a dot and is a utility; `snap.folds` has a dot and is JS.
           Tell them apart: a dotted utility's head ends in a size scale. */
        const dot = inner.indexOf(".");
        if (dot > 0 && !/-(?:\d+|\w*\[.*\]\w*)$/.test(inner.slice(0, dot))) continue;
        offenders.push(`${file}: ${bare}`);
      }
    }
  }
  /* Measured on the tree 2026-12-05: 42 escapes total — 32 bare (`!px-2`) plus
     10 arbitrary-variant (`[&_td]:!px-2`), 17+ distinct bare tokens in three
     files (customers 2+6 variant, materials 14, quotation 16); products 4 variant. */
  assert.deepEqual(offenders, [], "escaped utilities are unnecessary under @layer components:\n" + offenders.join("\n"));
});

test("no inline !important is injected by a shop panel", async () => {
  const offenders = [];
  for (const file of await shopTsx()) {
    const src = await readFile(file, "utf8");
    if (src.includes("!important")) offenders.push(file);
  }
  assert.deepEqual(offenders, [], "inline !important bypasses the layer order it is meant to respect:\n" + offenders.join("\n"));
});