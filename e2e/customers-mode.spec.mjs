/* The Orders tab's Customers mode is a table swap, and nothing else in the suite
   can see the swap happen.

   The unit tests own the rules — `customerGroups` files two quotes under one id,
   the newest name wins, a test quote never reaches the book — but they never
   render the segment, so they cannot see that pressing it repaints the panel, or
   that the Show/Hide completed pair (a workflow filter for the quote list) is
   gone while a directory is on screen. This file presses the segment and reads
   the table a person would read.

   The two quotes are written through the app (draft → buyer → minted customer →
   save), then the page is reloaded: the grouping has to come back from the
   server, not from the draft that just wrote it. The copy is the e2e one, so
   nothing here touches a real book. */

import { test, expect, newDraftWithLine, openOrders, openQuotation, reloadShop } from "./fixtures.mjs";

const segment = (page, name) =>
  page.getByRole("group", { name: "Orders or customers" }).getByRole("button", { name, exact: true });

const panel = (page) => page.locator("[data-orders-panel]");

/* The New quote toolbar action asks before replacing a draft that has work on
   it, which the draft above does. Confirm it the way a person would. */
async function startAnotherQuote(page) {
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "New quote", exact: true })
    .click();
  await page.locator("#confirmOk").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();
  /* A blank draft keeps a draft id of its own, so "blank" is the empty buyer and
     no lines, not an empty id. */
  await expect
    .poll(() =>
      page.evaluate(() => {
        const q = window.KM.quotation.current();
        return `${q.buyer || ""}|${(q.lines || []).length}`;
      }),
    )
    .toBe("|0");
  return page.evaluate(() => {
    const products = window.KM.state().products;
    window.KM.quotation.addLine(products[0].id, 1);
    return (window.KM.quotation.current().lines || []).length > 0;
  });
}

test("the Customers segment swaps the table and groups quotes filed under one id", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const stamp = Date.now();
  const firstName = `E2e Grouped ${stamp}`;
  const secondName = `E2e Grouped Later ${stamp}`;

  /* Quote one mints the customer: the id is the identity both quotes share. */
  await page.locator("#qBuyerReact").fill(firstName);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(firstName);
  await page.getByRole("button", { name: "New customer", exact: true }).click();
  let customerId = "";
  await expect
    .poll(async () => {
      customerId = await page.locator("#qCustomerReact").inputValue();
      return customerId;
    })
    .toMatch(/^c-[0-9a-f]{8}$/);

  /* `save()` answers with a summary, not the quote, so the draft is read back
     for the id the save just gave it. */
  const first = await page.evaluate(async () => {
    await window.KM.quotation.save();
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "" };
  });
  expect(first.id, "the first save produced a record").toBeTruthy();
  expect(first.customerId).toBe(customerId);

  /* Quote two is a different buyer name filed under the same id — the shape the
     directory has to collapse into one row. */
  test.skip(!(await startAnotherQuote(page)), "the copy has no products to quote");
  await page.locator("#qBuyerReact").fill(secondName);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(secondName);
  await page.locator("#qCustomerReact").selectOption(customerId);
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().customerId))
    .toBe(customerId);

  const second = await page.evaluate(async () => {
    await window.KM.quotation.save();
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "" };
  });
  expect(second.id).toBeTruthy();
  expect(second.id).not.toBe(first.id);
  expect(second.customerId).toBe(customerId);

  /* Both records reached the server under one id before anything is read back. */
  await expect
    .poll(async () => {
      const reply = await page.request.get("/api/state");
      const { state } = await reply.json();
      return (state?.quotes || []).filter((q) => q.customerId === customerId).length;
    }, { timeout: 20_000 })
    .toBe(2);

  /* Reload first: the grouping below has to be rebuilt from the server. */
  await reloadShop(page);
  await openOrders(page);

  /* The quote list, as the default mode paints it. */
  await expect(panel(page)).toHaveAttribute("data-orders-mode", "quotes");
  await expect(page.getByRole("group", { name: "Completed quotes" })).toBeVisible();
  await expect(panel(page).locator("tr[data-record]").first()).toBeVisible();
  await expect(panel(page).locator("tr[data-customer]")).toHaveCount(0);

  await segment(page, "Customers").click();

  /* The swap: a directory of buyers instead of stored quotes. */
  await expect(panel(page)).toHaveAttribute("data-orders-mode", "customers");
  await expect(page.getByRole("heading", { name: "Customers", exact: true })).toBeVisible();
  /* A workflow filter is not a thing a directory has. */
  await expect(page.getByRole("group", { name: "Completed quotes" })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "Search customers" })).toBeVisible();
  /* The quote table is gone from this panel. The vanilla surface underneath is
     hidden, not removed, so the assertion is scoped to the React panel. */
  await expect(panel(page).locator("tr[data-record]")).toHaveCount(0);

  const row = panel(page).locator(`tr[data-customer="${customerId}"]`);
  await expect(row).toHaveCount(1);
  /* Two quotes, one buyer: the count is the assertion the model tests already
     make, and the row is that number on screen. */
  await expect(row.locator("td").nth(1)).toHaveText("2");
  /* The row is filed, not a name fallback, and it wears the newest name. */
  await expect(row).toContainText(customerId);
  await expect(row).not.toContainText("by name");
  await expect(row).toContainText(secondName);
  await expect(row).not.toContainText(firstName);

  /* A directory row opens that buyer's quotes: the two records and nothing else,
     with the filter said out loud. */
  await row.getByRole("button", { name: `Show quotes for ${secondName}` }).click();
  await expect(panel(page)).toHaveAttribute("data-orders-mode", "quotes");
  const filter = panel(page).locator(`[data-customer-filter="${customerId}"]`);
  await expect(filter).toBeVisible();
  await expect(filter).toContainText(secondName);
  await expect(panel(page).locator("tr[data-record]")).toHaveCount(2);
  await expect(panel(page).locator(`tr[data-record="${first.id}"]`)).toHaveCount(1);
  await expect(panel(page).locator(`tr[data-record="${second.id}"]`)).toHaveCount(1);

  /* And the way back out: the same two records, no filter, the workflow controls
     back in place. */
  await filter.getByRole("button", { name: "Show all quotes" }).click();
  await expect(panel(page).locator("[data-customer-filter]")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Completed quotes" })).toBeVisible();
  await expect(panel(page).locator(`tr[data-record="${first.id}"]`)).toHaveCount(1);
  await expect(panel(page).locator(`tr[data-record="${second.id}"]`)).toHaveCount(1);
});
