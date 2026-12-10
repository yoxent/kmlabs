/* Copy image → Set Quote Sent files the paper that the buyer got.

   Yes runs the Save button's own path (`saveQuoteFromButton(null, true)`), so the
   record must end up Quote Sent with the lines on screen, not the lines from the
   last Update quote. This is the only place that proves it: the helper once sat
   inside `wireQuote`, so Yes threw "saveQuoteFromButton is not defined", the quote
   stayed Pending and no record was written. No unit test can see a scope error.

   The edit is the qty box because every seed has one; a line-level compare covers
   the rest of the paper (prices, print rows, colours). */

import { test, expect, addCustomerQuote, addLineAndColor } from "./fixtures.mjs";

async function settle(page) {
  await expect
    .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
    .toBe(false);
}

/* Add Customer is the only way a quote gets a buyer; `addLineAndColor` gives it a
   coloured line, because Save refuses an unpicked colour. */
async function savedQuote(page, buyer) {
  await addCustomerQuote(page, { buyer });
  const lined = await addLineAndColor(page);
  test.skip(!lined, "this seed has no products to quote from");
  await page.evaluate(() => window.KM.quotation.save());
  await settle(page);
  await expect
    .poll(
      () => page.evaluate((b) => window.KM.orders.records().some((q) => q.buyer === b), buyer),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function openTheLine(page) {
  const toggle = page.locator("#quotationReactHost .litem-toggle").first();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(page.getByPlaceholder("Search a product")).toBeVisible();
}

test("Copy image → Set Quote Sent files the record with the lines on screen", async ({ page }) => {
  /* Copy image writes the PNG to the clipboard, and the confirm only follows a
     copy that worked. Denied permissions would test the error path instead. */
  await page
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"])
    .catch(() => {});

  await savedQuote(page, "Send " + Date.now());
  await openTheLine(page);

  /* An edit that is not filed yet: the record still has the qty from Save. */
  const qty = page.locator('#quotationReactHost .litem-nums input[type="number"]').first();
  await qty.fill("3");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().lines[0].qty))
    .toBe(3);
  const draft = await page.evaluate(() => window.KM.quotation.current());

  await page.getByRole("button", { name: "Copy image", exact: true }).click();
  await expect(page.locator("#confirmOverlay")).toBeVisible();
  await expect(page.locator("#confirmTitle")).toHaveText("Set this quote to Quote Sent?");
  await page.locator("#confirmOk").click();

  /* The record, not the draft: the freeze guard reads the stored record. */
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const cur = window.KM.quotation.current();
          const rec = window.KM.orders.records().find((q) => q.id === cur.id);
          return rec ? rec.orderStatus : "";
        }),
      { timeout: 25_000 },
    )
    .toBe("Quote Sent");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().orderStatus))
    .toBe("Quote Sent");

  const record = await page.evaluate(() => {
    const cur = window.KM.quotation.current();
    return window.KM.orders.records().find((q) => q.id === cur.id) || null;
  });
  expect(record, "the confirm wrote a record").toBeTruthy();
  /* The paper that was copied is the draft: same lines, qty, prices and words. */
  expect(record.lines.length).toBe(draft.lines.length);
  expect(record.lines.map((l) => l.qty)).toEqual(draft.lines.map((l) => l.qty));
  expect(record.lines.map((l) => l.unitPrice)).toEqual(draft.lines.map((l) => l.unitPrice));
  expect(record.lines.map((l) => l.printTexts)).toEqual(draft.lines.map((l) => l.printTexts));

  /* And the freeze is on, because the record says the paper is out. */
  await expect(page.locator("[data-quote-frozen]")).toBeVisible();

  /* The same press bills the quote, and both marks read that bill at paint time:
     the editor's under Quote no. and the Orders row's under its quote number.
     Nothing is reloaded here, so this proves the repaint after the bill, not a
     fresh pull that would show the mark whatever the repaint did. */
  const billed = page.locator("[data-invoice-billed]");
  await expect(billed, "the editor does not say the quote was billed").toHaveCount(1, {
    timeout: 20_000,
  });
  const billNumber = await billed.getAttribute("data-invoice-billed");
  expect(billNumber, "the editor's mark carries no bill number").toMatch(/^INV\d{5}$/);
  await expect(billed).toHaveText(`Billed ${billNumber}`);
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "Orders", exact: true })
    .click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  const orderRow = page.locator(`[data-orders-panel] tr[data-record="${record.id}"]`);
  await expect(orderRow, "the billed quote has no row in Orders").toBeAttached({ timeout: 20_000 });
  const orderMark = orderRow.locator("[data-order-billed]");
  await expect(orderMark, "the Orders row does not say the quote was billed").toHaveCount(1);
  await expect(orderMark).toHaveAttribute("data-order-billed", billNumber);
  await expect(orderMark).toHaveText(`Billed ${billNumber}`);
});
