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
import { resolveSeed } from "./e2e/seed.mjs";

/* A port of its own so a `pg:dev` someone is already using on 3999 is not
   disturbed, and so this suite cannot attach itself to the wrong server. */
const PORT = Number(process.env.KMLABS_E2E_PORT || 3998);
const BASE_URL = `http://localhost:${PORT}`;
/* A directory of its own per run: two sessions on one tree must not share a
   copy (Next locks `.next/dev` per directory, and the copy is that session's
   throwaway shop). Default is the single-session directory; a second run sets
   KMLABS_E2E_DIR next to KMLABS_E2E_PORT (README "Browser tests"). */
const COPY_DIR = process.env.KMLABS_E2E_DIR || ".pglite-e2e";

/* Which record the copy is seeded from: a file named by KMLABS_E2E_SEED, else
   the committed synthetic catalogue, else nothing. Never the copy of the real
   book: a bare `npx playwright test` used to seed that file and render real
   products with test numbers. The order and its reasons live in
   `e2e/seed.mjs`, so this file and the guard test read one rule rather than
   keeping a second opinion. */
const SEED = resolveSeed();
/* Quoted: KMLABS_E2E_SEED may name a path with a space (a Windows user
   folder, a checkout under My Projects), which the shell would otherwise split
   into two arguments and the server would report the truncated first half. */
const seedArgs = SEED ? ` --seed "${SEED}"` : "";

export default defineConfig({
  testDir: "./e2e",
  /* Compile every route once, outside any test's budget; see the file. */
  globalSetup: "./e2e/global-setup.mjs",
  fullyParallel: false,
  /* One worker: every test drives the same shared shop record, and two at once
     would fight over the same orders. */
  workers: 1,
  /* Above the fixture's own mount wait (`e2e/fixtures.mjs` waits 30 s for
     `window.KM`). Left at Playwright's 30 s default, the two budgets are the same
     number, so a cold copy — the first load of the e2e directory compiling `/`
     after a source sync — fails as "Test timeout of 30000ms exceeded while
     setting up page" with the spec's own work never begun. That is a setup that
     ran out of clock, not a shop that would not boot: the same fixture mounts in
     about 2.4 s once the copy is warm. 60 s leaves the wait room to expire first,
     so a page that truly never mounts still fails with the fixture's message. */
  timeout: 60_000,
  /* Stop the whole run inside the job's 20-minute cap, so Playwright quits by
     itself and writes its report and traces. A job killed at `timeout-minutes`
     loses both, which is why the cause of a timed-out e2e job was never known. */
  globalTimeout: process.env.CI ? 15 * 60_000 : 0,
  forbidOnly: !!process.env.CI,
  /* One retry, not two: a test that fails without a timeout now costs about
     12 s per attempt, so two retries on a systemic break is another eight
     minutes of the job's budget. */
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  /* Each run gets its own results directory when it has its own copy: the
     wrapper clears `test-results/` after a pass, and a second run sharing that
     path deleted the first one's screenshots and traces while its tests were
     still writing them (ENOENT under `.playwright-artifacts-*`). */
  outputDir: process.env.KMLABS_E2E_RESULTS || "test-results",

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
    /* Without this, a click on a control that never appears waits out the whole
       60 s test, and CI retries twice: one miss can cost three minutes and a
       job can reach its 20-minute cap without a single clear failure. Ten
       seconds is far more than the mounted panel needs (the copy warms in
       about 2.4 s), on a runner too. */
    actionTimeout: 10_000,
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
    /* Never. This used to be `!process.env.CI`, which let a bare
       `npx playwright test` attach to whatever already answered on the port — a
       hand-started server, or another session's — and a spec then read a shop it
       never seeded. A busy port is now a clear failure instead of a silent run
       against the wrong book. */
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
