/* Copy image copies the paper and changes nothing else.

   This spec began as the send confirm. Up to 2026-12-13 Copy image asked "Set
   this quote to Quote Sent?", and its Yes filed the record through the Save path
   and issued the bill. The shop's owner dropped that question with the frozen
   paper: Copy image and Download PNG now put the PNG out and nothing more. So the
   claim this file pins is the new one — no dialog, no status change, no bill, and
   the record keeps the lines its last save stored while the screen keeps the edit
   that has not been filed.

   No unit test can see this: the blob's own handler is the only place the press
   is wired, and a scope error there once left the quote Pending.

   The clipboard is granted here, because a refused write downloads the file
   instead, which is a different path with a different toast. */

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
  test.skip(!(await addLineAndColor(page)), "this seed has no products to quote from");
  await page.evaluate(() => window.KM.quotation.save());
  await settle(page);
  await expect
    .poll(
      () => page.evaluate((b) => window.KM.orders.records().some((q) => q.buyer === b), buyer),
      { timeout: 20_000 },
    )
    .toBe(true);
}

test("Copy image copies the paper and changes no status", async ({ page }) => {
  await page
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"])
    .catch(() => {});

  await savedQuote(page, "Copy " + Date.now());

  /* One edit that is not filed yet, so a copy that filed the screen would show. */
  const toggle = page.locator("#quotationReactHost .litem-toggle").first();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  const qty = page.locator('#quotationReactHost .litem-nums input[type="number"]').first();
  await qty.fill("3");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().lines[0].qty))
    .toBe(3);

  const before = await page.evaluate(() => {
    const cur = window.KM.quotation.current();
    return window.KM.orders.records().find((q) => q.id === cur.id) || null;
  });
  expect(before, "the quote was saved").toBeTruthy();

  await page.getByRole("button", { name: "Copy image", exact: true }).click();
  await expect(page.locator("#toast")).toContainText(/image copied|downloaded the PNG/i);

  /* Nothing asked, and nothing moved: the paper is still Pending, no bill exists,
     and the record still holds the lines the last save stored. */
  await expect(page.locator("#confirmOverlay")).toBeHidden();
  const after = await page.evaluate(async () => {
    const cur = window.KM.quotation.current();
    const reply = await fetch("/api/state");
    const { state } = await reply.json();
    const record = (state?.quotes || []).find((q) => q.id === cur.id) || null;
    return {
      status: record ? record.orderStatus : "",
      qty: ((record?.lines || [])[0] || {}).qty,
      bills: (state?.invoices || []).filter((inv) => inv.quoteId === cur.id).length,
      draftQty: window.KM.quotation.current().lines[0].qty,
    };
  });
  expect(after.status, "Copy image changed the status").toBe("Pending");
  expect(after.qty, "Copy image filed the unsaved line").toBe(before.lines[0].qty);
  expect(after.bills, "Copy image issued a bill").toBe(0);
  expect(after.draftQty, "the copy dropped the screen's edit").toBe(3);
});
