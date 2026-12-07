/* The payment ledger commits on blur, and the Orders month preview follows it.

   The model tests own the derived status: a payment at the down-payment figure
   reads "DP paid", one at the total reads "Fully Paid". What they cannot check
   is the seam that actually loses money when it breaks — the amount box holds
   focus while someone types, the write is deferred, and the commit happens when
   the box loses focus. A blur that rebuilds the row before reading it would drop
   the figure or snap it back, and no unit test would notice.

   Three things are read from the page here, none of them through the model:
   the ledger row after the boxes are left, the Orders month preview (the quote
   moves out of "No DP date" into the month its DP was stamped), and the stored
   record after a reload. The buttons and inputs are the ones a person uses;
   `window.KM` is reached to open a tab, to read the draft and `dirty` the page
   holds, and to ask `sync.pull()` for a reply by hand.

   A second test covers the one amount the ledger questions on blur — neither
   the down payment nor the total — where Revert has to put the prior figure
   back and Keep has to commit the new one.

   A third removes a row. Removal is the one ledger edit that can leave a
   status behind: taken off the draft, the order still reads paid until the
   status re-derives from the rows that are left. And the save reads the hidden
   vanilla rows, so a mirror that kept the removed row would bring it back.

   A fourth is the same question on a row that held no figure before focus:
   there is nothing to go back to, so Revert is not offered and Keep is the
   only answer — which still has to commit.

   A fifth pulls the shared copy onto a row that is not saved yet, in three
   windows: the row added and empty, the amount typed while the box still has
   focus, and a keystroke landing while a pull is already on the wire. The row
   survives because `draftAfterAdopt` keeps a draft that differs from the
   record; with that rule disabled the same window loses the row and the save
   stores a quote with no payments, which is the shape of one composed run's
   failure.

   A sixth asks the save side of the same question. `saveQuote()` repaints the
   hidden `#qPaymentList` from the draft and then reads the rows back out of it,
   so a repaint that folded no row in would store a quote with no payments while
   the draft is right. The mirror is emptied before the save to put that case in
   front of it; the record and the repainted mirror are both read afterwards.

   A seventh is the write itself. A save refused because the revision moved is
   re-sent after the page re-fetches the shared copy, and that retry used to keep
   the reply's record for a quote the server already held — so a payment row that
   existed only here was dropped by the retry meant to save it, leaving the record
   with no payments and the draft right. The refuser is one extra full-state write
   from this page's own session, held in front of the blur that commits the new
   row; the row under test is a second one the record never had, since a reply
   that merely omits a row the store already holds would pass without proving
   anything.

   The copy is the e2e one, so nothing here touches a real book. */

import {
  test,
  expect,
  holdNextWrite,
  newDraftWithLine,
  openOrders,
  openQuotation,
  reloadShop,
  storedQuoteByBuyer,
} from "./fixtures.mjs";

const monthSelect = (page) =>
  page.locator('[data-orders-panel] [aria-label="Month by DP paid"]');

/* The month the shop will stamp, in the shop's own local-time form. */
function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/* The preview's own label carries the bucket size: "December 2026 (3)". */
async function monthCount(page, key) {
  const option = monthSelect(page).locator(`option[value="${key}"]`);
  if ((await option.count()) === 0) return 0;
  const text = String((await option.first().textContent()) || "");
  const found = /\((\d+)\)\s*$/.exec(text);
  return found ? Number(found[1]) : 0;
}

/* The month card, found from its picker: the nearest rounded container above the
   select. Its "Orders" figure is the same bucket count the option label shows. */
function monthCard(page) {
  return monthSelect(page).locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
}

