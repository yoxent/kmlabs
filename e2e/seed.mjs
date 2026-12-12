/* Which shop record the e2e server seeds from, in one place.

   `playwright.config.mjs` builds the `--seed` argument from it,
   `e2e/global-setup.mjs` checks the served book against it, and
   `tests/e2e-isolation.test.mjs` pins the rule it applies.

   The order, and why:

     1. `KMLABS_E2E_SEED` — an explicit file. Honoured whether or not it exists:
        a typo is the server's "seed file not found" rather than a silent
        fall-through to a different shop.
     2. `e2e/fixtures/catalogue.json` — the committed synthetic catalogue, so a
        bare `npx playwright test` and CI seed the same named book.

   There is deliberately no fall-back to `test-data/shop-copy.json`: that file is
   a copy of the real book, and a suite that quietly reads it renders real
   products with test numbers. A run that wants it names it with
   `KMLABS_E2E_SEED`, which is also what the guard then compares against.

   With no fixture either, nothing resolves (`""`): the copy's seed file is
   removed (`seedCopyAction`), so it starts with no stored record, the browser
   builds the client's own starter catalogue (`seedState` in `webapp/index.html`)
   and the specs quote that. */

import { existsSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

export const SEED_ENV = "KMLABS_E2E_SEED";
export const SEED_FIXTURE = "e2e/fixtures/catalogue.json";

/* `exists` is injectable so a test can pin each branch without touching the
   disk. */
export function resolveSeed(env = process.env, exists = existsSync) {
  const named = String((env && env[SEED_ENV]) || "").trim();
  if (named) return named;
  if (exists(SEED_FIXTURE)) return SEED_FIXTURE;
  return "";
}

/* What the runner does with the copy's seed file, `test-data/shop-copy.json`:
   copy the resolved seed over it, or remove it. `lib/db.ts` seeds from that file
   whenever it exists, so a file left by an earlier run is the book the app reads
   even when nothing resolved this time — including a named seed that is not on
   disk (the server then reports "seed file not found" instead of quietly seeding
   someone else's shop). `"remove"` therefore covers both an empty name and a
   missing file. */
export function seedCopyAction(from, exists = existsSync) {
  const named = String(from || "").trim();
  if (!named) return "remove";
  return exists(named) ? "copy" : "remove";
}

/* Where two values first differ, or `null` when they are the same.

   The guard used to compare product names alone, so a book with the same parts
   and different orders passed — and every figure a spec reads comes from the
   orders. This walks the whole record and names the first difference, so a
   failure points at one field instead of two long dumps. */
export function firstDifference(want, got, at = "") {
  if (isDeepStrictEqual(want, got)) return null;
  const isObject = (v) => v !== null && typeof v === "object";
  if (!isObject(want) || !isObject(got)) return { at: at || "payload", want, got };
  if (Array.isArray(want) && Array.isArray(got) && want.length !== got.length) {
    return { at: `${at || "payload"}.length`, want: want.length, got: got.length };
  }
  for (const key of new Set([...Object.keys(want), ...Object.keys(got)])) {
    const next = Array.isArray(want) && Array.isArray(got)
      ? `${at}[${key}]`
      : at ? `${at}.${key}` : key;
    const found = firstDifference(want[key], got[key], next);
    if (found) return found;
  }
  /* Same keys, same leaves, but not deep-equal: report what each side holds. */
  return { at: at || "payload", want, got };
}

/* One line a person can act on: where the served book differs from the seed,
   and both values there. `""` means the served book is the seeded one. */
export function bookMismatch(expected, served) {
  const diff = firstDifference(expected, served);
  if (!diff) return "";
  const brief = (value) => {
    if (value === undefined) return "nothing";
    const text = JSON.stringify(value);
    return text.length > 80 ? `${text.slice(0, 77)}...` : text;
  };
  return `${diff.at}: served ${brief(diff.got)}, expected ${brief(diff.want)}`;
}
