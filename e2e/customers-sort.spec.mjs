/* The directory's sort, which no model test can see.

   `tests/view-customers.test.mjs` owns the order the view returns; only a browser
   can prove that the header a person presses reaches that view and repaints the
   table. Three customers are created through the app with known balances and a
   known save order, chosen so that name order, balance order and activity order
   are three different lists: a header that did nothing, or that sorted the other
   column, cannot pass.

   Only these three rows are read. The copy's other customers interleave, and
   their order is not what this test is about, so the assertion filters the table
   down to the keys the form minted here. */

import { test, expect, addCustomerQuote, colorTheLine, openCustomers } from "./fixtures.mjs";

const panel = (page) => page.locator("[data-customers-panel]");

/* One customer with one saved quote: the form mints the id, the line's qty sets
   the balance, and the save is what stamps the activity. Returns the key the
   directory row carries. */
async function customerWithQuote(page, { buyer, qty }) {
  const id = await addCustomerQuote(page, { buyer });
  const added = await page.evaluate((units) => {
    const products = window.KM.state().products;
    if (!products.length) return false;
    window.KM.quotation.addLine(products[0].id, units);
    return (window.KM.quotation.current().lines || []).length > 0;
  }, qty);
  expect(added, "the copy has a product to quote").toBe(true);
  await colorTheLine(page);
  /* The color pick is its own write; the save below must not race it. */
  await expect
    .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
    .toBe(false);
  const quoteId = await page.evaluate(async () => {
    await window.KM.quotation.save();
    return window.KM.quotation.current().id || "";
  });
  expect(quoteId, "the quote was saved").toBeTruthy();
  /* Saved on the server, filed under the id the form minted — read there, not
     from the draft that just wrote it. */
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        const stored = (state?.quotes || []).find((q) => q.id === quoteId) || {};
        return String(stored.customerId || "");
      },
      { timeout: 20_000 },
    )
    .toBe(id);
  return id;
}

test("the Balance and Last activity headers reorder the directory", async ({ page }) => {
  test.skip(
    !(await page.evaluate(() => (window.KM?.state?.().products || []).length)),
    "the copy has no products to quote",
  );

  const stamp = Date.now();
  /* Created oldest first, so the newest save is the last one made. Balances come
     from the qty: Mia 5 units, Cleo 3, Bea 1. */
  const mia = await customerWithQuote(page, { buyer: `E2e Mia ${stamp}`, qty: 5 });
  const bea = await customerWithQuote(page, { buyer: `E2e Bea ${stamp}`, qty: 1 });
  const cleo = await customerWithQuote(page, { buyer: `E2e Cleo ${stamp}`, qty: 3 });

  await openCustomers(page);
  const mine = [mia, bea, cleo];
  const order = async () =>
    (
      await panel(page)
        .locator("tr[data-customer]")
        .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-customer")))
    ).filter((key) => mine.includes(key));
  const press = (name) => panel(page).getByRole("button", { name, exact: true }).click();
  const header = (index) => panel(page).locator("thead th").nth(index);
  const balanceOf = async (key) =>
    Number(
      (
        await panel(page)
          .locator(`tr[data-customer="${key}"] [data-customer-owed]`)
          .innerText()
      ).replace(/[^\d.]/g, ""),
    );

  /* Baseline: the grouping's name order, which is neither column's order. */
  await expect.poll(order).toEqual([bea, cleo, mia]);

  /* The balances the order is read against are real and distinct, so "biggest
     first" has one answer and it is not the alphabetical one. */
  expect(await balanceOf(mia)).toBeGreaterThan(await balanceOf(cleo));
  expect(await balanceOf(cleo)).toBeGreaterThan(await balanceOf(bea));

  /* Biggest debt first — the question the column exists to answer. */
  await press("Sort by balance");
  await expect.poll(order).toEqual([mia, cleo, bea]);
  await expect(header(3)).toHaveAttribute("aria-sort", "descending");

  /* A second press turns it around. */
  await press("Sort by balance");
  await expect.poll(order).toEqual([bea, cleo, mia]);
  await expect(header(3)).toHaveAttribute("aria-sort", "ascending");

  /* Newest save first: Cleo was saved last and Mia first, so this is neither the
     name order nor the balance order. */
  await press("Sort by last activity");
  await expect.poll(order).toEqual([cleo, bea, mia]);
  await expect(header(5)).toHaveAttribute("aria-sort", "descending");
  await expect(header(3)).toHaveAttribute("aria-sort", "none");

  await press("Sort by last activity");
  await expect.poll(order).toEqual([mia, bea, cleo]);
  await expect(header(5)).toHaveAttribute("aria-sort", "ascending");

  /* The name column is the way back to the grouping's own order. */
  await press("Sort by customer name");
  await expect.poll(order).toEqual([bea, cleo, mia]);
  await expect(header(3)).toHaveAttribute("aria-sort", "none");
});
