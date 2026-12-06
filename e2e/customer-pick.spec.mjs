/* The customer picker is the one Buyer-card field that is stored.

   What the unit and source tests can see: `normalizeQuote` names the key, the
   setter takes a minted id or nothing, the merge rule leaves the id alone, and
   `newCustomerId` mints one shape. What none of them can see: that New customer
   reaches the bridge from the panel, that a save carries the id to the server,
   that a reload brings it back, and that renaming the buyer — the one edit that
   passes through the buyer-swap prompt — overwrites the record without moving
   the id. Those round trips are the seam this file owns, so it reloads rather
   than trusting the screen it just typed into.

   The buyer names below are already in the shop's title-cased form (`E2e`, not
   `E2E`), so every comparison is exact. Save's title-casing has its own unit
   test and is not what this seam is about; a name it would rewrite would only
   force a case-insensitive comparison that can hide a real difference.

   The test mints its own customers on fresh drafts and asserts nothing about
   counts: the copy is a real `app_state`, and the other specs add quotes to it. */

import { test, expect, openQuotation, ensurePalette } from "./fixtures.mjs";

/* A draft with one line, because a quote with nothing on it is not saveable. */
async function newDraftWithLine(page) {
  return page.evaluate(() => {
    const products = window.KM.state().products;
    if (!products.length) return 0;
    window.KM.quotation.newQuote();
    window.KM.quotation.addLine(products[0].id, 1);
    return window.KM.quotation.current().lines.length;
  });
}

/* Type a buyer and press New customer. The mint reads the draft, not the input
   box, so wait for the draft rather than sleeping a fixed time. */
async function mintCustomer(page, buyer) {
  await page.locator("#qBuyerReact").fill(buyer);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(buyer);
  await page.getByRole("button", { name: "New customer" }).click();
  const minted = await page.locator("#qCustomerReact").inputValue();
  expect(minted, "the picker holds the id the mint produced").not.toBe("");
  return minted;
}

/* A quote cannot be saved by the button while a part that can take a color has
   none (the color guard, e2e/quote-color-guard.spec.mjs). The first save here
   goes through the test hook, which skips that guard, but Update quote is the
   real button, so the line is colored first through the real picker. A line with
   nothing to color has no Colors fold, and a spool with no palette has nothing to
   pick, so both fall straight through. */
async function colorTheLine(page) {
  const host = "#quotationReactHost";
  const toggle = page.locator(`${host} .line-colors-toggle`).first();
  if (!(await toggle.count())) return;
  const empty = page.locator(`${host} .line-color-pick.is-empty`);
  if (!(await empty.count())) await toggle.click();
  /* A line has at most a few parts; the bound only stops a stuck loop. */
  for (let i = 0; i < 8 && (await empty.count()); i++) {
    await empty.first().click();
    const options = page.locator(".line-color-opt");
    if (!(await options.count())) break;
    await options.first().click();
    const done = page.locator("#lineColorDone");
    if (await done.isVisible()) await done.click();
  }
}

async function saveQuote(page) {
  return page.evaluate(() => {
    window.KM.quotation.save();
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

async function reloadShop(page) {
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  await openQuotation(page);
}

/* The stored record, not the field on screen. */
async function storedQuote(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

test("a minted customer survives a save and a reload", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const buyer = `E2e Customer ${Date.now()}`;
  const minted = await mintCustomer(page, buyer);
  /* The mint files the quote under the id and does not rewrite the name. */
  await expect(page.locator("#qBuyerReact")).toHaveValue(buyer);

  const saved = await saveQuote(page);
  expect(saved.id, "the save produced a record").not.toBe("");
  expect(saved.customerId).toBe(minted);
  expect(saved.buyer).toBe(buyer);

  /* The reload is the test: it proves the id reached the server, not merely the
     field on screen. */
  await reloadShop(page);
  const reopened = await openRecord(page, saved.id);
  expect(reopened, "the saved quote is still in the record").not.toBeNull();
  expect(reopened.customerId).toBe(minted);
  expect(reopened.buyer).toBe(buyer);

  /* And the panel shows both, so the picker is not a value that lives only in
     the model. */
  await expect(page.locator("#qCustomerReact")).toHaveValue(minted);
  await expect(page.locator("#qBuyerReact")).toHaveValue(buyer);
});

test("a renamed buyer keeps the customer it was filed under", async ({ page }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  /* Without a palette nothing can be demanded, so the guard would never fire and
     this test would pass for the wrong reason. Make sure there is one to pick. */
  await ensurePalette(page);
  await colorTheLine(page);
  const original = `E2e Filed ${Date.now()}`;
  const minted = await mintCustomer(page, original);
  const saved = await saveQuote(page);
  expect(saved.id).not.toBe("");
  expect(saved.customerId).toBe(minted);

  /* A different name on a saved quote is a different order, so Update quote asks
     first. Overwrite is the path that re-saves the same record. */
  const renamed = `${original} Renamed`;
  await page.locator("#qBuyerReact").fill(renamed);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(renamed);
  await page.getByRole("button", { name: "Update quote" }).click();
  await expect(page.locator("#confirmOverlay")).toBeVisible();
  await page.locator("#confirmOk").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();

  const edited = await page.evaluate(() => {
    const q = window.KM.quotation.current();
    return { id: q.id || "", customerId: q.customerId || "", buyer: q.buyer || "" };
  });
  /* An overwrite, not a second record, and the name changed while the id did
     not: the two fields are independent. */
  expect(edited.id).toBe(saved.id);
  expect(edited.customerId).toBe(minted);
  expect(edited.buyer).toBe(renamed);

  /* The write is asynchronous, so wait for the server before reloading. */
  await expect
    .poll(
      async () => {
        const rec = await storedQuote(page, saved.id);
        return rec ? `${rec.customerId || ""}|${rec.buyer || ""}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe(`${minted}|${renamed}`);

  await reloadShop(page);
  const reopened = await openRecord(page, saved.id);
  expect(reopened, "the renamed quote is still in the record").not.toBeNull();
  expect(reopened.customerId).toBe(minted);
  expect(reopened.buyer).toBe(renamed);

  /* The picker still selects that customer, and now labels it by this quote: the
     newest name wins, which is the grouping rule the panel reads. */
  await expect(page.locator(`#qCustomerReact option[value="${minted}"]`)).toHaveText(renamed);
});
