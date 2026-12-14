/* The customer picker is the one Buyer-card field that is stored.

   What the unit and source tests can see: `normalizeQuote` names the key, the
   setter takes a minted id or nothing, the merge rule leaves the id alone, and
   `newCustomerId` mints one shape. What none of them can see: that the customer
   the Customers menu creates is the id this quote saves with, that a save carries it to the server,
   that a reload brings it back, and that an Update re-saves the record without
   moving the id. Those round trips are the seam this file owns, so it reloads
   rather than trusting the screen it just picked in.

   The buyer names below are already in the shop's title-cased form (`E2e`, not
   `E2E`), so every comparison is exact. Save's title-casing has its own unit
   test and is not what this seam is about; a name it would rewrite would only
   force a case-insensitive comparison that can hide a real difference.

   The test mints its own customers on fresh drafts and asserts nothing about
   counts: the copy is a real `app_state`, and the other specs add quotes to it.

   Each phase is its own `test.step`, so a 60 s timeout names the phase that used
   the time instead of reporting an empty step and losing the trace with it. */

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  openCustomerList,
  openQuotation,
  reloadShop,
  ensurePalette,
} from "./fixtures.mjs";

/* A customer is created in Customers → Add Customer and nowhere else: the form
   mints the id and opens a quote with the buyer already filled in, so the spec
   gives that quote its line and saves it. The id is read out of the draft, so
   the assertion is about what the record carries, not the label on screen.
   A copy with no product is the caller's skip, not a failed step: `test.skip`
   inside a step paints that step red as well as marking the test skipped. */
async function mintCustomer(page, buyer) {
  const minted = await addCustomerQuote(page, { buyer });
  if (!(await addLineAndColor(page))) return { id: minted, noProducts: true };
  return { id: minted };
}

/* A quote cannot be saved by the button while a part that can take a color has
   none (the color guard, e2e/quote-color-guard.spec.mjs). The first save here
   goes through the test hook, which skips that guard, but Update quote is the
   real button, so the line is colored through the real picker (`colorTheLine`
   in fixtures.mjs). */

async function saveQuote(page) {
  return page.evaluate(async () => {
    /* `save()` is the async save path: it builds the record before its first
       await, but the write is not on the server until it settles — and the reload
       below would abort one still in flight. */
    await window.KM.quotation.save();
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "", buyer: q.buyer || "" };
  });
}

async function openRecord(page, id) {
  return page.evaluate((quoteId) => {
    const q = window.KM.quotation.open(quoteId);
    return q ? { customerId: q.customerId || "", buyer: q.buyer || "" } : null;
  }, id);
}

/* The stored record, not the field on screen. */
async function storedQuote(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

test("a customer created in Customers survives a save and a reload", async ({ page }) => {
  const buyer = `E2e Customer ${Date.now()}`;
  const mint = await test.step("mint the customer on a new quote", async () => {
    const minted = await mintCustomer(page, buyer);
    /* The form filed the quote under the id and filled the name in. */
    if (!minted.noProducts) {
      await expect(page.locator("[data-customer-picked]")).toContainText(buyer);
    }
    return minted;
  });
  test.skip(!!mint.noProducts, "the copy has no products to quote");

  const saved = await test.step("save the quote", async () => {
    const record = await saveQuote(page);
    expect(record.id, "the save produced a record").not.toBe("");
    expect(record.customerId).toBe(mint.id);
    expect(record.buyer).toBe(buyer);
    return record;
  });

  /* The reload is the test: it proves the id reached the server, not merely the
     field on screen. */
  await test.step("reload and reopen the record", async () => {
    await reloadShop(page);
    await openQuotation(page);
    const reopened = await openRecord(page, saved.id);
    expect(reopened, "the saved quote is still in the record").not.toBeNull();
    expect(reopened.customerId).toBe(mint.id);
    expect(reopened.buyer).toBe(buyer);
  });

  /* And the list, opened again, shows that row selected, so the picker is not a
     value that lives only in the model. Escape closes it without picking. */
  await test.step("the picker shows the filed row selected", async () => {
    const list = await openCustomerList(page);
    await expect(list.locator(`[data-customer-pick="${mint.id}"]`)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("[data-customer-picked]")).toContainText(buyer);
    /* Pressed on the box itself, so the key goes to the control that owns it.
       Escape must only close the list: on a `type="search"` box Chromium also
       clears the value and fires `input`, which the panel reads as typing. */
    await page.locator("#qCustomerSearchReact").press("Escape");
    await expect(page.locator("#qCustomerList")).toHaveCount(0);
  });
});

test("an Update keeps the customer the quote was filed under", async ({ page }) => {
  /* Without a palette nothing can be demanded, so the guard would never fire and
     this test would pass for the wrong reason. Make sure there is one to pick
     before the line is colored. */
  await ensurePalette(page);
  const buyer = `E2e Filed ${Date.now()}`;

  const mint = await test.step("mint the customer and save the quote", async () => {
    const minted = await mintCustomer(page, buyer);
    if (minted.noProducts) return minted;
    const record = await saveQuote(page);
    expect(record.id).not.toBe("");
    expect(record.customerId).toBe(minted.id);
    return { ...minted, savedId: record.id };
  });
  test.skip(!!mint.noProducts, "the copy has no products to quote");
  const savedId = mint.savedId;

  /* A real edit, then Update quote: the record keeps the customer it was filed
     under and the name that customer carries. */
  await test.step("edit a field and press Update quote", async () => {
    await page.evaluate(() => window.KM.quotation.setField("notes", "Updated"));
    await page.getByRole("button", { name: "Update quote" }).click();

    const edited = await page.evaluate(() => {
      const q = window.KM.quotation.current();
      return { id: q.id || "", customerId: q.customerId || "", buyer: q.buyer || "" };
    });
    /* An update, not a second record, and the id stayed with it. */
    expect(edited.id).toBe(savedId);
    expect(edited.customerId).toBe(mint.id);
    expect(edited.buyer).toBe(buyer);
  });

  /* The write is asynchronous, so wait for the server before reloading. */
  await test.step("the server keeps the customer on the edited quote", async () => {
    await expect
      .poll(
        async () => {
          const rec = await storedQuote(page, savedId);
          return rec ? `${rec.customerId || ""}|${rec.buyer || ""}` : "";
        },
        { timeout: 20_000 },
      )
      .toBe(`${mint.id}|${buyer}`);
  });

  await test.step("reload and reopen the record", async () => {
    await reloadShop(page);
    await openQuotation(page);
    const reopened = await openRecord(page, savedId);
    expect(reopened, "the updated quote is still in the record").not.toBeNull();
    expect(reopened.customerId).toBe(mint.id);
    expect(reopened.buyer).toBe(buyer);
  });

  /* The list, opened again after the reload, still shows that row selected. */
  await test.step("the picker still shows the filed row", async () => {
    const list = await openCustomerList(page);
    await expect(list.locator(`[data-customer-pick="${mint.id}"]`)).toHaveAttribute("aria-selected", "true");
  });
});
