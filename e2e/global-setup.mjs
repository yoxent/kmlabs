/* Warm the dev server before the suite starts.

   `webServer` runs `pg:dev`, which is Next in dev mode: the first load of a
   section compiles that route and the client graph. Paid inside the first test
   that touched a section, that cost could exhaust its 30 s budget before the page
   painted ("production boots from its section path", the first cascade probe),
   while every later test on the same server ran in seconds.

   Playwright starts `webServer` before this file, so loading each section once
   here pays that compile outside every test's timeout. One page is reused and
   nothing here waits for a peel to mount: each test still waits for its own
   subject (see `waitForProbe` in cascade.spec.mjs).

   A warm-up must never fail the run: a section that does not load is logged, and
   the tests report it themselves. */

import { readFileSync } from "node:fs";
import { bookMismatch, resolveSeed } from "./seed.mjs";

/* The app seeds PGlite from the copy's `test-data/shop-copy.json` on its first
   request. If that file was not the chosen seed, every number a spec reads is
   from a different book, and the failures look like product bugs. Check the
   served payload against the seed once, before any test: a mismatch stops the
   run and names the first field that differs. */
async function assertSeed(context, baseURL) {
  const seed = resolveSeed();
  if (!seed) return;
  const payload = JSON.parse(readFileSync(seed, "utf8")).payload || {};
  const reply = await context.request.get(`${baseURL}/api/state`);
  if (!reply.ok()) return;
  const served = (await reply.json()).state || {};
  /* The whole record, not only its product names: two shops can list the same
     parts and hold different orders, and the orders are what the specs read. */
  const mismatch = bookMismatch(payload, served);
  if (mismatch) {
    throw new Error(
      `e2e: the copy seeded a different book than ${seed} (${mismatch}). ` +
        "Delete the copy's test-data/shop-copy.json or restart the run.",
    );
  }
}

const SECTIONS = [
  "overview",
  "products",
  "materials",
  "inventory",
  "calculator",
  "quotation",
  "orders",
  "customers",
  "invoices",
  "production",
  "calendar",
];

export default async function globalSetup(config) {
  const baseURL = config.projects[0]?.use?.baseURL || "http://localhost:3998";
  const startedAt = Date.now();
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  /* Outside the warm-up's catch: a wrong book must stop the run, not be logged
     as "skipped" and left for the specs to fail on figures. */
  try {
    const context = await browser.newContext();
    /* 60 s: the copy is rebuilt from the working tree at start, and the first
       `/api/session` compiles behind it. The request default (30 s) expired there. */
    await context.request.post(`${baseURL}/api/session`, {
      timeout: 60_000,
      headers: { "x-kmlabs-code": process.env.KMLABS_TEST_CODE || "test", "content-type": "application/json" },
      data: { trust: false },
    });
    await assertSeed(context, baseURL);
    const page = await context.newPage();
    /* Only a section that does not load is tolerated; the tests report it. */
    for (const section of SECTIONS) {
      try {
        await page.goto(`${baseURL}/${section}`, { timeout: 60_000 });
        /* `KM` mounts after the section's scripts have run, so this is the point
           at which that section is compiled, not merely requested. */
        await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
          timeout: 60_000,
        });
      } catch (error) {
        console.log(`warm-up: /${section} did not finish loading: ${error.message}`);
      }
    }
  } finally {
    await browser.close();
  }
  /* One line, so a run says whether the warm-up happened and what it cost. */
  console.log(`warm-up: ${SECTIONS.length} sections in ${Math.round((Date.now() - startedAt) / 1000)}s`);
}
