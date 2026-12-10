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

const SECTIONS = [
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
  let browser;
  try {
    const { chromium } = await import("@playwright/test");
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const context = await browser.newContext();
    await context.request.post(`${baseURL}/api/session`, {
      headers: { "x-kmlabs-code": process.env.KMLABS_TEST_CODE || "test", "content-type": "application/json" },
      data: { trust: false },
    });
    const page = await context.newPage();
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
  } catch (error) {
    console.log(`warm-up: skipped: ${error.message}`);
  } finally {
    if (browser) await browser.close();
  }
  /* One line, so a run says whether the warm-up happened and what it cost. */
  console.log(`warm-up: ${SECTIONS.length} sections in ${Math.round((Date.now() - startedAt) / 1000)}s`);
}
