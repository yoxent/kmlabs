/* A quote's money box is open whatever its status, and a row edit lands.

   Two claims, and each has to be pinned in the state that actually separated the
   old rule from the new one — checking the wrong state would have passed before
   the change and proved nothing.

     1. The box. `moneyOpen` was `!frozen || completedLocked`, and `frozen` was
        `quoteSentFrozen(q)`, which answered false for a completed order. So a
        *completed* quote already had an open box, and only a **sent quote that is
        not completed** was shut. `quoteIsCompleted` wants all three of sent, fully
        paid and delivered, so the first test sets the send and the payment and
        leaves delivery at its default: that is the state the freeze shut.

     2. The row edit. `mergeQuoteRecords` re-imposed the stored record for a
        completed order, keeping its ledger, so the store put a removed row back
        and the page toasted "every paid row stays on the order". Only a
        **completed** order can prove that path is gone, because that is the only
        state the old merge touched. That is the second test.

   Together they are the AGENTS.md rule: the payments box is open on every status,
   its rows save like any other field, and the pay word stays where it was saved,
   so money cannot reopen the order.

   The copy is the e2e one, so nothing here touches a real book. */

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  openQuotation,
  reloadShop,
} from "./fixtures.mjs";

/* The record as the server holds it, read raw rather than through the model. */
async function storedById(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

/* The three status words joined, so a poll names both what it got and what it
   waited for in one string. */
const trio = (q) => (q ? [q.orderStatus, q.payStatus, q.deliveryStatus].join("|") : "");

/* A saved quote with a line and one payment row, left open on Quotation with the
   fulfillment fold showing. `close` decides where it stops:

     "sent"      Fully Paid then the send, so the order is Quote Sent with delivery
                 left at its default — the state the old `quoteSentFrozen` shut
     "completed" Fully Paid, Delivered, then the send — the state the old merge
                 re-imposed a stored ledger for

   Fully Paid settles the ledger itself (`applyPayStatusShortcut` appends the
   shortfall), so a row exists to remove. The dropdowns write as they are picked
   (the peel's `setStatus`), which is why there is no Update press before closing:
   the send files the record in the same press. */
async function quoteInState(page, { close }) {
  await openQuotation(page);
  /* The buyer is only a label. Nothing is looked up by it: the save keeps the
     draft's id, so the record is read by id. Matching on the name meant
     `titleCaseName` (lib/shop-model.mjs, which capitalizes each word on save)
     turned "sent" into "Sent" and the exact match missed — that is what failed
     both tests the first time this ran. */
  const buyer = `E2e Money Closed ${Date.now()}`;
  await addCustomerQuote(page, { buyer });
  test.skip(!(await addLineAndColor(page)), "the copy has no products to quote");

  const id = await page.evaluate(async () => {
    await window.KM.quotation.save();
    return window.KM.quotation.current().id || "";
  });
  expect(id, "the quote was saved").toBeTruthy();
  /* The record, by id. Nothing waits on a name: `titleCaseName` rewrites the
     buyer on save, so an exact match on the typed name is what failed here the
     first time. */
  await expect
    .poll(async () => (await storedById(page, id))?.id || "", { timeout: 20_000 })
    .toBe(id);

  /* The fulfillment fold holds the three dropdowns and the money box; it stays
     shut on a blank Pending draft so Line items reach the first screen. */
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("fulfillment", true));

  await page.locator("#qPayStatusReact").selectOption("Fully Paid");
  if (close === "completed") {
    /* Delivered asks while production is still open; the press is what matters. */
    await page.locator("#qDeliveryStatusReact").selectOption("Delivered");
    if (await page.locator("#confirmOverlay").isVisible().catch(() => false)) {
      await page.locator("#confirmOk").click();
      await expect(page.locator("#confirmOverlay")).toBeHidden();
    }
  }
  await page.locator("#qOrderStatusReact").selectOption("Quote Sent");

  /* The state, read back from the server. `sent` must be sent and NOT delivered:
     that is what makes it incomplete, which is what `quoteSentFrozen` answered
     true for. Predict the delivery word rather than assert one, because a fresh
     quote's default is the model's business, not this spec's. */
  await expect
    .poll(
      async () => {
        const q = await storedById(page, id);
        return q ? [q.orderStatus, q.payStatus, q.deliveryStatus !== "Delivered"].join("|") : "";
      },
      { timeout: 20_000 },
    )
    .toBe(close === "completed" ? "Quote Sent|Fully Paid|false" : "Quote Sent|Fully Paid|true");

  const stored = await storedById(page, id);
  return { id, want: trio(stored) };
}

/* Re-open the stored record, so what the spec reads is the server's copy and not
   the draft that closed it. */
async function reopen(page, id) {
  await reloadShop(page);
  await openQuotation(page);
  await page.evaluate((quoteId) => window.KM.quotation.open(quoteId), id);
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("fulfillment", true));
}

test("a sent quote's money box is open, where the freeze used to shut it", async ({ page }) => {
  /* `sent`: Quote Sent and Fully Paid, delivery left at its default, so the
     record is not completed. `quoteSentFrozen` was true for exactly this, and the
     old snapshot set `frozen: true`, which disabled both boxes below. */
  const { id, want } = await quoteInState(page, { close: "sent" });
  await reopen(page, id);

  /* No `.first()`: the ledger spec pins that exactly one amount box is reachable
     (`toHaveCount(1)`), so a second one appearing means the vanilla list started
     rendering under the peel — a real fault, and strict mode names it. */
  await expect(page.getByLabel("Payment amount")).toBeEnabled();
  await expect(page.getByLabel("Payment date")).toBeEnabled();

  /* The record is untouched by reading it: this test is about the boxes. */
  expect(trio(await storedById(page, id)), "opening the record changed nothing").toBe(want);
});

test("a completed order takes a removed payment row, which the store used to put back", async ({ page }) => {
  const { id, want } = await quoteInState(page, { close: "completed" });

  const before = await storedById(page, id);
  const beforeRows = (before?.payments || []).length;
  expect(
    beforeRows,
    "picking Fully Paid settled the ledger, so there is a row to remove",
  ).toBeGreaterThan(0);

  await reopen(page, id);

  /* No `.first()`: strict mode is the guard. The blob's vanilla list carries the
     same aria-label, so a run where both are reachable fails loudly here instead
     of clicking whichever one happened to sort first. */
  const remove = page.getByRole("button", { name: "Remove payment", exact: true });
  await expect(remove).toBeEnabled();
  await remove.click();

  /* The draft first: a removal that never reached the draft would make the poll
     below pass on the stored count the page never sent. */
  await expect
    .poll(() => page.evaluate(() => (window.KM.quotation.current().payments || []).length))
    .toBe(beforeRows - 1);

  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();

  /* The line the old merge refused: it kept the stored rows and toasted
     "every paid row stays on the order", so this poll is what used to fail. */
  await expect
    .poll(async () => ((await storedById(page, id))?.payments || []).length, { timeout: 20_000 })
    .toBe(beforeRows - 1);

  /* And money moving does not reopen the order: the word is the record's, so a
     shorter ledger leaves it Fully Paid and Delivered. */
  await expect.poll(async () => trio(await storedById(page, id)), { timeout: 20_000 }).toBe(want);
});
