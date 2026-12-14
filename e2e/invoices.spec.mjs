/* Invoices: the bill a quote turns into, end to end.

   tests/invoice-model.test.mjs pins the freeze and the merge on their own. What it
   cannot see is a page: the sidebar, the saved-quote picker, a bill actually issued,
   the same quote refused a second time, and a reload proving the server kept it —
   none of that was proven outside a console call when this spec was written.

   One test walks the path in order, because every step reads what the one before
   wrote:
     1. A saved quote is seeded as a plain record through the state API with
        `baseRevision`: no product, no spool colour and no stock, because the bill
        copies the line's own title and amount and step 5 moves that same line
        price. The committed catalogue's one quote (`KM00001`) cannot serve: it is
        completed, so step 5 would rewrite the shared book's only order instead of a
        record the walk owns. The shared catalogue is left as it is.
     2. The sidebar reaches Invoices, and the seeded quote is offered by the picker.
     3. Issue invoice writes a row: `INV00001`-shaped number, the buyer, the quote's
        display number, and the quote's grand total.
     4. Open shows the bill read-only, its total equal to the row's.
     5. The quote's line price doubles on the server; after a reload the bill still
        reads the old total. A bill is frozen at issue, which is the whole reason the
        section exists.
     6. The quote's own editor and its Orders row both wear `Billed INV…`, so the
        shop sees a billed quote without opening Invoices.
     7. The same quote cannot be billed twice: the picker no longer offers it, and the
        bridge refuses it with a message.
     8. Void sits behind the row menu and asks in the shop's dialog first, with an
        optional reason typed in it; after the confirm the row reads `Void` with that
        reason, the open bill says `VOID` with it too, and the server holds both.
     9. The voided bill no longer blocks its quote: the picker offers it again, and
        the void's note offers the replacement. The quote's total moved in step 5,
        so that press asks first, with both figures, and the replacement takes the
        next number.
    10. That replacement is a live bill, so the order wears its mark again.
    11. Voiding it with no reason stores no reason, and the mark goes with it.
    12. A reload keeps both bills and both voids. That is the only reload besides
        step 5: a second one that only re-checked the live bill's number and total
        proved nothing the freeze had not already proved.
    13. Two fast presses cannot mint two bills for one quote: the second call reads
        the state the first one wrote and is refused as already invoiced.

   Two bills prove both paths: the picker wrote the first (step 3) and offers the
   quote again after the void, and the void's note wrote the second. A third bill
   would only repeat what step 3 already pinned.

   A second test walks the send path, which is a call site of its own: the Order
   status dropdown issues the bill (`billSentQuote` from `quotationSetStatus`), and
   a re-send after a reopen voids the bill the older paper froze, with the reason
   "Invoice update". Copy image and Download PNG issue no bill: they ask nothing
   and change no status (`e2e/send-confirm.spec.mjs`).

   A third test sends once, then reloads. The send files the record, so the
   reload finds Quote Sent; Update quote on that paper
   mints no second bill and leaves the record's line as it was. Before the
   record was filed the reload found Pending, the editor took new lines a live
   bill had frozen, and Update quote saved them silently.

   Run it on a throwaway copy, never on :3999 or the live shop. The argument is a
   file name from `e2e/`, not a path — the runner matches `invoices` or
   `invoices.spec.mjs`, and a path is refused as "no spec named":
     npm run e2e -- 4010 invoices
   Red looks like: the section missing from the sidebar or the panel never mounting
   (nav or shell wiring), an empty picker (the snapshot or the candidates filter),
   a bill with no number or a number below `INV00001`, a total that differs from the
   quote's grand total (the freeze copies the wrong figure), a total that moves with
   the quote (the bill is not frozen), the bill still printed after `Open` (the
   read-only document), a picker that still offers the billed quote (the candidate
   filter), a bridge that issues it again (the one-bill guard), a row that is gone
   after the reload (the write path or a whitelist that does not name `invoices`), no
   `Billed INV…` line in the quote's editor or its Orders row (the snapshot field or
   the panel), that mark still on the order after a void, a bill
   voided before the confirm (the press is not behind the dialog), a void that leaves
   no replacement press (the bridge does not answer with the quote), a moved quote
   reissued without asking (the note skipped the shared dialog), a voided quote still
   missing from the picker (the candidates filter still counts a void bill), or a
   reload that loses a bill or the live mark. */

