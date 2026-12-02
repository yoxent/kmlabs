/* A completed order is locked against edits.

   Sent, paid, and delivered together close a sale, so the record is read-only:
   the four status dropdowns and their date boxes refuse to write, the calendar
   refuses to drag it, and Save quote offers Duplicate quote rather than Update.

   The reload test is the one that matters: it proves the refusal reached the
   server and not merely the screen. */

import { test, expect } from "./fixtures.mjs";
import { readFileSync } from "node:fs";

/* A delivered order from the copy, so the test starts from a real record. The
   copy is the raw `app_state` row, so the quotes sit under `payload`. */
function pickDeliveredId() {
  const copy = JSON.parse(readFileSync("test-data/shop-copy.json", "utf8"));
  const quotes = (copy.payload && copy.payload.quotes) || [];
  const done = quotes.find((q) => q && q.deliveryStatus === "Delivered" && q.id);
  if (!done) throw new Error("the shop copy has no delivered order to check");
  return done.id;
}

async function ready(page) {
  await page.evaluate(() => window.KM.setTab("customers"));
  await expect(page.locator("#panel-customers")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.KM.customers.records().length), { timeout: 30_000 })
    .toBeGreaterThan(0);
}

async function loadDeliveredOrder(page, id) {
  await ready(page);
  await page.evaluate(() => {
    const b = document.querySelector('#custCompleted [data-cust-completed="on"]');
    if (b) b.click();
  });
  await expect(page.locator(`#custBody tr[data-record="${id}"]`)).toBeAttached({ timeout: 20_000 });
  await page.evaluate((recordId) => window.KM.customers.load(recordId), id);
  await expect(page.locator("#panel-quotation")).toBeVisible({ timeout: 10_000 });
}

test("a completed order offers Duplicate quote, not Update", async ({ page }) => {
  await loadDeliveredOrder(page, pickDeliveredId());
  await expect(page.locator("#btnSaveQuote")).toHaveText("Duplicate quote");
});

test("a status date cannot be changed on a completed order", async ({ page }) => {
  const id = pickDeliveredId();
  await loadDeliveredOrder(page, id);

  /* Find a track whose box is live, and read what it holds. A Pending track is
     already disabled, so editing one would prove nothing. */
  const target = await page.evaluate(() => {
    const map = { order: "qOrderStatusDate", pay: "qPayStatusDate",
                  delivery: "qDeliveryStatusDate", production: "qProductionStatusDate" };
    for (const [track, elId] of Object.entries(map)) {
      const el = document.getElementById(elId);
      if (el && !el.disabled) return { track, elId, value: el.value };
    }
    return null;
  });
  expect(target, "a live date box exists on this order").toBeTruthy();

  const attempt = "2026-10-01";
  await page.evaluate(({ elId, value }) => {
    const el = document.getElementById(elId);
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, { elId: target.elId, value: attempt });
  await page.waitForTimeout(600);

  /* The screen goes back: a refused edit must not sit there looking saved. */
  const shown = await page.locator("#" + target.elId).inputValue();
  expect(shown, "the box is restored to the stored day").toBe(target.value);

  const stored = await page.evaluate(({ id, track }) => {
    const q = window.KM.customers.records().find((r) => r.id === id);
    return (q.statusDates && q.statusDates[track]) || {};
  }, { id, track: target.track });
  expect(Object.values(stored)).not.toContain(attempt);
});

test("a status dropdown cannot be changed on a completed order", async ({ page }) => {
  const id = pickDeliveredId();
  await loadDeliveredOrder(page, id);

  const before = await page.evaluate(
    (rid) => window.KM.customers.records().find((q) => q.id === rid).deliveryStatus,
    id,
  );
  await page.evaluate(() => {
    const el = document.getElementById("qDeliveryStatus");
    el.value = el.value === "Booking" ? "In transit" : "Booking";
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(600);

  await expect(page.locator("#qDeliveryStatus")).toHaveValue(before);
  const after = await page.evaluate(
    (rid) => window.KM.customers.records().find((q) => q.id === rid).deliveryStatus,
    id,
  );
  expect(after).toBe(before);
});

test("the refusal survives a reload, so nothing reached the server", async ({ page }) => {
  const id = pickDeliveredId();
  await loadDeliveredOrder(page, id);

  const before = await page.evaluate((rid) => {
    const q = window.KM.customers.records().find((r) => r.id === rid);
    return { deliveryStatus: q.deliveryStatus, statusDates: q.statusDates, savedAt: q.savedAt };
  }, id);

  /* Try both controls, then force the sync and reload. */
  await page.evaluate(() => {
    const sel = document.getElementById("qDeliveryStatus");
    sel.value = "Booking";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    const date = document.getElementById("qOrderStatusDate");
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
    const q = window.KM.customers.records().find((r) => r.id === rid);
    return { deliveryStatus: q.deliveryStatus, statusDates: q.statusDates, savedAt: q.savedAt };
  }, id);

  expect(after.deliveryStatus).toBe(before.deliveryStatus);
  expect(after.savedAt).toBe(before.savedAt);
  expect(JSON.stringify(after.statusDates)).toBe(JSON.stringify(before.statusDates));
});
