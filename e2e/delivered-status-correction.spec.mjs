/* A completed order stays a record you can correct.

   Sent, paid and delivered together close a sale. Until 2026-12-13 that closed
   the editor as well: the four status dropdowns refused to write, the date boxes
   were painted shut, and Save quote offered Duplicate quote instead of Update.
   The shop's owner asked for the other rule — every quote is editable whatever
   its status, and its totals move with it — so this file pins the open door: the
   record opens on Update quote, its status controls take a change, and the change
   reaches the server.

   Two tests read the record the server already serves and write nothing, so the
   copy the other specs read is left alone. The other two build their own order,
   close it, correct it, and read it back from the server: a write in this file can
   only reach a record this file made. */

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  openOrders,
  openQuotation,
  expectOrdersSection,
  reloadShop,
} from "./fixtures.mjs";

const saveButton = (page) => page.locator("#quotationToolbarHost [data-quotation-save]");

/* A delivered order from the record the server is serving, so the test starts
   from a real record: the copy of the live book on a working machine, the
   committed catalogue in CI. Reading `test-data/shop-copy.json` instead named
   an order the table never painted, and threw on a checkout with no copy. A
   record with none of them skips — there is nothing to open. */
async function pickDeliveredId(page) {
  await openOrders(page);
  return page.evaluate(() => {
    const done = window.KM.orders.records().find((q) => q && q.deliveryStatus === "Delivered" && q.id);
    return done ? done.id : "";
  });
}

async function ready(page) {
  await page.evaluate(() => window.KM.setTab("orders"));
  await expectOrdersSection(page);
  await expect.poll(() => page.evaluate(() => window.KM.orders.records().length), { timeout: 30_000 })
    .toBeGreaterThan(0);
}

async function loadDeliveredOrder(page, id) {
  await ready(page);
  /* The Orders table is React now, so the toggle and the row are the panel's
     own: the vanilla `#custBody` is the peeled surface and never renders. */
  await page.locator('[data-orders-panel]').getByRole('button', { name: 'Show completed', exact: true }).first().click();
  await expect(page.locator(`[data-orders-panel] tr[data-record="${id}"]`)).toBeAttached({ timeout: 20_000 });
  await page.evaluate((recordId) => window.KM.orders.load(recordId), id);
  await expect(page.locator("#panel-quotation")).toBeVisible({ timeout: 10_000 });
}

async function storedQuotes(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state?.quotes || [];
}

async function storedQuote(page, id) {
  return (await storedQuotes(page)).find((q) => q.id === id) || null;
}

/* An order this file made and closed, built the way a person closes one: Add
   Customer, a coloured line, a save, then Quote Sent, Fully Paid and Delivered.
   Nothing here reads the served book, so the correction below can only land on
   this record. */
async function closedOrder(page) {
  await addCustomerQuote(page, { buyer: `E2e Corrected ${Date.now()}` });
  test.skip(!(await addLineAndColor(page)), "this copy has no products to quote");
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  const id = await page.evaluate(() => window.KM.quotation.current().id || "");
  expect(id, "the quote was saved").toBeTruthy();

  /* A new draft keeps Fulfillment folded, so its status boxes are not painted
     until the fold opens. */
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("fulfillment", true));
  await expect(page.locator("#qOrderStatusReact")).toBeVisible();
  await page.locator("#qOrderStatusReact").selectOption("Quote Sent");
  await page.locator("#qPayStatusReact").selectOption("Fully Paid");
  /* Delivered asks when production is still open; Cancel would leave Pending. */
  await page.locator("#qDeliveryStatusReact").selectOption("Delivered");
  await expect(page.locator("#confirmOverlay")).toBeVisible();
  await page.locator("#confirmOk").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  await expect
    .poll(async () => (await storedQuote(page, id))?.deliveryStatus, { timeout: 15_000 })
    .toBe("Delivered");
  await expect(saveButton(page)).toHaveText("Update quote");
  return id;
}

test("a completed order opens on Update quote, not a copy", async ({ page }) => {
  const id = await pickDeliveredId(page);
  test.skip(!id, "this record has no delivered order to open");
  await loadDeliveredOrder(page, id);
  /* The React toolbar's button; the vanilla `#btnSaveQuote` is hidden and would
     answer the same words from a surface nobody can press. */
  await expect(saveButton(page)).toHaveText("Update quote");
});

test("a completed order's status controls are open, not locked", async ({ page }) => {
  const id = await pickDeliveredId(page);
  test.skip(!id, "this record has no delivered order to open");
  await loadDeliveredOrder(page, id);

  /* The Quotation editor is React now, so the open door is on screen as four
     date boxes and four dropdowns that take a change. Each box shows the stored
     day for the status the order is on. */
  const stored = await page.evaluate((rid) => {
    const q = window.KM.orders.records().find((r) => r.id === rid);
    return {
      statuses: {
        order: q.orderStatus, payment: q.payStatus,
        delivery: q.deliveryStatus, production: q.productionStatus,
      },
      statusDates: q.statusDates,
    };
  }, id);

  for (const [track, label] of [
    ["order", "Order status date"],
    ["payment", "Payment status date"],
    ["delivery", "Delivery status date"],
    ["production", "Production status date"],
  ]) {
    /* Scoped to the React editor: the peeled vanilla form keeps the same label. */
    const box = page.locator("#quotationReactHost").getByLabel(label);
    await expect(box, label).toBeVisible();
    await expect(box, label).toBeEnabled();
    /* A status with no stamp of its own paints an empty day (`statusDate` in
       `lib/view-quotation.mjs`), so the stored day is read the same way. */
    await expect(box, label).toHaveValue(stored.statusDates?.[track]?.[stored.statuses[track]] ?? "");
  }
  await expect(page.locator("#qDeliveryStatusReact")).toBeEnabled();
});

test("a correction to a completed order reaches the record", async ({ page }) => {
  await openQuotation(page);
  const id = await closedOrder(page);

  const select = page.locator("#qDeliveryStatusReact");
  await expect(select).toHaveValue("Delivered");
  await select.selectOption("Booking");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().deliveryStatus))
    .toBe("Booking");

  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Updated /);
  await expect
    .poll(async () => (await storedQuote(page, id))?.deliveryStatus, { timeout: 20_000 })
    .toBe("Booking");
});

test("the correction survives a reload, and the order is still one record", async ({ page }) => {
  await openQuotation(page);
  const id = await closedOrder(page);
  const before = (await storedQuotes(page)).length;

  await page.locator("#qDeliveryStatusReact").selectOption("Booking");
  await saveButton(page).click();
  await expect
    .poll(async () => (await storedQuote(page, id))?.deliveryStatus, { timeout: 20_000 })
    .toBe("Booking");

  await reloadShop(page);
  await openQuotation(page);
  await page.evaluate((quoteId) => window.KM.quotation.open(quoteId), id);
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("fulfillment", true));
  await expect(page.locator("#qDeliveryStatusReact")).toHaveValue("Booking", { timeout: 20_000 });

  const after = await storedQuotes(page);
  expect(after.length, "the correction made a second record").toBe(before);
  expect(after.find((q) => q.id === id)?.payStatus, "the correction dropped the paid word").toBe(
    "Fully Paid",
  );
});