import { test, expect, openQuotation, reloadShop } from "./fixtures.mjs";
import { manilaToday } from "../lib/public-order.mjs";

const INVOICE_NUMBER = /^INV\d{5}$/;
const QUOTE_NUMBER = /^KM\d{5}$/;

const uniqueName = (word) =>
  `E${word} ` + Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");

const readServer = async (page) => {
  const reply = await page.request.get("/api/state");
  return reply.json();
};

/* What shop the copy served, for a failure that has to say so. A spec that reads
   the wrong book should name it rather than fail on a missing row. */
const shopMark = (state, revision) =>
  `${(state.products || []).length} products, ${(state.inputs?.filaments || []).length} filaments, `
  + `${(state.quotes || []).length} quotes, revision ${revision}`;

/* The quote the walk bills, written as a plain saved record. Nothing here comes
   from the catalogue: the bill copies this line's title and amount, and step 5
   moves that same price on the server. So the seed needs no product, no spool
   colour and no stock, and it cannot fail on what the copy happens to hold. */
function plainQuote(id, buyer, today) {
  return {
    id,
    number: "",
    date: today,
    deliveryDate: today,
    buyer,
    contact: "09170000000",
    address: "1 Test St, Manila",
    deliveryMode: "Courier",
    notes: "",
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    isDraft: false,
    savedAt: new Date().toISOString(),
    packing: 0,
    rushFee: 0,
    shipping: 0,
    specialRequests: [],
    payments: [],
    rateSetId: "",
    rateSetAt: "",
    lines: [
      {
        id: "l-" + id,
        productId: "",
        name: "E2E Invoice Part",
        qty: 2,
        unitPrice: 500,
        discountMode: "pct",
        discountScope: "piece",
        discountPct: 0,
        discountAmount: 0,
        colors: [],
        printTexts: [],
        notes: "",
      },
    ],
  };
}

/* Write the quote, and retry on 409: another tab or spec can move the revision
   between the read and the write. The shared catalogue is never touched. */
async function seedQuote(page, buyer) {
  const id = "q" + Math.random().toString(16).slice(2, 10) + Date.now().toString(16);
  let seen = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    seen = { state, revision };
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: {
        ...state,
        quotes: [...(state.quotes || []), plainQuote(id, buyer, manilaToday(new Date()))],
        baseRevision: revision,
      },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "writing the seeded quote failed: " + reply.status()).toBe(true);
    return { id, buyer };
  }
  throw new Error(
    "could not seed the quote: the revision kept moving ("
      + shopMark(seen.state, seen.revision) + ")",
  );
}

/* The sidebar, as the owner uses it. Invoices is a flat item, so one press is the
   whole path; the section's peel flag proves the panel mounted rather than the
   vanilla surface painting the same heading. */
