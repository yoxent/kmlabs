/* The Customers section: one row per buyer, filed under the customer a quote
   carries. Nothing else in the suite can see the swap from Orders to its own
   menu, or that a directory row still opens that buyer's quotes.

   The unit tests own the rules — `customerGroups` files two quotes under one id,
   the newest name wins, a test quote never reaches the book — but they never
   render the screen, so they cannot see the nested submenu, the directory table,
   or that the Show/Hide completed pair (a workflow filter for the quote list) is
   not on this section. This file presses the menu and reads the table a person
   would read.

   The two quotes are written through the app — Customers → Add Customer mints
   the id and opens the first quote, the second draft is filed by picking that
   customer — then the page is reloaded: the grouping has to come back from the
   server, not from the draft that just wrote it. The copy is the e2e one, so
   nothing here touches a real book. */

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  pickCustomerRow,
  openCustomers,
  openOrders,
  reloadShop,
} from "./fixtures.mjs";

const sidebar = (page) => page.locator('[data-sidebar="sidebar"]');
const panel = (page) => page.locator("[data-customers-panel]");

/* The New quote toolbar action asks before replacing a draft that has work on
   it. The draft here was just saved, so it is usually clean and no prompt
   appears; a save the server renumbers can still leave it reading as changed, so
   the prompt is answered only when it is there. */
async function startAnotherQuote(page) {
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "New quote", exact: true })
    .click();
  const overlay = page.locator("#confirmOverlay");
  if (await overlay.isVisible()) {
    await page.locator("#confirmOk").click();
    await expect(overlay).toBeHidden();
  }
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

test("Customers is its own menu and groups quotes filed under one id", async ({ page }) => {
  const stamp = Date.now();
  const firstName = `E2e Grouped ${stamp}`;

  /* Quote one is created the only way a customer is: the Customers menu's Add
     Customer form mints the id and opens the quote. That id is the identity both
     quotes share. */
  const customerId = await addCustomerQuote(page, { buyer: firstName });
  test.skip(!(await addLineAndColor(page)), "the copy has no products to quote");

  /* `save()` answers with a summary, not the quote, so the draft is read back
     for the id the save just gave it. */
  const first = await page.evaluate(async () => {
    await window.KM.quotation.save();
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "" };
  });
  expect(first.id, "the first save produced a record").toBeTruthy();
  expect(first.customerId).toBe(customerId);

  /* Quote two is the same customer picked again — the shape the directory has to
     collapse into one row. A buyer name is not typed onto a quote any more, so
     both quotes carry the customer's name. */
  test.skip(!(await startAnotherQuote(page)), "the copy has no products to quote");
  await pickCustomerRow(page, customerId);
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
  await openCustomers(page);

  /* Its own section, reached from the nested menu. */
  await expect(page.getByRole("heading", { name: "All Customers", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Completed quotes" })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "Search customers" })).toBeVisible();

  /* The second submenu is a page of its own, and All Customers comes back. */
  await sidebar(page).getByRole("button", { name: "Add Customer", exact: true }).click();
  await expect(page.locator("[data-add-customer-panel]")).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/customers/new");
  await sidebar(page).getByRole("button", { name: "All Customers", exact: true }).click();
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/customers");

  const row = panel(page).locator(`tr[data-customer="${customerId}"]`);
  await expect(row).toHaveCount(1);
  /* Two quotes, one buyer: the count is the assertion the model tests already
     make, and the row is that number on screen. */
  await expect(row.locator("td").nth(1)).toHaveText("2");
  /* The row is filed, not a name fallback. The minted id rides the row's title
     and data-customer-id — it is not painted as cell text. */
  await expect(row).toHaveAttribute("data-customer-id", customerId);
  await expect(row).not.toContainText("by name");
  await expect(row).toContainText(firstName);

  /* A directory row opens that buyer's quotes: the Orders tab, the two records
     and nothing else, with the filter said out loud. */
  await row.getByRole("button", { name: `Show quotes for ${firstName}` }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/orders");
  const orders = page.locator("[data-orders-panel]");
  const filter = orders.locator(`[data-customer-filter="${customerId}"]`);
  await expect(filter).toBeVisible();
  await expect(filter).toContainText(firstName);
  await expect(orders.locator("tr[data-record]")).toHaveCount(2);
  await expect(orders.locator(`tr[data-record="${first.id}"]`)).toHaveCount(1);
  await expect(orders.locator(`tr[data-record="${second.id}"]`)).toHaveCount(1);
  /* Orders no longer swaps tables: the directory has its own menu. */
  await expect(page.getByRole("group", { name: "Orders or customers" })).toHaveCount(0);

  /* And the way back out of the filter: the same two records, no filter. */
  await filter.getByRole("button", { name: "Show all quotes" }).click();
  await expect(orders.locator("[data-customer-filter]")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Completed quotes" })).toBeVisible();
  await expect(orders.locator(`tr[data-record="${first.id}"]`)).toHaveCount(1);

  /* The Orders tab still paints its own book, unchanged by the trip. */
  await openOrders(page);
  await expect(orders.locator("tr[data-record]").first()).toBeVisible();
});
