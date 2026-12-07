/* Layout checks in a real browser.

   Why Playwright as well as scripts/measure.mjs: that script answers "is this
   specific thing centred" with one number and no dependencies. This one is for
   the assertions worth keeping — the same checks, plus auto-waiting, retries, a
   trace when something fails, and a runner that reports which check broke.

   Two rules this file exists to enforce:

   1. **Never the live shop.** `webServer` starts its own `pg:dev` copy on its own
      port in its own directory, so nothing here can reach `.env.local`. The
      command is the same one a person runs by hand, pointed at a different port
      and directory so it does not collide with a copy already running.

   2. **The renderer is the shop's own.** `channel: "chrome"` uses the Chrome on
      the machine rather than a Playwright-downloaded build, so a font metric
      measured here is the one someone would see. It also means no ~300 MB
      browser download is needed. */

import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/* A port of its own so a `pg:dev` someone is already using on 3999 is not
   disturbed, and so this suite cannot attach itself to the wrong server. */
const PORT = Number(process.env.KMLABS_E2E_PORT || 3998);
const BASE_URL = `http://localhost:${PORT}`;
/* A directory of its own per run: two sessions on one tree must not share a
   copy (Next locks `.next/dev` per directory, and the copy is that session's
   throwaway shop). Default is the single-session directory; a second run sets
   KMLABS_E2E_DIR next to KMLABS_E2E_PORT (README "Browser tests"). */
const COPY_DIR = process.env.KMLABS_E2E_DIR || ".pglite-e2e";

/* Seeding is optional: with a copy, the checks run against real orders; without
   one they run against an empty shop, where a card shows ₱0.00 and a "is it
   aligned" check would pass for the wrong reason. So the copy is required when
   the tests that need figures are going to run, and its absence is reported
   loudly rather than silently producing a green run. */
const SEED = "test-data/shop-copy.json";
const seedArgs = existsSync(resolve(SEED)) ? ` --seed ${SEED}` : "";

export default defineConfig({
  testDir: "./e2e",
  /* Compile every route once, outside any test's budget; see the file. */
  globalSetup: "./e2e/global-setup.mjs",
  fullyParallel: false,
  /* One worker: every test drives the same shared shop record, and two at once
     would fight over the same orders. */
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],

  use: {
    baseURL: BASE_URL,
    /* The shop's own browser, not a downloaded one. */
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    /* A fixed viewport keeps layout deterministic; tests that need a phone set
       their own with test.use({ viewport }). */
    viewport: { width: 1280, height: 900 },
  },

  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],

  webServer: {
    /* The copy, on its own port, in its own directory. Deliberately the same
       script `npm run pg:dev` runs — a bespoke test server would drift from the
       thing it is supposed to stand in for. */
    command: `node scripts/pglite-dev.mjs --port ${PORT} --dir ${COPY_DIR}${seedArgs}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
