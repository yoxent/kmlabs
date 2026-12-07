/* The filtered empty state: a directory row whose quotes are all finished.

   Clicking such a row still opens Quotes mode filtered by that buyer, and the
   completed filter the quote list keeps on by default leaves nothing to paint.
   An empty table under a filter reads as lost data unless something names the
   buyer and offers the way back, so that case has its own empty state — and
   this is the only spec that renders it.

   It finds its buyer by walking the directory, so it runs on a copy of the live
   book as well as on the committed catalogue (whose one quote is delivered). A
   book with no fully finished buyer skips: there is no such state to paint.

   The state is detected as "a filter with no rows under it", not by the empty
   box, so deleting the box fails this test instead of skipping it.

   Nothing here is part of the customers-mode swap; that flow has its own spec. */

import { test, expect, openOrders } from "./fixtures.mjs";

const segment = (page, name) =>
  page.getByRole("group", { name: "Orders or customers" }).getByRole("button", { name, exact: true });

const panel = (page) => page.locator("[data-orders-panel]");

test("a buyer whose quotes are all finished names itself and offers Show completed", async ({ page }) => {
  await openOrders(page);
  /* The completed filter is a persisted preference, so another spec may have
     left it on, which would make every buyer look open. Start hidden. */
  await page.evaluate(() => window.__kmlabsShop.orders.setShowCompleted(false));

  await segment(page, "Customers").click();
  await expect(panel(page)).toHaveAttribute("data-orders-mode", "customers");

  /* Which buyer is the finished one is the record's business, not a name this
     file should hardcode. Walk the rows and read the state each produces. */
  const rows = panel(page).locator("tr[data-customer]");
  const total = await rows.count();
  const emptyBox = panel(page).locator("[data-customer-filter-empty]");
  let found = false;

  for (let i = 0; i < total && !found; i += 1) {
    const row = rows.nth(i);
    const name = ((await row.getByRole("button").first().getAttribute("aria-label")) || "")
      .replace(/^Show quotes for /, "");
    await row.click();
    await expect(panel(page)).toHaveAttribute("data-orders-mode", "quotes");

    const strip = panel(page).locator("[data-customer-filter]");
    const records = panel(page).locator("tr[data-record]");
    if ((await strip.count()) === 1 && (await records.count()) === 0) {
      found = true;

      /* The filter is on screen and named, the list is empty, and the state
         says which buyer and which filter left it that way. */
      await expect(strip).toBeVisible();
      await expect(strip).toContainText(name);
      await expect(emptyBox).toHaveCount(1);
      await expect(emptyBox).toContainText(`No open quotes for ${name}`);

      /* Its button is the same way out the ordinary empty state offers: the
         finished record comes back, still under the same filter. */
      await emptyBox.getByRole("button", { name: "Show completed", exact: true }).click();
      await expect(strip).toBeVisible();
      await expect(records).toHaveCount(1);

      /* Leave the shared book the way it was found. */
      await strip.getByRole("button", { name: "Show all quotes" }).click();
      await expect(panel(page).locator("[data-customer-filter]")).toHaveCount(0);
      break;
    }

    /* That buyer still has open work: leave the filter and try the next row. */
    await panel(page).getByRole("button", { name: "Show all quotes" }).click();
    await segment(page, "Customers").click();
  }

  await page.evaluate(() => window.__kmlabsShop.orders.setShowCompleted(false));
  test.skip(!found, "this book has no buyer whose quotes are all finished");
});