async function goInvoices(page) {
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  await sidebar.getByRole("button", { name: "Invoices", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "invoices");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/invoices");
  await expect(page.locator("html")).toHaveAttribute("data-invoices-react", "1", { timeout: 20_000 });
  await expect(page.locator("[data-invoices-panel]")).toBeVisible();
}

/* A loaded record paints its lines folded: the qty and price boxes do not exist
   until the line is opened, so a check of a frozen line has to open it first. */
async function openTheLine(page) {
  const toggle = page.locator("#quotationReactHost .litem-toggle").first();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  /* The React host only: the vanilla card under the peel carries the same
     placeholder, and a bare `getByPlaceholder` matches both. */
  await expect(page.locator('#quotationReactHost [placeholder="Search a product"]')).toBeVisible();
}

/* The peso figure out of a label like "KM00020 · Ana · ₱1,690.00". */
const amountIn = (label) => (String(label).match(/₱[\d,]+\.\d{2}/) || [""])[0];

test("a quote becomes one frozen bill, and only once", async ({ page }) => {
  const buyer = uniqueName("Invoice");
  const reason = "Buyer cancelled";
  const seeded = await seedQuote(page, buyer);

  await reloadShop(page);
  await goInvoices(page);

  const panel = page.locator("[data-invoices-panel]");
  const picker = panel.getByRole("combobox", { name: "Saved quote to invoice" });
  const option = picker.locator(`option[value="${seeded.id}"]`);
  await expect(option, "the saved quote is not offered for billing").toHaveCount(1);
  const label = await option.textContent();
  const quoteTotal = amountIn(label);
  expect(quoteTotal, "the picker's label carries no peso total: " + label).toMatch(/^₱/);

  /* 3. Issue it. */
  await picker.selectOption(seeded.id);
  await panel.getByRole("button", { name: "Issue invoice" }).click();

  const row = panel.locator("tbody tr").filter({ hasText: buyer });
  await expect(row, "no bill was written for the quote").toHaveCount(1, { timeout: 20_000 });
  const numberCell = (await row.locator("td").nth(0).textContent()).trim();
  expect(numberCell, "the bill carries no INV series number").toMatch(INVOICE_NUMBER);
  /* The panel says what the press did, by name. A note that never paints leaves the
     button looking dead (the owner missed exactly that), and a note that names a
     bill no row carries is the same lie in reverse. */
  const note = panel.locator("[data-issue-note]");
  await expect(note, "Issue invoice said nothing").toHaveAttribute("data-issue-note", "ok");
  await expect(note).toHaveText(`Invoice ${numberCell} issued.`);
  await expect(note).toBeVisible();
  await expect(row.locator("td").nth(2)).toHaveText(buyer);
  expect((await row.locator("td").nth(3).textContent()).trim()).toMatch(QUOTE_NUMBER);
  expect((await row.locator("td").nth(4).textContent()).trim()).toBe(quoteTotal);
  /* The bill's total is the quote's grand total at issue time, read from the
     server's own copy rather than from the label.

     The row above is local the moment the press lands; the save to the server is
     a write of its own, so it is polled for. Reading once painted a row that a
     later write confirmed, which is the wrong order to assert in. */
  let invoice = null;
  await expect
    .poll(
      async () => {
        const stored = await readServer(page);
        invoice = (stored.state.invoices || []).find((inv) => inv.quoteId === seeded.id) || null;
        return invoice ? invoice.number : "";
      },
      { timeout: 15_000, message: "the bill never reached the server" },
    )
    .toBe(numberCell);
  expect(Math.round(invoice.total * 100)).toBe(
    Math.round(Number(quoteTotal.replace(/[^\d.]/g, "")) * 100),
  );

  /* 4. Read-only bill, the same total. */
  await row.getByRole("button", { name: "Open" }).click();
  const doc = panel.locator("[data-invoice-doc]");
  await expect(doc).toBeVisible();
  await expect(doc.locator("[data-invoice-number]")).toHaveText(numberCell);
  await expect(doc.locator("[data-invoice-total]")).toHaveText(quoteTotal);
  await expect(doc.locator("[data-invoice-buyer]")).toHaveText(buyer);

  /* 5. Freeze. The quote's line price doubles on the server; the bill must not move.
     The quote's own change is asserted too, or a write that never landed would let
     the "frozen" total pass without testing anything. */
  const linePrice = (state) =>
    Number((((state.quotes || []).find((q) => q.id === seeded.id) || {}).lines || [])[0]?.unitPrice) || 0;
  let priceBefore = 0;
  let priceAfter = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    priceBefore = linePrice(state);
    const quotes = (state.quotes || []).map((q) => {
      if (q.id !== seeded.id) return q;
      const copy = JSON.parse(JSON.stringify(q));
      (copy.lines || []).forEach((l) => {
        l.unitPrice = Math.round(Number(l.unitPrice || 0) * 2 * 100) / 100;
      });
      return copy;
    });
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: { ...state, quotes, baseRevision: revision },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "rewriting the quote failed: " + reply.status()).toBe(true);
    priceAfter = linePrice((await readServer(page)).state);
    break;
  }
  expect(priceAfter, "the quote did not change, so the freeze is untested").toBeGreaterThan(priceBefore);

  await reloadShop(page);
  await goInvoices(page);
  const rowAfter = page.locator("[data-invoices-panel] tbody tr").filter({ hasText: buyer });
  /* The list arrives from the server after the reload; a cold pull is not instant. */
  await expect(rowAfter).toHaveCount(1, { timeout: 20_000 });
  expect((await rowAfter.locator("td").nth(4).textContent()).trim()).toBe(quoteTotal);

  /* 6. The editor of that quote wears the same mark, read from the snapshot
     (`quotationView.invoiceNumber`). A source pin held this line until now; a
     page is the only place that can show the snapshot reaching the panel. */
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  await sidebar.getByRole("button", { name: "Quotation", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "quotation");
  await page.evaluate((id) => window.KM.orders.load(id), seeded.id);
  const billed = page.locator("[data-invoice-billed]");
  await expect(billed, "the billed quote does not say so in the editor").toHaveCount(1, {
    timeout: 20_000,
  });
  await expect(billed).toHaveAttribute("data-invoice-billed", numberCell);
  await expect(billed).toHaveText(`Billed ${numberCell}`);
  /* The Orders list wears the same mark under its quote number (`ordersView`
     reads the same helper), so a shop working the order sees it there too. */
  await sidebar.getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  const orderRow = page.locator(`[data-orders-panel] tr[data-record="${seeded.id}"]`);
  await expect(orderRow, "the billed quote has no row in Orders").toBeAttached({ timeout: 20_000 });
  const orderMark = orderRow.locator("[data-order-billed]");
  await expect(orderMark, "the Orders row does not say the quote was billed").toHaveCount(1);
  await expect(orderMark).toHaveAttribute("data-order-billed", numberCell);
  await expect(orderMark).toHaveText(`Billed ${numberCell}`);

  /* Back to Invoices: every step after this one reads that section. */
  await sidebar.getByRole("button", { name: "Invoices", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "invoices");
  await expect(page.locator("[data-invoices-panel]")).toBeVisible();

  /* 7. One bill per quote. The billed quote is gone from the picker, and the pick
     that named it is gone with it: the select reads its placeholder and Issue
     invoice is disabled, rather than staying live for a press that must fail. */
  const pickerAfter = page.getByRole("combobox", { name: "Saved quote to invoice" });
  await expect(pickerAfter.locator(`option[value="${seeded.id}"]`)).toHaveCount(0);
  await expect(pickerAfter).toHaveValue("");
  await expect(page.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
  const again = await page.evaluate((id) => window.__kmlabsShop.invoices.issue(id), seeded.id);
  expect(again.ok, "the same quote was billed a second time").toBe(false);
  expect(again.message).toMatch(/already invoiced/i);

  /* 8. Void it. The press lives behind the row menu, and the shop's own dialog
     asks first: nothing is written until its confirm button is pressed. The row
     then reads as cancelled and the open bill says VOID. */
  const rowAgain = page.locator("[data-invoices-panel] tbody tr").filter({ hasText: buyer });
  await expect(rowAgain).toHaveCount(1, { timeout: 20_000 });
  await rowAgain.locator("[data-invoice-menu]").click();
  await page.getByRole("menuitem", { name: "Void" }).click();
  const confirm = page.locator("#confirmCard");
  await expect(confirm, "Void ran without asking").toBeVisible();
  await expect(confirm.locator("#confirmTitle")).toHaveText("Void this bill?");
  await expect(confirm.locator("#confirmBody")).toContainText(numberCell);
  await expect(rowAgain.locator("[data-void-badge]"), "the bill was voided before the confirm").toHaveCount(0);
  /* The reason is optional and typed into the same dialog. */
  await expect(confirm.locator("#confirmTypeLabel")).toHaveText("Reason (optional)");
  await confirm.locator("#confirmType").fill(reason);
  await confirm.getByRole("button", { name: "Void bill" }).click();
  await expect(rowAgain.locator("[data-void-badge]")).toHaveAttribute("data-void-badge", numberCell);
  await expect(rowAgain.locator("[data-void-reason]")).toHaveText(reason);
  /* The note span also holds the replacement button, so its whole text is the
     sentence plus "Issue replacement": the sentence is what this step means. */
  await expect(panel.locator("[data-issue-note]")).toContainText(`Invoice ${numberCell} voided.`);
  await rowAgain.getByRole("button", { name: "Open" }).click();
  const voidMark = panel.locator("[data-invoice-doc] [data-invoice-void]");
  await expect(voidMark).toBeVisible();
  await expect(voidMark, "the opened bill does not say why it was voided").toContainText(reason);

  /* The server names the voided bill by id; the row names it by number. */
  let voidId = "";
  await expect
    .poll(
      async () => {
        const stored = await readServer(page);
        const bill = (stored.state.invoices || []).find((i) => i.number === numberCell);
        voidId = bill ? bill.id : "";
        return voidId
          ? (stored.state.voidedInvoices || []).some(
              (v) => v.id === voidId && v.reason === reason,
            )
          : false;
      },
      { timeout: 15_000, message: "the void never reached the server" },
    )
    .toBe(true);

  /* 9. The void freed the quote: the picker offers it again, and the note the void
     left offers the replacement, so the shop does not pick the quote again. The
     quote's total moved in step 5, so the press asks first, with both figures. */
  await expect(
    picker.locator(`option[value="${seeded.id}"]`),
    "a voided bill still blocks its quote",
  ).toHaveCount(1, { timeout: 20_000 });
  const replacePress = panel.locator("[data-issue-replacement]");
  await expect(replacePress, "the void left no replacement press").toBeVisible();
  await expect(replacePress, "the press does not name the quote it bills").toHaveAttribute(
    "data-issue-replacement",
    seeded.id,
  );
  await replacePress.click();
  await expect(confirm, "a moved quote was reissued without asking").toBeVisible();
  await expect(confirm.locator("#confirmTitle")).toHaveText("Issue the replacement?");
  await expect(confirm.locator("#confirmBody")).toContainText(numberCell);
  const figures = (await confirm.locator("#confirmBody").textContent()).match(/\u20b1/g) || [];
  expect(figures.length, "the question does not show the old and the new total").toBe(2);
  await confirm.getByRole("button", { name: "Issue replacement" }).click();
  const both = panel.locator("tbody tr").filter({ hasText: buyer });
  await expect(both, "the replacement bill was not written").toHaveCount(2, { timeout: 20_000 });
  const replacement = both.filter({ hasNotText: numberCell });
  const replacementNumber = (await replacement.locator("td").nth(0).textContent()).trim();
  expect(replacementNumber).toMatch(INVOICE_NUMBER);
  expect(
    Number(replacementNumber.replace(/\D/g, "")),
    "the replacement reused or rewound the number",
  ).toBeGreaterThan(Number(numberCell.replace(/\D/g, "")));
  await expect(panel.locator("[data-issue-note]")).toHaveText(`Invoice ${replacementNumber} issued.`);

  /* 10. The replacement is a live bill, so the order wears its mark again, under
     the new number. */
  await sidebar.getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  const liveOrderRow = page.locator(`[data-orders-panel] tr[data-record="${seeded.id}"]`);
  await expect(liveOrderRow).toBeAttached({ timeout: 20_000 });
  await expect(
    liveOrderRow.locator("[data-order-billed]"),
    "the replacement did not mark its order as billed",
  ).toHaveText(`Billed ${replacementNumber}`);

  /* 11. Void the replacement with no reason: the reason is optional, so an empty
     field stores nothing, and the Orders mark goes with the void. */
  await goInvoices(page);
  const rowTwo = page.locator("[data-invoices-panel] tbody tr").filter({ hasText: replacementNumber });
  await expect(rowTwo).toHaveCount(1, { timeout: 20_000 });
  await rowTwo.locator("[data-invoice-menu]").click();
  await page.getByRole("menuitem", { name: "Void" }).click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Void bill" }).click();
  await expect(rowTwo.locator("[data-void-badge]")).toHaveAttribute(
    "data-void-badge",
    replacementNumber,
  );
  await expect(
    rowTwo.locator("[data-void-reason]"),
    "an empty reason was stored as words",
  ).toHaveCount(0);
  await sidebar.getByRole("button", { name: "Orders", exact: true }).click();
  await expect(
    liveOrderRow.locator("[data-order-billed]"),
    "a voided bill still marks its order as billed",
  ).toHaveCount(0, { timeout: 20_000 });

  /* 12. Reload: both bills are on record, both voided, the mark has not come
     back, and neither row offers a Void press. The void is history, not a
     delete. */
  await reloadShop(page);
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  const orderRowReloaded = page.locator(`[data-orders-panel] tr[data-record="${seeded.id}"]`);
  await expect(orderRowReloaded).toBeAttached({ timeout: 20_000 });
  await expect(
    orderRowReloaded.locator("[data-order-billed]"),
    "the reload put the billed mark back on a voided quote",
  ).toHaveCount(0);
  await goInvoices(page);
  const rowsAgain = page.locator("[data-invoices-panel] tbody tr").filter({ hasText: buyer });
  await expect(rowsAgain, "a reload lost a bill").toHaveCount(2, { timeout: 20_000 });
  const voidedRow = rowsAgain.filter({ hasText: numberCell });
  await expect(voidedRow.locator("[data-void-badge]")).toHaveAttribute("data-void-badge", numberCell);
  await expect(voidedRow.locator("[data-void-reason]")).toHaveText(reason);
  /* A closed menu has no menuitem, so asking for one proves nothing. The kebab
     trigger is what must be gone. */
  await expect(
    voidedRow.locator("[data-invoice-menu]"),
    "a voided row still offers a Void press",
  ).toHaveCount(0);
  const voidedRowTwo = rowsAgain.filter({ hasText: replacementNumber });
  await expect(voidedRowTwo.locator("[data-void-badge]")).toHaveAttribute(
    "data-void-badge",
    replacementNumber,
  );
  await expect(voidedRowTwo.locator("[data-invoice-menu]")).toHaveCount(0);

  /* 13. Two fast presses, one bill. The second void left the quote free, so the
     first call writes a bill and the second reads that bill and is refused. */
  const first = await page.evaluate(
    (id) => window.__kmlabsShop.invoices.issue(id), seeded.id);
  const second = await page.evaluate(
    (id) => window.__kmlabsShop.invoices.issue(id), seeded.id);
  expect(first.ok, "the voided quote could not be billed again").toBe(true);
  expect(second.ok, "two fast presses minted two live bills").toBe(false);
  expect(second.message).toMatch(/already invoiced/i);
});

/* The send path, end to end: one dropdown sends the paper and writes its bill, a
   reopen and a second dropdown send replace that bill, and the section shows both
   — the old one void with the shop's reason, the new one live. The bridge functions
   that do the writing are pinned in `tests/invoice-model.test.mjs`; this is the
   part only a page can prove: the control, the question, the panel row. */
test("a send issues the bill, and a re-send voids the old one with Invoice update", async ({ page }) => {
  const buyer = uniqueName("Sent");
  const seeded = await seedQuote(page, buyer);

  /* The seed was written through the state API, behind the page's back, and a
     quote this page has not pulled cannot be opened: the reload is that pull. */
  await reloadShop(page);
  await openQuotation(page);
  await page.evaluate((id) => window.KM.quotation.open(id), seeded.id);

  const status = page.locator("#qOrderStatusReact");
  await expect(status, "the seeded quote did not load").toHaveValue("Pending", { timeout: 20_000 });

  /* Send it. The bill follows the status in the same press, so nothing else is
     pressed before the row is read. */
  await status.selectOption("Quote Sent");

  let firstBill = "";
  let firstId = "";
  await expect
    .poll(
      async () => {
        const stored = await readServer(page);
        const bill = (stored.state.invoices || []).find((inv) => inv.quoteId === seeded.id);
        firstBill = bill ? bill.number : "";
        firstId = bill ? bill.id : "";
        return firstBill;
      },
      { timeout: 20_000, message: "the send wrote no bill" },
    )
    .not.toBe("");
  expect(firstBill, "the send's bill carries no INV series number").toMatch(INVOICE_NUMBER);

  /* The same press leaves the mark on the open editor, with no reload: the editor
     reads the bill list at paint time and the bill is written after its first
     paint, so this is the repaint after the bill rather than a pull. Read here,
     where the quotation panel is still mounted — Invoices unmounts it. */
  const editorMark = page.locator("[data-invoice-billed]");
  await expect(editorMark, "the editor does not say the quote was billed").toHaveCount(1, {
    timeout: 20_000,
  });
  await expect(editorMark).toHaveAttribute("data-invoice-billed", firstBill);
  await expect(editorMark).toHaveText(`Billed ${firstBill}`);

  await goInvoices(page);
  const panel = page.locator("[data-invoices-panel]");
  const firstRow = panel.locator("tbody tr").filter({ hasText: buyer });
  await expect(firstRow, "the send's bill has no row").toHaveCount(1, { timeout: 20_000 });
  await expect(firstRow).toContainText(firstBill);
  await expect(firstRow.locator("[data-void-badge]")).toHaveCount(0);

  /* The Orders list wears the same mark under its quote number (`ordersView`
     reads the same helper), so a shop working the order sees it there too. */
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "Orders", exact: true })
    .click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  const sentRow = page.locator(`[data-orders-panel] tr[data-record="${seeded.id}"]`);
  await expect(sentRow, "the billed quote has no row in Orders").toBeAttached({ timeout: 20_000 });
  const sentMark = sentRow.locator("[data-order-billed]");
  await expect(sentMark, "the Orders row does not say the quote was billed").toHaveCount(1);
  await expect(sentMark).toHaveAttribute("data-order-billed", firstBill);
  await expect(sentMark).toHaveText(`Billed ${firstBill}`);

  /* Reopen, then send again. Nothing asks on the way back to Pending: the paper
     is editable in every status, so the dialog that used to guard this move went
     with the freeze. The paper changed between the sends, so the bill the first
     one froze is history and the second takes the next number. */
  await openQuotation(page);
  await expect(status, "the quote shut after its send").toHaveValue("Quote Sent");
  await status.selectOption("Pending");
  await expect(status, "a sent quote did not go back to Pending on its own").toHaveValue("Pending");
  await expect(page.locator("#confirmCard"), "the removed reopen dialog asked again").toBeHidden();
  await status.selectOption("Quote Sent");

  let secondBill = "";
  await expect
    .poll(
      async () => {
        const stored = await readServer(page);
        const bills = (stored.state.invoices || []).filter((inv) => inv.quoteId === seeded.id);
        const live = bills.filter(
          (inv) => !(stored.state.voidedInvoices || []).some((v) => v.id === inv.id),
        );
        secondBill = live.length === 1 ? live[0].number : "";
        return `${bills.length}|${live.length}`;
      },
      { timeout: 20_000, message: "the re-send did not leave two bills, one live" },
    )
    .toBe("2|1");

  const stored = await readServer(page);
  const voidEntry = (stored.state.voidedInvoices || []).find((v) => v.id === firstId);
  expect(voidEntry, "the re-send left the first bill live").toBeTruthy();
  expect(voidEntry.reason, "the void did not carry the shop's reason").toBe("Invoice update");
  expect(secondBill).toMatch(INVOICE_NUMBER);
  expect(secondBill, "the re-send reused the voided bill's number").not.toBe(firstBill);

  /* The section reads the same: the old row says VOID and why, the new one is live. */
  await goInvoices(page);
  const both = page.locator("[data-invoices-panel] tbody tr").filter({ hasText: buyer });
  await expect(both, "the re-send did not write a second bill").toHaveCount(2, { timeout: 20_000 });
  const oldRow = both.filter({ hasText: firstBill });
  await expect(oldRow.locator("[data-void-badge]")).toHaveAttribute("data-void-badge", firstBill);
  await expect(oldRow.locator("[data-void-reason]")).toHaveText("Invoice update");
  const newRow = both.filter({ hasNotText: firstBill });
  await expect(newRow).toContainText(secondBill);
  await expect(newRow.locator("[data-void-badge]")).toHaveCount(0);
});

