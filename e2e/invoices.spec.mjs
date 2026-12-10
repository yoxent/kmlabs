/* Invoices: the bill a quote turns into, end to end.

   tests/invoice-model.test.mjs pins the freeze and the merge on their own. What it
   cannot see is a page: the sidebar, the saved-quote picker, a bill actually issued,
   the same quote refused a second time, and a reload proving the server kept it —
   none of that was proven outside a console call when this spec was written.

   One test walks the path in order, because every step reads what the one before
   wrote:
     1. A quote is seeded the way the public order form builds one (`buildPublicOrder`
        in Node, written through the state API with `baseRevision`), because the
        committed catalogue seed holds no quotes.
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
     8. After a reload the row is still there, with the same number and total.
     9. Void sits behind the row menu and asks in the shop's dialog first, with an
        optional reason typed in it; after the confirm the row reads `Void` with that
        reason, the open bill says `VOID` with it too, and the server holds both.
    10. The voided bill no longer blocks its quote: the picker offers it again, and
        the replacement takes the next number.
    11. Both rows survive a reload, and no void press is left on the voided row.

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
   voided before the confirm (the press is not behind the dialog), or a voided quote
   still missing from the picker (the candidates filter still counts a void bill). */

import { test, expect, reloadShop } from "./fixtures.mjs";
import { buildPublicOrder, manilaToday } from "../lib/public-order.mjs";

const INVOICE_NUMBER = /^INV\d{5}$/;
const QUOTE_NUMBER = /^KM\d{5}$/;

const uniqueName = (word) =>
  `E${word} ` + Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");

const readServer = async (page) => {
  const reply = await page.request.get("/api/state");
  return reply.json();
};

/* A product whose parts can all take a color the spool already offers, so the
   public order builder accepts the line and its price is real. Nothing about the
   weight matters here: this spec never touches stock. */
function findProduct(state) {
  const palette = new Map(
    (state.inputs.filaments || []).filter((f) => (f.colors || []).length).map((f) => [f.id, f]),
  );
  for (const p of state.products || []) {
    const reqs = (p.materialRequirements || []).filter((r) => palette.has(r.materialId));
    if (!reqs.length) continue;
    const colors = reqs.map((r) => {
      const spool = palette.get(r.materialId);
      const color = (spool.colors || []).find((c) => c.inStock !== false);
      return color ? { materialId: r.materialId, colorId: color.id } : null;
    });
    if (colors.some((c) => !c)) continue;
    return { product: p, palette, colors };
  }
  return null;
}

async function seedQuote(page, buyer) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    const found = findProduct(state);
    expect(found, "the copy has no product whose parts can take a color the spool offers").not.toBeNull();
    const { product, palette } = found;
    const shop = JSON.parse(JSON.stringify(state));
    shop.products.find((p) => p.id === product.id).showInOrderForm = true;
    shop.rateSets = [];
    const colorablePart = (product.parts || []).filter((part) => palette.has(part.materialId));
    const built = buildPublicOrder(
      {
        name: buyer,
        contact: "09170000000",
        address: "1 Test St, Manila",
        neededBy: manilaToday(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
        deliveryMode: "Courier",
        items: [{
          productId: product.id,
          qty: 2,
          colors: colorablePart.map((part) => ({
            partId: part.id,
            colorId: (palette.get(part.materialId).colors || []).find((c) => c.inStock !== false).id,
          })),
          printTexts: [],
          notes: "",
        }],
      },
      manilaToday(new Date()),
      "q" + Math.random().toString(16).slice(2, 10) + Date.now().toString(16),
      new Date().toISOString(),
      shop,
    );
    expect(built.ok, "the real public order builder refused the line: " + built.message).toBe(true);
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: { ...state, quotes: [...(state.quotes || []), built.quote], baseRevision: revision },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "writing the seeded quote failed: " + reply.status()).toBe(true);
    return { id: built.quote.id, buyer };
  }
  throw new Error("could not seed the quote: the revision kept moving");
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

  /* 5b. The editor of that quote wears the same mark, read from the snapshot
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

  /* 6. One bill per quote. The billed quote is gone from the picker, and the pick
     that named it is gone with it: the select reads its placeholder and Issue
     invoice is disabled, rather than staying live for a press that must fail. */
  const pickerAfter = page.getByRole("combobox", { name: "Saved quote to invoice" });
  await expect(pickerAfter.locator(`option[value="${seeded.id}"]`)).toHaveCount(0);
  await expect(pickerAfter).toHaveValue("");
  await expect(page.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
  const again = await page.evaluate((id) => window.__kmlabsShop.invoices.issue(id), seeded.id);
  expect(again.ok, "the same quote was billed a second time").toBe(false);
  expect(again.message).toMatch(/already invoiced/i);

  /* 7. The bill survives a reload with the same number and total. */
  await reloadShop(page);
  await goInvoices(page);
  const rowAgain = page.locator("[data-invoices-panel] tbody tr").filter({ hasText: buyer });
  await expect(rowAgain).toHaveCount(1, { timeout: 20_000 });
  expect((await rowAgain.locator("td").nth(0).textContent()).trim()).toBe(numberCell);
  expect((await rowAgain.locator("td").nth(4).textContent()).trim()).toBe(quoteTotal);

  /* 8. Void it. The press lives behind the row menu, and the shop's own dialog
     asks first: nothing is written until its confirm button is pressed. The row
     then reads as cancelled and the open bill says VOID. */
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
  await expect(panel.locator("[data-issue-note]")).toHaveText(`Invoice ${numberCell} voided.`);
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

  /* 9. The voided bill no longer bills its quote: the picker offers it again, and
     the replacement takes the next number. A void frees the quote, never a number. */
  await expect(
    picker.locator(`option[value="${seeded.id}"]`),
    "a voided bill still blocks its quote",
  ).toHaveCount(1, { timeout: 20_000 });
  await picker.selectOption(seeded.id);
  await panel.getByRole("button", { name: "Issue invoice" }).click();
  const both = panel.locator("tbody tr").filter({ hasText: buyer });
  await expect(both, "the replacement bill was not written").toHaveCount(2, { timeout: 20_000 });
  const replacement = both.filter({ hasNotText: numberCell });
  const replacementNumber = (await replacement.locator("td").nth(0).textContent()).trim();
  expect(replacementNumber).toMatch(INVOICE_NUMBER);
  expect(
    Number(replacementNumber.replace(/\D/g, "")),
    "the replacement reused or rewound the number",
  ).toBeGreaterThan(Number(numberCell.replace(/\D/g, "")));

  /* 10. The Orders mark goes with the void: the quote is billable again, so the
     order must not still read as billed. */
  await sidebar.getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  const orderRowAfter = page.locator(`[data-orders-panel] tr[data-record="${seeded.id}"]`);
  await expect(orderRowAfter).toBeAttached({ timeout: 20_000 });
  await expect(
    orderRowAfter.locator("[data-order-billed]"),
    "a voided bill still marks its order as billed",
  ).toHaveCount(0);
  /* 11. Reload where we stand: the order still has no mark, and both bills are
     still on record. The void is history, not a delete. */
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
  /* A closed menu has no menuitem, so asking for one proves nothing. The kebab
     trigger is what must be gone. */
  await expect(
    voidedRow.locator("[data-invoice-menu]"),
    "a voided row still offers a Void press",
  ).toHaveCount(0);
});
