/* Opening the shop for a test.

   The access gate is in the way on every fresh browser profile, and the numbers on
   the Customers tab arrive from the server after the first paint. Both of those
   were the source of wrong measurements when done ad hoc — once the panel was
   still hidden and every card measured (0,0), which looks exactly like perfect
   alignment. So unlocking and waiting for real figures happen in one place, and a
   test cannot accidentally measure a page that has not loaded. */

import { test as base, expect } from "@playwright/test";

const CODE = process.env.KMLABS_TEST_CODE || "test";

/* A small subset of the app's own verification surface, declared here so the tests
   read in the shop's vocabulary rather than in DOM selectors. */
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors = [];
    const missing = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (msg) => {
      /* A 404 for a resource is reported here as "Failed to load resource", which
         does not name the URL. The response listener below keeps the URL so a
         failure says what is actually missing. */
      if (msg.type() === "error" && !/Failed to load resource/i.test(msg.text())) {
        errors.push(msg.text());
      }
    });
    page.on("response", (r) => {
      if (r.status() >= 400) missing.push(`${r.status()} ${r.url()}`);
    });

    /* Unlock the way the app does: the code goes in a header the session route
       accepts, so no form has to be typed into and the cookie lands on this
       browser's context. */
    await page.goto("/");
    const unlock = await page.request.post(`${baseURL}/api/session`, {
      headers: { "x-kmlabs-code": CODE, "content-type": "application/json" },
      data: { trust: false },
    });
    if (!unlock.ok()) {
      throw new Error(
        `could not unlock the shop with code "${CODE}" (HTTP ${unlock.status()}). `
        + "Pass the real one with KMLABS_TEST_CODE.",
      );
    }

    await page.goto("/");
    /* `KM` appearing is the real "the shop is running" signal: the script mounts
       after the markup paints, and until it does, every panel is hidden and every
       rect is zero. */
    await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 30_000 });

    await use(page);

    /* A test that silently swallowed a page error is not evidence of anything, so
       this fails the test that caused it rather than the next one.

       Two expected statuses are excluded, both with a reason rather than because
       they were noisy:

       - `401` on `/api/state/stamp` is the app asking for the revision before it
         knows whether it is unlocked. That is the gate working.
       - `409` on `/api/state/write` is optimistic concurrency: another write moved
         the revision, and the app re-fetches, merges, and retries once. A test that
         mutates the record will see this happen and it is the mechanism working,
         not a failure. */
    const BENIGN = [
      /^401 .*\/api\/state\/stamp$/,
      /^409 .*\/api\/state\/write$/,
    ];
    const unexpected = missing.filter((m) => !BENIGN.some((re) => re.test(m)));
    expect(errors, `the page logged errors:\n${errors.join("\n")}`).toEqual([]);
    expect(unexpected, `requests failed:\n${unexpected.join("\n")}`).toEqual([]);
  },
});

/** Materials hard-C: vanilla `#panel-materials` surface may stay hidden; React peel is the UI. */
export async function expectMaterialsSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "materials");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/materials");
  await expect(page.locator("html")).toHaveAttribute("data-materials-react", "1");
  await expect(page.locator("[data-materials-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search materials" })).toBeVisible();
}

/** Customers hard-C: vanilla `#panel-customers` surface may stay hidden; React peel is the UI. */
export async function expectCustomersSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "customers");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/customers");
  await expect(page.locator("html")).toHaveAttribute("data-customers-react", "1");
  await expect(page.locator("[data-customers-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search customer orders" })).toBeVisible();
}

/** Products hard-C: vanilla `#panel-products` surface may stay hidden; React peel is the UI. */
export async function expectProductsSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "products");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/products");
  await expect(page.locator("html")).toHaveAttribute("data-products-react", "1");
  await expect(page.locator("[data-products-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search products" })).toBeVisible();
}

/** Calculator hard-C: vanilla `#panel-calculator` surface may stay hidden; React peel is the UI. */
export async function expectCalculatorSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "calculator");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/calculator");
  await expect(page.locator("html")).toHaveAttribute("data-calculator-react", "1");
  await expect(page.locator("[data-calculator-panel]")).toBeVisible();
  /* The panel cards fold through one control each; the Machine fold is always painted. */
  await expect(
    page.getByRole("button", { name: /^(Collapse|Expand) Machine$/ }),
  ).toBeVisible();
}

/** Production hard-C: vanilla `#panel-production` surface may stay hidden; React peel is the UI. */
export async function expectProductionSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "production");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/production");
  await expect(page.locator("html")).toHaveAttribute("data-production-react", "1");
  await expect(page.locator("[data-production-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search production orders" })).toBeVisible();
}

/* Open a tab and wait for the figure on it to be real. An empty record shows
   ₱0.00 for a long time, and treating that as "loaded" is how a measurement
   reports zeros as geometry. */
export async function openCustomers(page) {
  await page.evaluate(() => window.KM.setTab("customers"));
  await expectCustomersSection(page);
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const snap = window.__kmlabsShop?.getView?.("customers");
          return snap?.summary?.costLabel?.trim() ?? "";
        }),
      { timeout: 20_000 },
    )
    .not.toBe("₱0.00");
}

export async function openQuotation(page) {
  await page.evaluate(() => window.KM.setTab("quotation"));
  await expect(page.locator("#panel-quotation")).toBeVisible();
}

export { expect };
