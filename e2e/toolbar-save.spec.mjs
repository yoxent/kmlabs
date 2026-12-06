/* The toolbar's Save button is the only way a person commits a quote.

   Every other spec drives the save through `window.KM.quotation.save()`, which
   is the shortcut the button itself takes. If the React toolbar lost its
   handler, or the bridge stopped forwarding to the vanilla click, the model
   call would still write and the suite would stay green while the shop could
   not save at all. So this file clicks what a person clicks.

   It reads `/api/state` rather than the model for the same reason: a save that
   only reached `state.quotes` in this tab, and never the server, would pass a
   model-level assertion and disappear on reload. The reload at the end is the
   proof the record round-tripped, not merely that the panel repainted. */

import { test, expect, newDraftWithLine, openQuotation, reloadShop } from "./fixtures.mjs";

/* The stored record, not the model in the tab. */
async function storedQuotes(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state?.quotes || [];
}

/* The visible toolbar. The vanilla surface keeps a button with the same words,
   hidden under the React peel; scoping to the React toolbar keeps the click on
   the one a person can reach. */
function toolbarButton(page, name) {
  return page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name, exact: true });
}

test("the toolbar's Save button writes a quote that survives a reload", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const buyer = `E2e Toolbar ${Date.now()}`;
  await page.locator("#qBuyerReact").fill(buyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(buyer);

  const save = toolbarButton(page, "Save quote");
  await expect(save).toBeVisible();

  /* Nothing under this buyer is stored yet, so whatever the poll below finds was
     written by this click. The timestamped name makes that true already; the read
     costs one request and it says the precondition outright instead of leaving a
     pre-existing record to surface as a confusing second row further down. */
  expect((await storedQuotes(page)).filter((q) => q.buyer === buyer)).toHaveLength(0);

  await save.click();

  /* The click handler does not hand back the write's promise, so the server is
     the only place to wait for the record. */
  let stored = null;
  await expect
    .poll(
      async () => {
        stored = (await storedQuotes(page)).find((q) => q.buyer === buyer) || null;
        return stored ? stored.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");

  expect(stored.lines || []).toHaveLength(1);

  /* The draft points at a record now, and the button says so. A click that never
     fired would leave "Save quote" on screen. */
  const update = toolbarButton(page, "Update quote");
  await expect(update).toBeVisible();

  /* A second press is the Update path: one field changes on the server and no
     second quote appears under the same buyer. */
  await page.locator("#qDeliveryDateReact").fill("2026-12-24");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().deliveryDate))
    .toBe("2026-12-24");
  await update.click();

  await expect
    .poll(
      async () => {
        const rows = (await storedQuotes(page)).filter((q) => q.buyer === buyer);
        return rows.length === 1 ? `${rows[0].id}|${rows[0].deliveryDate || ""}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe(`${stored.id}|2026-12-24`);

  /* The reload is the test: the quote has to come back from the server, not
     from the tab that just wrote it. */
  await reloadShop(page);
  await openQuotation(page);
  const reopened = await page.evaluate((id) => {
    const q = window.KM.quotation.open(id);
    return q ? { buyer: q.buyer, deliveryDate: q.deliveryDate } : null;
  }, stored.id);
  expect(reopened, "the saved quote is still in the record").not.toBeNull();
  expect(reopened.buyer).toBe(buyer);
  expect(reopened.deliveryDate).toBe("2026-12-24");
  await expect(page.locator("#qBuyerReact")).toHaveValue(buyer);
});
