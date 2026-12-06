/* The customer picker is the one Buyer-card field that is stored.

   What the unit and source tests can see: `normalizeQuote` names the key, the
   setter takes a minted id or nothing, and the merge rule leaves the id alone.
   What none of them can see: that New customer reaches the bridge from the
   panel, that Save carries the id to the server, and that a reload brings it
   back with the buyer's name still in the box. That round trip is the seam
   this file owns, and it is why the test reloads rather than trusting the
   screen it just typed into.

   The second test owns the other half of that seam: renaming the buyer on a
   saved quote is the one edit that passes through the buyer-swap prompt and
   then writes the record. A source check can see that the buyer branch does
   not read `customerId`; only a browser can see that the overwrite keeps it.

   It mints its own customer on a fresh draft and asserts nothing about counts
   or about "no quote has a customer": the copy is a real `app_state`, and the
   other specs add quotes to it. */

import { test, expect, openQuotation } from "./fixtures.mjs";

test("a minted customer survives a save and a reload", async ({ page }) => {
  await openQuotation(page);

  /* A draft with one line, because a quote with nothing on it is not saveable. */
  const lines = await page.evaluate(() => {
    const products = window.KM.state().products;
    if (!products.length) return 0;
    window.KM.quotation.newQuote();
    window.KM.quotation.addLine(products[0].id, 1);
    return window.KM.quotation.current().lines.length;
  });
  test.skip(!lines, "the copy has no products to quote");

  const buyer = `E2E Customer ${Date.now()}`;
  await page.locator("#qBuyerReact").fill(buyer);
  /* The buyer box writes on input; give the store the tick it needs before the
     mint reads the name it must leave alone. */
  await page.waitForTimeout(150);

  await page.getByRole("button", { name: "New customer" }).click();

  const minted = await page.locator("#qCustomerReact").inputValue();
  expect(minted).toMatch(/^c-[0-9a-f]{8}$/);
  /* The mint files the quote under the id and does not rewrite the name. */
  await expect(page.locator("#qBuyerReact")).toHaveValue(buyer);

  const saved = await page.evaluate(() => {
    window.KM.quotation.save();
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "", buyer: q.buyer || "" };
  });
  expect(saved.id, "the save produced a record").toBeTruthy();
  expect(saved.customerId).toBe(minted);
  /* Save title-cases the buyer's name, which is the shop's rule and not this
     test's subject: the name must be the one typed, differing only in case. */
  expect(saved.buyer.toLowerCase()).toBe(buyer.toLowerCase());
  const savedBuyer = saved.buyer;

  /* The reload is the test: it proves the id reached the server, not merely the
     field on screen. */
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  await openQuotation(page);

  const reopened = await page.evaluate((id) => {
    const q = window.KM.quotation.open(id);
    return q ? { customerId: q.customerId || "", buyer: q.buyer || "" } : null;
  }, saved.id);
  expect(reopened, "the saved quote is still in the record").not.toBeNull();
  expect(reopened.customerId).toBe(minted);
  expect(reopened.buyer).toBe(savedBuyer);

  /* And the panel shows both, so the picker is not a value that lives only in
     the model: the chosen id is selected and labelled by the buyer's name. */
  await expect(page.locator("#qCustomerReact")).toHaveValue(minted);
  await expect(page.locator(`#qCustomerReact option[value="${minted}"]`)).toHaveText(savedBuyer);
  await expect(page.locator("#qBuyerReact")).toHaveValue(savedBuyer);
});

test("a renamed buyer keeps the customer it was filed under", async ({ page }) => {
  await openQuotation(page);

  const lines = await page.evaluate(() => {
    const products = window.KM.state().products;
    if (!products.length) return 0;
    window.KM.quotation.newQuote();
    window.KM.quotation.addLine(products[0].id, 1);
    return window.KM.quotation.current().lines.length;
  });
  test.skip(!lines, "the copy has no products to quote");

  const original = `E2E Filed ${Date.now()}`;
  await page.locator("#qBuyerReact").fill(original);
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "New customer" }).click();
  const minted = await page.locator("#qCustomerReact").inputValue();
  expect(minted).toMatch(/^c-[0-9a-f]{8}$/);

  const saved = await page.evaluate(() => {
    window.KM.quotation.save();
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "", buyer: q.buyer || "" };
  });
  expect(saved.id, "the save produced a record").toBeTruthy();
  expect(saved.customerId).toBe(minted);

  /* A different name on a saved quote is a different order, so Update quote asks
     first. Overwrite is the path that re-saves the same record. */
  const renamed = `${original} Renamed`;
  await page.locator("#qBuyerReact").fill(renamed);
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Update quote" }).click();
  await expect(page.locator("#confirmOverlay")).toBeVisible();
  await expect(page.locator("#confirmTitle")).toHaveText("Overwrite this quote?");
  await page.locator("#confirmOk").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();

  const edited = await page.evaluate(() => {
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "", buyer: q.buyer || "" };
  });
  /* An overwrite, not a second record, and the name changed while the id did
     not: the two fields are independent. */
  expect(edited.id).toBe(saved.id);
  expect(edited.customerId).toBe(minted);
  expect(edited.buyer.toLowerCase()).toBe(renamed.toLowerCase());

  /* The stored record, not the field on screen. The write is asynchronous, so
     this waits for it rather than racing the reload. */
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const body = await reply.json();
        const quotes = (body.state || body).quotes || [];
        const rec = quotes.find((q) => q.id === saved.id);
        return rec ? `${rec.customerId || ""}|${rec.buyer || ""}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe(`${minted}|${edited.buyer}`);

  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  await openQuotation(page);

  const reopened = await page.evaluate((id) => {
    const q = window.KM.quotation.open(id);
    return q ? { customerId: q.customerId || "", buyer: q.buyer || "" } : null;
  }, saved.id);
  expect(reopened, "the renamed quote is still in the record").not.toBeNull();
  expect(reopened.customerId).toBe(minted);
  expect(reopened.buyer).toBe(edited.buyer);

  /* The picker still selects that customer, and now names it by this quote: the
     newest name wins, which is the grouping rule the panel reads. */
  await expect(page.locator("#qCustomerReact")).toHaveValue(minted);
  await expect(page.locator(`#qCustomerReact option[value="${minted}"]`)).toHaveText(edited.buyer);
});
