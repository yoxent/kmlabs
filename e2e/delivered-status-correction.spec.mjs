/* A completed order is locked against edits.

   Sent, paid, and delivered together close a sale, so the record is read-only:
   the four status dropdowns and their date boxes refuse to write, the calendar
   refuses to drag it, and Save quote offers Duplicate quote rather than Update.

   The reload test is the one that matters: it proves the refusal reached the
   server and not merely the screen. */

import { test, expect, openOrders, expectOrdersSection } from "./fixtures.mjs";

/* A delivered order from the record the server is serving, so the test starts
   from a real record: the copy of the live book on a working machine, the
   committed catalogue in CI. Reading `test-data/shop-copy.json` instead named
   an order the table never painted, and threw on a checkout with no copy. A
   record with none of them skips — there is nothing to lock. */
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

test("a completed order offers Duplicate quote, not Update", async ({ page }) => {
  const id = await pickDeliveredId(page);
  test.skip(!id, "this record has no delivered order to lock");
  await loadDeliveredOrder(page, id);
  /* The React toolbar's button; the vanilla `#btnSaveQuote` is hidden and would
     answer the same words from a surface nobody can press. */
  await expect(page.locator("#quotationToolbarHost [data-quotation-save]")).toHaveText("Duplicate quote");
});

test("a status date cannot be changed on a completed order", async ({ page }) => {
  const id = await pickDeliveredId(page);
  test.skip(!id, "this record has no delivered order to lock");
  await loadDeliveredOrder(page, id);

  /* The Quotation editor is React now, so the refusal is on screen as four locked
     tracks: each status date box paints disabled and shows the stored day for the
     status the order is on, rather than accepting a keystroke and snapping back. */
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
    await expect(box, label).toBeDisabled();
    /* A status with no stamp of its own paints an empty day (`statusDate` in
       `lib/view-quotation.mjs`), so the stored day is read the same way. */
    await expect(box, label).toHaveValue(stored.statusDates?.[track]?.[stored.statuses[track]] ?? "");
  }
  /* That a forced change never reaches the record or the server is the reload
     test's job; here the claim is the lock on screen. */
});

test("a status dropdown cannot be changed on a completed order", async ({ page }) => {
  const id = await pickDeliveredId(page);
  test.skip(!id, "this record has no delivered order to lock");
  await loadDeliveredOrder(page, id);

  const before = await page.evaluate(
    (rid) => window.KM.orders.records().find((q) => q.id === rid).deliveryStatus,
    id,
  );
  const select = page.locator("#qDeliveryStatusReact");
  await expect(select).toBeVisible();
  await expect(select).toHaveValue(before);
  await expect(select).toBeDisabled();

  /* Forcing the value in the DOM is refused too: the controlled select repaints
     the stored status instead of taking the change. */
  await page.evaluate(() => {
    const el = document.getElementById("qDeliveryStatusReact");
    el.value = el.value === "Booking" ? "In transit" : "Booking";
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(select).toHaveValue(before);
  const after = await page.evaluate(
    (rid) => window.KM.orders.records().find((q) => q.id === rid).deliveryStatus,
    id,
  );
  expect(after).toBe(before);
});

test("the refusal survives a reload, so nothing reached the server", async ({ page }) => {
  const id = await pickDeliveredId(page);
  test.skip(!id, "this record has no delivered order to lock");
  await loadDeliveredOrder(page, id);

  const before = await page.evaluate((rid) => {
    const q = window.KM.orders.records().find((r) => r.id === rid);
    return { deliveryStatus: q.deliveryStatus, statusDates: q.statusDates, savedAt: q.savedAt };
  }, id);

  /* Try both controls, then force the sync and reload. */
  await page.evaluate(() => {
    const sel = document.getElementById("qDeliveryStatusReact");
    sel.value = "Booking";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    const date = document.querySelector('#quotationReactHost input[aria-label="Order status date"]');
    if (date) {
      date.value = "2026-10-02";
      date.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 30_000 });
  await ready(page);

  const after = await page.evaluate((rid) => {
    const q = window.KM.orders.records().find((r) => r.id === rid);
    return { deliveryStatus: q.deliveryStatus, statusDates: q.statusDates, savedAt: q.savedAt };
  }, id);

  expect(after.deliveryStatus).toBe(before.deliveryStatus);
  expect(after.savedAt).toBe(before.savedAt);
  expect(JSON.stringify(after.statusDates)).toBe(JSON.stringify(before.statusDates));
});
