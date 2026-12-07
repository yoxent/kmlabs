/* The saved-quote picker is the one place a record is loaded into the editor
   without a reload, and nothing else in the suite presses it.

   `openSavedQuoteById` is the seam: it replaces `state.current` with a copy of
   the record and repaints the editor. A repaint that missed a field would leave
   the screen showing the quote that was open before — and the payments are the
   part most likely to be missed, because they live in a list that is rebuilt
   from the record rather than from boxes already on screen.

   Two quotes are written through the app, one with a down payment and one
   without, and the picker is used to swap between them. The copy is the e2e one,
   so nothing here touches a real book. */

import { test, expect, colorTheLine, newDraftWithLine, openQuotation, storedQuoteByBuyer } from "./fixtures.mjs";

const toolbar = (page, name) =>
  page.locator("[data-quotation-toolbar]").getByRole("button", { name, exact: true });

const picker = (page) => page.locator("#qSavedSearchReact");
const pickerRow = (page, text) =>
  page.locator("#qSavedListReact button").filter({ hasText: text }).first();

test("picking a saved quote repaints the editor and its payments", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const stamp = Date.now();
  const paidBuyer = `E2e Picker Paid ${stamp}`;
  const emptyBuyer = `E2e Picker Empty ${stamp}`;

  /* The first quote is saved, then paid: its ledger is what a pick has to
     paint. */
  await page.locator("#qBuyerReact").fill(paidBuyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(paidBuyer);
  await toolbar(page, "Save quote").click();

  let paidQuote = null;
  await expect
    .poll(
      async () => {
        paidQuote = await storedQuoteByBuyer(page, paidBuyer);
        return paidQuote ? paidQuote.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");

  const dp = Number(await page.locator("#qDownPaymentDueReact").inputValue());
  expect(dp).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Add payment", exact: true }).click();
  await page.getByLabel("Payment amount").fill(String(dp));
  await page.getByLabel("Payment date").fill("2026-12-01");
  await page.getByLabel("Payment date").press("Tab");
  await toolbar(page, "Update quote").click();

  await expect
    .poll(
      async () => {
        const stored = await storedQuoteByBuyer(page, paidBuyer);
        const row = (stored?.payments || [])[0] || {};
        return stored ? `${(stored.payments || []).length}|${row.amount}|${stored.payStatus}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe(`1|${dp}|DP paid`);

  /* The second quote is saved empty and left open, so the picker has to swap
     two records rather than load into a blank draft. */
  await toolbar(page, "New quote").click();
  await page.locator("#confirmOk").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const q = window.KM.quotation.current();
        return `${q.buyer || ""}|${(q.lines || []).length}`;
      }),
    )
    .toBe("|0");
  await page.evaluate(() => {
    const products = window.KM.state().products;
    window.KM.quotation.addLine(products[0].id, 1);
  });
  await colorTheLine(page);
  await page.locator("#qBuyerReact").fill(emptyBuyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(emptyBuyer);
  await toolbar(page, "Save quote").click();

  let emptyQuote = null;
  await expect
    .poll(
      async () => {
        emptyQuote = await storedQuoteByBuyer(page, emptyBuyer);
        return emptyQuote ? emptyQuote.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");

  /* The state the pick has to change: the empty quote is on screen. */
  await expect(page.getByLabel("Payment amount")).toHaveCount(0);
  await expect(page.locator("#qPayStatusReact")).toHaveValue("Pending");

  /* Pick the paid quote by its buyer name. */
  await picker(page).click();
  await expect(page.locator("#qSavedListReact")).toBeVisible();
  await picker(page).fill(paidBuyer);
  await pickerRow(page, paidBuyer).click();

  await expect(page.locator("#qBuyerReact")).toHaveValue(paidBuyer);
  await expect(page.getByLabel("Payment amount"), "the paid row is painted").toHaveCount(1);
  await expect(page.getByLabel("Payment amount")).toHaveValue(String(dp));
  await expect(page.getByLabel("Payment date")).toHaveValue("2026-12-01");
  await expect(page.locator("#qPayStatusReact")).toHaveValue("DP paid");
  /* And the draft the box was painted from is that record, not a blend. */
  await expect
    .poll(() =>
      page.evaluate(() => {
        const q = window.KM.quotation.current();
        return `${q.id}|${(q.payments || []).length}`;
      }),
    )
    .toBe(`${paidQuote.id}|1`);

  /* Back to the empty one: the same pick the other way, so a paint that only
     ever adds rows cannot pass. */
  await picker(page).click();
  await picker(page).fill(emptyBuyer);
  await pickerRow(page, emptyBuyer).click();

  await expect(page.locator("#qBuyerReact")).toHaveValue(emptyBuyer);
  await expect(page.getByLabel("Payment amount"), "the empty ledger stays empty").toHaveCount(0);
  await expect(page.locator("#qPayStatusReact")).toHaveValue("Pending");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const q = window.KM.quotation.current();
        return `${q.id}|${(q.payments || []).length}`;
      }),
    )
    .toBe(`${emptyQuote.id}|0`);
});
