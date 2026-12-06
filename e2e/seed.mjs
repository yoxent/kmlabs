/* Which shop record the e2e server seeds from, in one place.

   `playwright.config.mjs` builds the `--seed` argument from it, and
   `tests/e2e-isolation.test.mjs` pins the order it applies.

   The order, and why:

     1. `KMLABS_E2E_SEED` — an explicit file. Honoured whether or not it exists:
        a typo is the server's "seed file not found" rather than a silent
        fall-through to a different shop.
     2. `test-data/shop-copy.json` — a copy of the real book, made by
        `npm run db:copy`. Gitignored, so present on a working machine and
        absent in CI.
     3. `e2e/fixtures/catalogue.json` — the committed synthetic catalogue, so a
        fresh clone and CI seed a named, deterministic book.

   Nothing resolving returns an empty string: the copy starts with no stored
   record, so the browser builds the client's own starter catalogue (`seedState`
   in `webapp/index.html`) and the specs quote that instead of a named file. */

import { existsSync } from "node:fs";

export const SEED_ENV = "KMLABS_E2E_SEED";
export const SEED_COPY = "test-data/shop-copy.json";
export const SEED_FIXTURE = "e2e/fixtures/catalogue.json";

/* `exists` is injectable so a test can pin every branch without touching the
   disk. */
export function resolveSeed(env = process.env, exists = existsSync) {
  const named = String((env && env[SEED_ENV]) || "").trim();
  if (named) return named;
  if (exists(SEED_COPY)) return SEED_COPY;
  if (exists(SEED_FIXTURE)) return SEED_FIXTURE;
  return "";
}
