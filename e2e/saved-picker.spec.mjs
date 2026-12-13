/* The saved-quote picker is the one place a record is loaded into the editor
   without a reload, and nothing else in the suite presses it.

   `openSavedQuoteById` is the seam: it replaces `state.current` with a copy of
   the record and repaints the editor. A repaint that missed a field would leave
   the screen showing the quote that was open before — and the payments are the
   part most likely to be missed, because they live in a list that is rebuilt
   from the record rather than from boxes already on screen.

   Two quotes are written through the app, one with a down payment and one
   without, and the picker is used to swap between them. The copy is the e2e one,
   so nothing here touches a real book.

   Each phase is its own `test.step`, so a 60 s timeout names the phase that used
   the time instead of reporting an empty step and losing the trace with it. */

import { test, expect, addCustomerQuote, addLineAndColor, openQuotation, storedQuoteByBuyer } from "./fixtures.mjs";

/* This spec needs a clock of its own, and the shared copy is why.

   Every phase writes the whole book and waits for the page to repaint it, and
   that repaint grows with the book. Measured on this checkout, with the same
   spec and only the copy's size changed: `save the paid quote` took 3.0 s on
   the seeded catalogue (one quote) and 7.9 s on a copy holding 120 quotes, and
   the six phases together 10 s against 24.5 s. In the job this spec runs
   twentieth, after nineteen specs have added their quotes, so it took 40 s
   here — past the 60 s default, which is a budget for one screen, not for seven
   full-state writes and their repaints on a slower runner.

   Two minutes, and not one assertion below changes. A control that never
   appears still fails at the 10 s action timeout and a poll at its own 10 s, so
   a hang is still named by the thing that hung rather than by this clock; only
   the sum of slow, working steps reaches it. */
test.setTimeout(120_000);

const toolbar = (page, name) =>
  page.locator("[data-quotation-toolbar]").getByRole("button", { name, exact: true });

const picker = (page) => page.locator("#qSavedSearchReact");
const pickerRow = (page, text) =>
  page.locator("#qSavedListReact button").filter({ hasText: text }).first();

test("picking a saved quote repaints the editor and its payments", async ({ page }) => {
  const stamp = Date.now();
  const paidBuyer = `E2e Picker Paid ${stamp}`;
  const emptyBuyer = `E2e Picker Empty ${stamp}`;
  let paidQuote = null;
  let emptyQuote = null;

  await test.step("open the Quotation tab", async () => {
    await openQuotation(page);
  });

  const paidSave = await test.step("save the paid quote", async () => {
    /* The first quote is saved, then paid: its ledger is what a pick has to
       paint. A customer is created in Customers → Add Customer, which opens the
       quote that is named after it. */
    await addCustomerQuote(page, { buyer: paidBuyer });
    /* A copy with no product cannot quote. The step says so by its answer, and
       the skip below is read at test level: `test.skip` inside a step paints
       that step red as well as marking the test skipped. */
    if (!(await addLineAndColor(page))) return { noProducts: true };
    await toolbar(page, "Save quote").click();

    /* Ten seconds, not twenty. The read is a GET of the whole book, measured at
       27 ms on a copy holding 122 quotes, so a real server answers long before
       this. The allowance only decides which failure the run reports: at ten the
       poll's own "waiting for" line wins, at twenty a 60 s test clock can end the
       test first and name nothing. */
    await expect
      .poll(
        async () => {
          paidQuote = await storedQuoteByBuyer(page, paidBuyer);
          return paidQuote ? paidQuote.id : "";
        },
        { timeout: 10_000 },
      )
      .not.toBe("");

    const due = Number(await page.locator("#qDownPaymentDueReact").inputValue());
    expect(due).toBeGreaterThan(0);
    return { due };
  });
  test.skip(!!paidSave.noProducts, "the copy has no products to quote");
  const dp = paidSave.due;

  await test.step("record the down payment", async () => {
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
        { timeout: 10_000 },
      )
      .toBe(`1|${dp}|DP paid`);
  });

  const emptySave = await test.step("save the empty quote", async () => {
    /* The second quote is saved and left open, so the picker has to swap two
       records rather than load into a blank draft. */
    await addCustomerQuote(page, { buyer: emptyBuyer });
    if (!(await addLineAndColor(page))) return { noProducts: true };
    await toolbar(page, "Save quote").click();

    await expect
      .poll(
        async () => {
          emptyQuote = await storedQuoteByBuyer(page, emptyBuyer);
          return emptyQuote ? emptyQuote.id : "";
        },
        { timeout: 10_000 },
      )
      .not.toBe("");
    return {};
  });
  test.skip(!!emptySave.noProducts, "the copy has no products to quote");

  await test.step("pick the paid quote", async () => {
    /* The state the pick has to change: the empty quote is on screen. */
    await expect(page.getByLabel("Payment amount")).toHaveCount(0);
    await expect(page.locator("#qPayStatusReact")).toHaveValue("Pending");

    /* Pick the paid quote by its buyer name. */
    await picker(page).click();
    await expect(page.locator("#qSavedListReact")).toBeVisible();
    await picker(page).fill(paidBuyer);
    await pickerRow(page, paidBuyer).click();

    await expect(page.locator("[data-customer-picked]")).toContainText(paidBuyer);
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
  });

  await test.step("pick the empty quote back", async () => {
    /* The same pick the other way, so a paint that only ever adds rows cannot
       pass. */
    await picker(page).click();
    await picker(page).fill(emptyBuyer);
    await pickerRow(page, emptyBuyer).click();

    await expect(page.locator("[data-customer-picked]")).toContainText(emptyBuyer);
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
});