async function storedQuote(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

/* One ledger as a flat string: the row count, then each picked field. A pick is
   a row index and a field, so a two-row ledger reads `2|40|40`, and a row that is
   not there reads `undefined` — spelled out, because `join` would render it as an
   empty string and make a missing row look like a blank one. The draft and the
   record are read into the same shape, so a failing poll names both. */
const ledger = (rows, picks) =>
  [`${rows.length}`, ...picks.map(([index, field]) => `${(rows[index] || {})[field]}`)].join("|");

/* The ledger the editor holds, before anything is saved. */
async function draftLedger(page, picks) {
  const rows = await page.evaluate(() =>
    (window.KM.quotation.current().payments || []).map((row) => ({
      amount: row.amount,
      date: row.date,
    })),
  );
  return ledger(rows, picks);
}

/* The ledger the server holds. */
async function storedLedger(page, id, picks) {
  const stored = await storedQuote(page, id);
  return stored ? ledger(stored.payments || [], picks) : "";
}

/* Setup for the two edit tests below: a saved quote with one line and its down
   payment already in the ledger, left open on the quotation tab.

   Every step is one a person takes, and they are all written out here rather
   than in the tests — typed buyer, Save quote, Add payment, the DP figure, a
   date, Update quote — so a test reads from the row this stored. It asserts the
   row reached the server, since that is the state both tests edit; the dialog,
   the revert and the derived status belong to those tests, not to this. */
async function savedQuoteWithDownPayment(page, label) {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const buyer = `E2e ${label} ${Date.now()}`;
  await page.locator("#qBuyerReact").fill(buyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(buyer);
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Save quote", exact: true })
    .click();

  let saved = null;
  await expect
    .poll(
      async () => {
        saved = await storedQuoteByBuyer(page, buyer);
        return saved ? saved.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");

  const dp = Number(await page.locator("#qDownPaymentDueReact").inputValue());
  expect(dp, "the copy's quote has a down payment to pay").toBeGreaterThan(0);

  await page.getByRole("button", { name: "Add payment", exact: true }).click();
  await page.getByLabel("Payment amount").fill(String(dp));
  await page.getByLabel("Payment date").fill("2026-12-01");
  await page.getByLabel("Payment date").press("Tab");

  /* The row has to be in the draft before the save, and this is checked there
     rather than only in the record: one composed run stored the quote with no
     payments at all after 20s, which no longer wait can repair. If this line
     ever fails, the row was lost while typing; if the record poll below fails
     while this one passed, the write dropped it. */
  await expect.poll(() => draftLedger(page, [[0, "amount"]])).toBe(`1|${dp}`);

  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();
  await expect
    .poll(() => storedLedger(page, saved.id, [[0, "amount"]]), { timeout: 20_000 })
    .toBe(`1|${dp}`);

  return { id: saved.id, dp };
}

test("a payment typed and blurred commits, and the month preview follows it", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const buyer = `E2e Payments ${Date.now()}`;
  const month = currentMonthKey();

  await page.locator("#qBuyerReact").fill(buyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(buyer);

  /* Saved through the toolbar, like a person would: a payment is an edit to a
     record, and a draft is device-local until Save. */
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Save quote", exact: true })
    .click();

  let saved = null;
  await expect
    .poll(
      async () => {
        saved = await storedQuoteByBuyer(page, buyer);
        return saved ? saved.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");
  /* Unpaid, the quote has no DP date, so it is not in any month bucket yet.
     Read the bucket before the payment: adding this quote to it is the change
     this test wants to see, so a count already there has to be subtracted. */
  await openOrders(page);
  const countBefore = await monthCount(page, month);

  await openQuotation(page);
  await expect(page.locator("#qBuyerReact")).toHaveValue(buyer);

  await page.getByRole("button", { name: "Add payment", exact: true }).click();

  const amount = page.getByLabel("Payment amount");
  const day = page.getByLabel("Payment date");
  await expect(amount).toHaveCount(1);

  /* The down payment is the one figure that raises no confirmation, so the
     amount check stays out of this file's way. It also derives a real status
     ("DP paid") rather than leaving the order at Pending. */
  const dp = Number(await page.locator("#qDownPaymentDueReact").inputValue());
  expect(dp).toBeGreaterThan(0);

  /* Typing only touches the draft while the box holds focus. */
  await amount.fill(String(dp));
  await expect
    .poll(() => page.evaluate(() => ((window.KM.quotation.current().payments || [])[0] || {}).amount))
    .toBe(dp);

  /* Focusing the date leaves the amount box, which is the deferred commit; then
     the date itself is typed and left the same way. */
  await day.fill("2026-12-01");
  await day.press("Tab");

  /* The blur kept both figures on the draft and derived the status from them. */
  await expect
    .poll(() =>
      page.evaluate(() => {
        const q = window.KM.quotation.current();
        const row = (q.payments || [])[0] || {};
        return `${row.amount}|${row.date}|${q.payStatus}`;
      }),
    )
    .toBe(`${dp}|2026-12-01|DP paid`);

  /* Update quote is what puts the record on the server — and it reads the same
     boxes the blur just left, so a lost figure would go missing here too. */
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();

  await expect
    .poll(
      async () => {
        const stored = await storedQuote(page, saved.id);
        const row = (stored?.payments || [])[0] || {};
        return stored ? `${(stored.payments || []).length}|${row.amount}|${row.date}|${stored.payStatus}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe(`1|${dp}|2026-12-01|DP paid`);

  /* The preview buckets by the day the payment status was stamped, which is
     today, so the quote belongs to this month now. */
  const stored = await storedQuote(page, saved.id);
  const stamped = String(stored?.statusDates?.payment?.["DP paid"] || "");
  expect(stamped, "the DP status was stamped with a day").not.toBe("");
  expect(stamped.slice(0, 7)).toBe(month);

  await openOrders(page);
  /* The picker's own selection rule is sticky, so choose the month explicitly
     rather than assuming the preview landed on it. */
  await monthSelect(page).selectOption(month);
  await expect(monthSelect(page)).toHaveValue(month);
  expect(await monthCount(page, month)).toBe(countBefore + 1);

  const cardOrders = monthCard(page)
    .locator("div")
    .filter({ hasText: /^Orders$/ })
    .first()
    .locator("xpath=..")
    .locator("div")
    .nth(1);
  await expect(cardOrders).toHaveText(String(countBefore + 1));

  const orderRow = page.locator(`[data-orders-panel] tr[data-record="${saved.id}"]`);
  await expect(orderRow).toHaveCount(1);
  await expect(orderRow).toContainText("DP paid");

  /* The reload is the test: the ledger, the status and the bucket all have to
     come back from the server. */
  await reloadShop(page);
  await openOrders(page);

  await expect(page.locator(`[data-orders-panel] tr[data-record="${saved.id}"]`)).toContainText("DP paid");
  await monthSelect(page).selectOption(month);
  expect(await monthCount(page, month)).toBe(countBefore + 1);

  await openQuotation(page);
  const reopened = await page.evaluate((id) => {
    const q = window.KM.quotation.open(id);
    if (!q) return null;
    const row = (q.payments || [])[0] || {};
    return { count: (q.payments || []).length, amount: row.amount, date: row.date, payStatus: q.payStatus };
  }, saved.id);
  expect(reopened, "the paid quote is still in the record").not.toBeNull();
  expect(reopened.count).toBe(1);
  expect(reopened.amount).toBe(dp);
  expect(reopened.date).toBe("2026-12-01");
  expect(reopened.payStatus).toBe("DP paid");

  /* And the editor paints the stored row and the derived status, so the boxes
     are not a value that lives only in the model. */
  await expect(page.getByLabel("Payment amount")).toHaveValue(String(dp));
  await expect(page.getByLabel("Payment date")).toHaveValue("2026-12-01");
  await expect(page.locator("#qPayStatusReact")).toHaveValue("DP paid");
});

/* An amount that is neither the down payment nor the order total is the one
   figure the ledger asks about. The dialog only offers Revert when the row held
   a figure before the box was focused, so this test stores the down payment
   first and then types a peso more.

   Both outcomes are the same keystrokes up to the dialog, which is why they live
   in one test: cancel must put the prior figure back, and confirm must keep the
   new one and commit it. A revert that restores the field but not the draft, or
   a confirm that closes the dialog without committing, both fail here. */
test("an odd amount asks before it commits, and Revert restores the prior figure", async ({ page }) => {
  /* The setup is a stored DP; the edit under test is the amount typed below. */
  const { id, dp } = await savedQuoteWithDownPayment(page, "Ledger Check");

  const amount = page.getByLabel("Payment amount");
  const priorText = await amount.inputValue();
  const odd = dp + 1;
  /* The stored figure the revert has to come back to. */
  expect(Number(priorText)).toBe(dp);

  const dialog = page.locator("#confirmOverlay");
  await amount.fill(String(odd));
  await amount.press("Tab");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#confirmTitle")).toHaveText("Payment differs from the down payment");
  await expect(page.locator("#confirmCancel")).toHaveText("Revert");
  await expect(page.locator("#confirmOk")).toContainText("Keep");

  /* Revert: the box goes back to what it held before focus, and the draft with
     it. The record is untouched either way — nothing was saved. */
  await page.locator("#confirmCancel").click();
  await expect(dialog).toBeHidden();
  await expect(amount).toHaveValue(priorText);
  await expect
    .poll(() => page.evaluate(() => ((window.KM.quotation.current().payments || [])[0] || {}).amount))
    .toBe(dp);

  /* The same figure again, kept this time: the question is the only thing
     between the box and the commit. */
  await amount.fill(String(odd));
  await amount.press("Tab");
  await expect(dialog).toBeVisible();
  await page.locator("#confirmOk").click();
  await expect(dialog).toBeHidden();
  /* Keep closes the question; the record read below is what proves the typed
     figure survived it. */

  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();
  await expect
    .poll(() => storedLedger(page, id, [[0, "amount"]]), { timeout: 20_000 })
    .toBe(`1|${odd}`);

  /* And the record after a reload, so the figure read back is the one the
     server kept rather than the draft that wrote it. */
  await reloadShop(page);
  await openQuotation(page);
  const reopened = await page.evaluate((quoteId) => {
    const q = window.KM.quotation.open(quoteId);
    if (!q) return null;
    const row = (q.payments || [])[0] || {};
    return { count: (q.payments || []).length, amount: row.amount, payStatus: q.payStatus };
  }, id);
  expect(reopened, "the quote is still in the record").not.toBeNull();
  expect(reopened.count).toBe(1);
  expect(reopened.amount).toBe(odd);
  expect(reopened.payStatus).toBe("DP paid");
});

/* A new row is blank, so the question has only one answer. The row under test
   is the second instalment: `canAddPayment` refuses a blank row above a paid
   one, so the helper's stored DP has to come first. */
test("a payment with no figure before it asks once, and Keep commits", async ({ page }) => {
  const { id, dp } = await savedQuoteWithDownPayment(page, "No Prior");

  await page.getByRole("button", { name: "Add payment", exact: true }).click();
  const row = page.getByLabel("Payment amount").nth(1);
  await expect(page.getByLabel("Payment amount"), "the new row is the second").toHaveCount(2);
  await expect(row, "a new row holds no figure").toHaveValue("");

  /* Neither the down payment nor the total, so the row is questioned. */
  const part = Math.round((dp - 1) * 100) / 100;
  expect(part).toBeGreaterThan(0);

  const dialog = page.locator("#confirmOverlay");
  await row.fill(String(part));
  await row.press("Tab");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#confirmTitle")).toHaveText("Payment differs from the down payment");
  /* No prior figure, so there is no Revert to offer. */
  await expect(page.locator("#confirmCancel")).toBeHidden();
  await expect(page.locator("#confirmOk")).toContainText("Keep");

  /* Keep leaves the typed figure where typing put it, and Update quote is what
     puts it in the record. Typing already wrote the draft, so the record below is
     what proves the dialog did not revert it; the hidden Revert above is the
     assertion that owns the branch. */
  await page.locator("#confirmOk").click();
  await expect(dialog).toBeHidden();

  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();
  await expect
    .poll(
      async () => {
        const stored = await storedQuote(page, id);
        const saved = (stored?.payments || [])[1] || {};
        return stored ? `${(stored.payments || []).length}|${saved.amount}|${stored.payStatus}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe(`2|${part}|DP paid`);
});

/* The row is added and committed first, because removing a row that was never
   saved would prove nothing about the record. */
test("removing a payment row re-derives the status and the removal sticks", async ({ page }) => {
  /* Setup: the DP is already stored, so the removal below is a real edit. */
  const { id } = await savedQuoteWithDownPayment(page, "Remove Payment");

  /* Count and status: the status is the quote's own field, which the row helper
     above cannot pick. Named for what it reads so it does not shadow it. */
  const payCountAndStatus = async () => {
    const stored = await storedQuote(page, id);
    return stored ? `${(stored.payments || []).length}|${stored.payStatus}` : "";
  };

  /* The status the removal has to overturn, read from the server. */
  await expect.poll(payCountAndStatus, { timeout: 20_000 }).toBe("1|DP paid");

  /* The × on the row, not the bridge: a row removed in the model but left on
     screen would still be the row the next save reads. */
  await page.getByRole("button", { name: "Remove payment", exact: true }).click();

  await expect(page.getByLabel("Payment amount")).toHaveCount(0);
  await expect(page.locator("#qPayStatusReact")).toHaveValue("Pending");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const q = window.KM.quotation.current();
        return `${(q.payments || []).length}|${q.payStatus}`;
      }),
    )
    .toBe("0|Pending");

  /* A save that read a stale mirror would write the row back here. */
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();
  await expect.poll(payCountAndStatus, { timeout: 20_000 }).toBe("0|Pending");

  /* And the reload: the record carries no payment row, so the editor paints
     none — and the status it derives from an empty ledger. */
  await reloadShop(page);
  await openQuotation(page);
  const reopened = await page.evaluate((quoteId) => {
    const q = window.KM.quotation.open(quoteId);
    if (!q) return null;
    return { count: (q.payments || []).length, payStatus: q.payStatus };
  }, id);
  expect(reopened, "the quote is still in the record").not.toBeNull();
  expect(reopened.count).toBe(0);
  expect(reopened.payStatus).toBe("Pending");
});

/* A pull may not land on top of a payment row that has not been saved.

   The row is unsaved work twice over: between Add payment and the first
   keystroke (the record has it only as an empty row the save compacts away), and
   while the amount box holds focus (the write is deferred to the blur). A pull
   in either window that adopted the stored record would take the row with it,
   and the next save would store a quote with no payments at all — which is the
   shape of one composed run's failure. `syncPull()` is called directly here, so
   a guard in the poll cannot hide the adoption rule behind it.

   The hidden `#qPaymentList` is not checked here: it is painted by
   `quotationMirrorToVanilla()` at the top of the save, so its content before a
   save says nothing about what the save will read. */
test("a pull cannot drop a payment row that is not saved yet", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const buyer = `E2e Pull ${Date.now()}`;
  await page.locator("#qBuyerReact").fill(buyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(buyer);
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Save quote", exact: true })
    .click();
  let saved = null;
  await expect
    .poll(
      async () => {
        saved = await storedQuoteByBuyer(page, buyer);
        return saved ? saved.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");
  expect(saved, "the quote was saved before a payment was added").not.toBeNull();

  const dp = Number(await page.locator("#qDownPaymentDueReact").inputValue());
  expect(dp, "the copy's quote has a down payment to pay").toBeGreaterThan(0);

  /* What the editor holds, and what the save will read. */
  const picks = [[0, "amount"]];
  await page.getByRole("button", { name: "Add payment", exact: true }).click();
  await expect.poll(() => draftLedger(page, picks)).toBe("1|0");

  /* Adding a row commits, and a pull asked for while that write is still queued
     is refused by the app. Wait for the push first, or the window under test is
     the queue rather than the adoption. `pull()` answers true only when it
     adopted a reply, so no assertion here can pass on a pull that did nothing. */
  await expect.poll(() => page.evaluate(() => window.KM.sync.dirty().flag)).toBe(false);

  /* Window one: the row exists and is empty. */
  expect(await page.evaluate(() => window.KM.sync.pull()), "the pull adopted a reply").toBe(true);
  expect(await draftLedger(page, picks), "an added row survives a pull before any typing").toBe(
    "1|0",
  );

  /* Window two: the amount is in the draft and the box still has focus, so the
     write is deferred and the record does not have it. The pull does land here —
     only the background poll's own guard keeps it out, and a reply already on the
     wire gets past that — so the adoption rule is the thing that has to keep the
     figure. Both the draft and the box are checked: a repaint that reset the
     focused box would be committed by the blur that follows, and that is exactly
     how a payment of 0 gets saved. */
  const amountBox = page.getByLabel("Payment amount");
  await amountBox.fill(String(dp));
  expect(await page.evaluate(() => window.KM.sync.pull()), "the pull adopted a reply").toBe(true);
  expect(await draftLedger(page, picks), "a typed amount survives a landed pull").toBe(`1|${dp}`);
  await expect(amountBox, "and the box still shows it").toHaveValue(String(dp));

  /* Window three: the pull is already on the wire when a keystroke lands, so a
     guard checked before the request left cannot help. The reply is held here so
     the keystroke is guaranteed to arrive in that window, and it stays in the
     amount box so nothing commits and moves the record. */
  await page.route("**/api/state", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await new Promise((done) => setTimeout(done, 1200));
    return route.continue();
  });
  await page.evaluate(() => {
    window.__kmlabsPullLanded = null;
    window.KM.sync.pull().then((adopted) => {
      window.__kmlabsPullLanded = adopted;
    });
  });
  await amountBox.focus();
  await amountBox.press("5");
  const typedDuringPull = Number(`${dp}5`);
  await expect
    .poll(() => page.evaluate(() => window.__kmlabsPullLanded), { timeout: 10_000 })
    .toBe(true);
  await page.unroute("**/api/state");
  expect(
    await draftLedger(page, picks),
    "a keystroke that landed while a pull was in flight survives it",
  ).toBe(`1|${typedDuringPull}`);
  await expect(amountBox, "and the box still shows it").toHaveValue(String(typedDuringPull));

  await amountBox.fill(String(dp));
  await page.getByLabel("Payment date").press("Tab");
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();
  await expect
    .poll(() => storedLedger(page, saved.id, picks), { timeout: 20_000 })
    .toBe(`1|${dp}`);
});

/* The save stores the rows it reads back out of the hidden mirror, not the ones
   the draft holds: `saveQuote()` repaints `#qPaymentList` from the model in
   `quotationMirrorToVanilla()` and then reads that DOM. A repaint that folded no
   row in — skipped, or painted from something other than the draft — would store
   a quote with no payments while the draft is right, which is the other shape
   one composed run's failure could take.

   Emptying the mirror puts the worst case in front of the save: the node holds
   no row at all. The record read afterwards is what the save stored, so this
   fails if the save trusts the mirror and passes only if it repaints it from the
   draft first. The draft is checked just before the click, so a draft that lost
   the row cannot pass on a record that happens to match it. */
test("a save stores the draft's payments, not a mirror that missed them", async ({ page }) => {
  const { id, dp } = await savedQuoteWithDownPayment(page, "Mirror");
  const day = "2026-12-01";
  const picks = [
    [0, "amount"],
    [0, "date"],
  ];
  /* The node the save reads. -1 says it is not in the page at all, which would
     make every window below read nothing and pass for the wrong reason. */
  const mirrorRows = () =>
    page.evaluate(() => {
      const root = document.getElementById("qPaymentList");
      return root ? root.querySelectorAll(".payment-row").length : -1;
    });
  const clearMirror = async () => {
    const left = await page.evaluate(() => {
      const root = document.getElementById("qPaymentList");
      if (root) root.innerHTML = "";
      return root ? root.querySelectorAll(".payment-row").length : -1;
    });
    return left;
  };
  const update = () =>
    page
      .locator("[data-quotation-toolbar]")
      .getByRole("button", { name: "Update quote", exact: true })
      .click();

  expect(await draftLedger(page, picks), "the helper's row is on the draft").toBe(
    `1|${dp}|${day}`,
  );

  /* A day only the box and the draft hold: typed, it stays on the draft while
     the record keeps the helper's day, so the figure below can only reach the
     record through this save. The mirror is then emptied and the save clicked;
     the click blurs the box, so the save runs with the mirror holding no row
     and nothing focused for a guard to protect. A save that read the mirror as
     it stands would store no payments at all. */
  const dateBox = page.getByLabel("Payment date");
  await dateBox.fill("2026-12-02");
  await expect(dateBox, "the box still holds the typed day").toHaveValue("2026-12-02");
  expect(await draftLedger(page, picks), "the typed day is on the draft").toBe(
    `1|${dp}|2026-12-02`,
  );
  expect(await clearMirror(), "the mirror under test holds no row").toBe(0);
  await update();
  expect(await mirrorRows(), "the save repainted the mirror from the draft").toBe(1);
  await expect
    .poll(() => storedLedger(page, id, picks), { timeout: 20_000 })
    .toBe(`1|${dp}|2026-12-02`);
});

/* A save the server refuses because the revision moved must still store what it
   carried.

   A refused write is re-sent after the page re-fetches and merges its records
   into the reply. For a quote the server already holds, that merge keeps the
   reply's copy and only pushes ids the reply lacks — so a payment row that is on
   this device and not yet in the record would be dropped by the retry meant to
   save it, leaving the record with no payments while the draft still shows the
   row. That is the shape of one composed run's failure, and it needs no second
   browser: the refuser here is one extra full-state write from this page's own
   session, made while the write the click starts is held in front of it.

   The route fixes the ordering. The first write the Update click produces is the
   blur's commit of the second row, and the route holds that one while the
   competing write commits at the revision the page read — so the commit arrives
   stale and its retry is the path under test. The save behind it goes through
   untouched. */
test("a save refused by a moved revision still stores the payment it carried", async ({ page }) => {
  const { id, dp } = await savedQuoteWithDownPayment(page, "Conflict");

  const picks = [
    [0, "amount"],
    [1, "amount"],
  ];

  /* The row the retry could lose has to be one the record does not already
     have, or a reply that omits it would still pass. So a second row is added
     and left unsaved: the server's copy of this quote has one payment, the draft
     has two. The DP figure raises no confirm (`paymentAmountCheck` only asks
     about the figure typed), so the blur below opens no dialog. */
  await page.getByRole("button", { name: "Add payment", exact: true }).click();
  await expect(page.getByLabel("Payment amount"), "the new row is the second").toHaveCount(2);
  await expect.poll(() => draftLedger(page, picks)).toBe(`2|${dp}|0`);
  /* A queued write from the add would be the one the route holds, so let it land
     first and let the record stay at one row. */
  await expect.poll(() => page.evaluate(() => window.KM.sync.dirty().flag)).toBe(false);
  expect(
    await storedLedger(page, id, [[0, "amount"]]),
    "the record still has one payment",
  ).toBe(`1|${dp}`);

  /* One extra full-state write from this page's own session, held in front of
     the blur's commit, so the commit arrives stale and its retry is the path
     under test. */
  const refuse = await holdNextWrite(page);

  /* The figure goes into the new row and the box keeps focus, so the record has
     still not heard about it. Clicking Update blurs the box first, and that
     blur's commit is the write the route holds. */
  await page.getByLabel("Payment amount").nth(1).fill(String(dp));
  await expect.poll(() => draftLedger(page, picks), "the retry's row is on the draft").toBe(
    `2|${dp}|${dp}`,
  );
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();

  /* Read before the record poll: a rival that never committed would leave the
     poll below passing on a save that took no conflict path. */
  await expect.poll(() => refuse.status(), { timeout: 20_000 }).toBe(200);
  await expect
    .poll(() => storedLedger(page, id, picks), { timeout: 20_000 })
    .toBe(`2|${dp}|${dp}`);
  await refuse.release();
});
