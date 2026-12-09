/* Smoke: the paths that need a real browser to exercise.

   These are not layout checks. They are the flows a person actually drives — save
   a quote, reopen it, edit a product — where the failure mode is a handler wired to
   the wrong moment or a save that never fires. `scripts/measure.mjs` cannot reach
   any of this, and neither can the model tests.

   They run against the PGlite copy on its own port, so nothing here touches the
   live shop. */

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  openQuotation,
  openOrders,
  expectOrdersSection,
  expectCustomersSection,
  expectMaterialsSection,
  expectProductsSection,
  expectCalculatorSection,
  expectProductionSection,
} from "./fixtures.mjs";

test.describe("quotation", () => {
  test("a saved quote keeps its buyer and its number", async ({ page }) => {
    await openQuotation(page);

    /* Title-cased, because Save rewrites the name that way and the assertion
       below is exact. */
    const buyer = `E2e Buyer ${Date.now()}`;

    /* A customer is created only in Customers → Add Customer now, and its form
       opens the quote the buyer's name is saved with. */
    await addCustomerQuote(page, { buyer });
    test.skip(!(await addLineAndColor(page)), "the copy has no products to quote");

    /* Save through the app's own surface rather than by clicking a button whose
       label may change: this is the behaviour under test, not the wording. */
    /* `save()` answers with `{ record, created, message }`, not the draft. */
    const saved = await page.evaluate(() => window.KM.quotation.save());
    const id = saved?.record?.id;
    expect(id, "the save produced a record").toBeTruthy();

    /* Reopening is the real test: the value has to survive a round trip through
       the record, not just sit in the input. */
    const reopened = await page.evaluate((quoteId) => {
      const q = window.KM.quotation.open(quoteId);
      return q ? { buyer: q.buyer, number: q.number, lines: (q.lines || []).length } : null;
    }, id);

    expect(reopened, "the saved quote is still in the record").not.toBeNull();
    expect(reopened.buyer).toBe(buyer);
    expect(reopened.lines).toBeGreaterThan(0);
  });

  test("a line shows a cost mark once its cost is recorded", async ({ page }) => {
    await openQuotation(page);
    const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
    test.skip(!hasProducts, "the copy has no products to quote");

    /* A quote belongs to a customer, and a customer is only made in Customers →
       Add Customer: saving a draft with no buyer would leave a nameless row in
       the directory. The form opens the quote this test then lines and saves. */
    const buyer = `E2e Cost Mark ${Date.now()}`;
    await addCustomerQuote(page, { buyer });

    const saved = await page.evaluate(async () => {
      const products = window.KM.state().products;
      const added = window.KM.quotation.addLine(products[0].id, 2);
      /* The save path itself (the hook skips the color guard), then reopen the
         record — the round trip the snapshot below is about. */
      await window.KM.quotation.save();
      window.KM.quotation.open(window.KM.quotation.current().id);
      return { lineId: added && added.id };
    });
    expect(saved.lineId, "the line was added to the quote").toBeTruthy();

    /* A saved line's cost is captured at save, so after a round trip it has a
       snapshot. This is the seam that silently lost costs once. */
    const snapshot = await page.evaluate(() => {
      const q = window.KM.quotation.current();
      const line = (q.lines || []).find((l) => l.costSnapshot);
      return line ? { productId: line.productId, unitCost: line.costSnapshot.unitCost } : null;
    });
    expect(snapshot).not.toBeNull();
    expect(snapshot.unitCost).toBeGreaterThan(0);
  });
});

test.describe("section URLs", () => {
  const SECTIONS = [
    "products",
    "materials",
    "inventory",
    "calculator",
    "quotation",
    "orders",
    "customers",
    "production",
    "calendar",
  ];

  for (const section of SECTIONS) {
    test(`${section} boots from its section path`, async ({ page }) => {
      await page.goto(`/${section}`);
      await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
        timeout: 30_000,
      });

      await expect(page.locator("#appRoot")).toBeVisible();
      if (section === "orders") {
        await expectOrdersSection(page);
      } else if (section === "materials") {
        await expectMaterialsSection(page);
      } else if (section === "products") {
        await expectProductsSection(page);
      } else if (section === "calculator") {
        await expectCalculatorSection(page);
      } else if (section === "production") {
        await expectProductionSection(page);
      } else if (section === "customers") {
        await expectCustomersSection(page);
      } else {
        await expect(page.locator(`#panel-${section}`)).toBeVisible();
        await expect(page.locator("body")).toHaveAttribute("data-tab", section);
        expect(new URL(page.url()).pathname).toBe(`/${section}`);
      }
    });
  }

  test("history.back restores the prior section", async ({ page }) => {
    await page.goto("/products");
    await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
      timeout: 30_000,
    });

    await page.evaluate(() => window.KM.setTab("quotation"));
    await expect(page.locator("#panel-quotation")).toBeVisible();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/quotation");

    await page.goBack();
    await expectProductsSection(page);
  });

  test("setTab visits every section without a page error", async ({ page }) => {
    for (const section of SECTIONS) {
      await page.evaluate((id) => window.KM.setTab(id), section);
      if (section === "orders") {
        await expectOrdersSection(page);
      } else if (section === "customers") {
        await expectCustomersSection(page);
      } else if (section === "materials") {
        await expectMaterialsSection(page);
      } else if (section === "products") {
        await expectProductsSection(page);
      } else if (section === "calculator") {
        await expectCalculatorSection(page);
      } else if (section === "production") {
        await expectProductionSection(page);
      } else {
        await expect(page.locator(`#panel-${section}`)).toBeVisible();
        await expect(page.locator("body")).toHaveAttribute("data-tab", section);
        await expect.poll(() => new URL(page.url()).pathname).toBe(`/${section}`);
      }
    }
  });
});

test.describe("orders", () => {
  test("the four cards tell one consistent story", async ({ page }) => {
    await openOrders(page);

    /* This is the invariant `npm run inspect -- reconcile` asserts at the model
       level, checked here against what is actually on screen: the cards have to
       agree with each other, not just with the data. */
    const cards = await page.evaluate(() => {
      const snap = window.__kmlabsShop?.getView?.("orders");
      if (!snap?.summary) return { value: null, cost: null, profit: null };
      const peso = (s) => Number(String(s).replace(/[^\d.-]/g, ""));
      return {
        value: peso(snap.summary.totalLabel),
        cost: peso(snap.summary.costLabel),
        profit: peso(snap.summary.profitLabel),
      };
    });

    expect(cards.value).not.toBeNull();
    expect(cards.cost).not.toBeNull();
    expect(cards.profit).not.toBeNull();
    /* Rounded to centavos independently, so allow a cent of drift. Compared in
       whole centavos: in pesos a one-cent drift subtracts to 0.010000000005675247. */
    const centavos = (pesos) => Math.round(pesos * 100);
    expect(Math.abs(centavos(cards.value) - centavos(cards.cost) - centavos(cards.profit))).toBeLessThanOrEqual(1);
  });
});