/* The dropdown send must file the paper it sent, not only bill it. The record used
   to stay Pending, so a reload found nothing to freeze: the editor let the shop
   change lines a live bill had already frozen, and Update quote saved them with no
   second bill. This walks the whole chain on a page — the record the server keeps,
   the reload, the freeze, and Update quote writing nothing. */
test("a dropdown send files the record, so Update quote adds no second bill", async ({ page }) => {
  const buyer = uniqueName("Filed");
  const seeded = await seedQuote(page, buyer);

  await reloadShop(page);
  await openQuotation(page);
  await page.evaluate((id) => window.KM.quotation.open(id), seeded.id);

  const status = page.locator("#qOrderStatusReact");
  await expect(status, "the seeded quote did not load").toHaveValue("Pending", { timeout: 20_000 });
  await status.selectOption("Quote Sent");

  /* One press, two writes read back from the server: the record says the status
     the press chose, and one bill froze it. */
  await expect
    .poll(
      async () => {
        const stored = await readServer(page);
        const record = (stored.state.quotes || []).find((q) => q.id === seeded.id);
        const bills = (stored.state.invoices || []).filter((inv) => inv.quoteId === seeded.id);
        return `${record ? record.orderStatus : "missing"}|${bills.length}`;
      },
      { timeout: 20_000, message: "the send did not file the record and bill it" },
    )
    .toBe("Quote Sent|1");

  /* The reload proves the server kept it, and the freeze follows the record. */
  await reloadShop(page);
  await openQuotation(page);
  await page.evaluate((id) => window.KM.quotation.open(id), seeded.id);
  await expect(status, "the reload lost the sent status").toHaveValue("Quote Sent", {
    timeout: 20_000,
  });
  /* Every quote is editable now, so the reloaded paper wears no freeze banner and
     its line takes a keystroke. The bill is what must not move. */
  await expect(page.locator("[data-quote-frozen]"), "a record still wears a freeze banner").toHaveCount(0);
  await openTheLine(page);
  await expect(
    page.locator('#quotationReactHost .litem-nums input[type="number"]').first(),
    "the reloaded paper does not open its line",
  ).toBeEnabled();

  /* Update quote on that frozen paper: no second bill, and the record's line is
     still the one the bill froze. */
  await page.getByRole("button", { name: /Update quote/ }).first().click();
  await page.waitForTimeout(1200);
  const stored = await readServer(page);
  const bills = (stored.state.invoices || []).filter((inv) => inv.quoteId === seeded.id);
  expect(bills.length, "Update quote minted a second bill").toBe(1);
  const record = (stored.state.quotes || []).find((q) => q.id === seeded.id);
  expect(record.orderStatus, "Update quote dropped the sent status").toBe("Quote Sent");
  expect(((record.lines || [])[0] || {}).unitPrice, "the frozen line moved").toBe(500);
});
