/* The toolbar's Save button is the only way a person commits a quote.

   Every other spec drives the save through `window.KM.quotation.save()`, which
   is the shortcut the button itself takes. If the React toolbar lost its
   handler, or the bridge stopped forwarding to the vanilla click, the model
   call would still write and the suite would stay green while the shop could
   not save at all. So this file clicks what a person clicks.

   It reads `/api/state` rather than the model for the same reason: a save that
   only reached `state.quotes` in this tab, and never the server, would pass a
   model-level assertion and disappear on reload. The reload at the end is the
   proof the record round-tripped, not merely that the panel repainted.

   The second test is the same save refused: the revision moved under it, and
   the shipping fee typed into the fold has to be in the record afterwards. The
   refuser is one extra full-state write from this page's own session, held in
   front of the save, so no second browser is needed.

   Each phase is its own `test.step`, so a 60 s timeout names the phase that used
   the time instead of reporting an empty step and losing the trace with it. */

import {
  test,
  expect,
  holdNextWrite,
  addCustomerQuote,
  addLineAndColor,
  openQuotation,
  reloadShop,
  storedQuoteByBuyer,
} from "./fixtures.mjs";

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

/* A copy with no product is the caller's skip, not a failed step: `test.skip`
   inside a step paints that step red as well as marking the test skipped. */
async function startQuote(page, buyer) {
  await openQuotation(page);
  await addCustomerQuote(page, { buyer });
  if (!(await addLineAndColor(page))) return { noProducts: true };
  return {};
}

test("the toolbar's Save button writes a quote that survives a reload", async ({ page }) => {
  const buyer = `E2e Toolbar ${Date.now()}`;
  const start = await test.step("open the Quotation tab and build a quote", async () => {
    return startQuote(page, buyer);
  });
  test.skip(!!start.noProducts, "the copy has no products to quote");

  const stored = await test.step("the first Save quote writes the record", async () => {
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
    let found = null;
    await expect
      .poll(
        async () => {
          found = (await storedQuotes(page)).find((q) => q.buyer === buyer) || null;
          return found ? found.id : "";
        },
        { timeout: 20_000 },
      )
      .not.toBe("");

    expect(found.lines || []).toHaveLength(1);

    /* The draft points at a record now, and the button says so. A click that never
       fired would leave "Save quote" on screen. */
    await expect(toolbarButton(page, "Update quote")).toBeVisible();
    return found;
  });

  await test.step("a second press is the Update path", async () => {
    /* One field changes on the server and no second quote appears under the same
       buyer. */
    await page.locator("#qDeliveryDateReact").fill("2026-12-24");
    await expect
      .poll(() => page.evaluate(() => window.KM.quotation.current().deliveryDate))
      .toBe("2026-12-24");
    await toolbarButton(page, "Update quote").click();

    await expect
      .poll(
        async () => {
          const rows = (await storedQuotes(page)).filter((q) => q.buyer === buyer);
          return rows.length === 1 ? `${rows[0].id}|${rows[0].deliveryDate || ""}` : "";
        },
        { timeout: 20_000 },
      )
      .toBe(`${stored.id}|2026-12-24`);
  });

  await test.step("the reload brings the quote back", async () => {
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
    await expect(page.locator("[data-customer-picked]")).toContainText(buyer);
  });
});

/* A save the server refuses because the revision moved must still carry the fee
   it was saving.

   The refused write is re-sent after the page re-fetches and merges its records
   into the reply. For a quote the reply already holds, that merge keeps the copy
   with the later `savedAt` — the record this save built — and re-sending the
   reply's older copy instead is how a payment row and a product filing were lost
   on the retry. A fee is the same seam with a scalar: it has no record of its
   own, so it rides whichever quote copy the retry chooses.

   The fee to type into is Shipping, found by the accessible name the fold gives
   it, so a fourth box added to the fold cannot silently change which one this
   test edits. The fold is opened from its toggle, the way a person opens it. */
test("a shipping fee survives a save the server refuses", async ({ page }) => {
  const buyer = `E2e Fee ${Date.now()}`;
  const start = await test.step("open the Quotation tab and save a quote", async () => {
    const opened = await startQuote(page, buyer);
    if (opened.noProducts) return opened;
    await toolbarButton(page, "Save quote").click();
    await expect
      .poll(async () => (await storedQuoteByBuyer(page, buyer))?.id || "", { timeout: 20_000 })
      .not.toBe("");
    return {};
  });
  test.skip(!!start.noProducts, "the copy has no products to quote");

  await test.step("type the shipping fee into the fold", async () => {
    const editor = page.locator("#quotationReactHost");
    await editor.getByRole("button", { name: /Packing, rush fee & shipping/ }).click();
    const shippingBox = editor.getByLabel("Shipping", { exact: true });
    await shippingBox.fill("250");
    await expect.poll(() => page.evaluate(() => window.KM.quotation.current().shipping)).toBe(250);

    /* Typing commits, and that write carries the quote's record as it already
       stands — no fee. Let it land, or the route below holds it instead of the
       save's write. The fee still has to be off the record and on the draft. */
    await expect.poll(() => page.evaluate(() => window.KM.sync.dirty().flag)).toBe(false);
    await expect.poll(() => page.evaluate(() => window.KM.quotation.current().shipping)).toBe(250);
    expect(
      (await storedQuoteByBuyer(page, buyer))?.shipping || 0,
      "the fee is not stored before the save",
    ).toBe(0);
  });

  const refuse = await test.step("hold the next write and press Update quote", async () => {
    const held = await holdNextWrite(page);
    await toolbarButton(page, "Update quote").click();
    return held;
  });

  await test.step("the fee is on the record after the retry", async () => {
    /* Read before the record poll: a rival that never committed would leave the
       poll below passing on a save that took no conflict path. */
    const storedFee = async () => String((await storedQuoteByBuyer(page, buyer))?.shipping || 0);
    await expect.poll(() => refuse.status(), { timeout: 20_000 }).toBe(200);
    await expect.poll(storedFee, { timeout: 20_000 }).toBe("250");
    await refuse.release();
  });
});
