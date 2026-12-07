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

import { test, expect, newDraftWithLine, openQuotation, ensurePalette } from "./fixtures.mjs";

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
  if (!(await empty.count())) {
    await toggle.click();
    /* The fold paints after the click; counting at once would see no pick. */
    await empty.first().waitFor({ state: "attached", timeout: 3_000 }).catch(() => {});
  }
  const overlay = page.locator("#lineColorOverlay");
  const enabledOptions = page.locator("#lineColorOpts .line-color-opt:not([disabled])");
  const done = page.locator("#lineColorDone");
  /* What each pass saw, so a modal left open says why instead of timing out on a
     later click that it happens to cover. */
  const trail = [];
  /* A pick whose material has no color to offer (no palette, or every color out
     of stock) is closed and left empty, the way the guard leaves it: it asks
     nothing of a part that cannot take a color. `skipped` is how many sit at the
     front of the empty picks, so the next pass opens the one after them. */
  let skipped = 0;
  /* A line has at most a few parts; the bound only stops a stuck loop. */
  for (let i = 0; i < 8 && (await empty.count()) > skipped; i++) {
    await empty.nth(skipped).click();
    /* The options are painted before the overlay is shown, so a visible overlay
       is the signal that they are there: reading them right after the click found
       none and left the modal open. */
    await expect(overlay, "the Colors modal opens when a pick is pressed").toBeVisible();
    const offered = await enabledOptions.count();
    trail.push(`pass ${i}: ${await empty.count()} empty, ${skipped} skipped, ${offered} pickable`);
    if (!offered) {
      await done.click();
      await expect(overlay).toBeHidden();
      skipped += 1;
      continue;
    }
    await enabledOptions.first().click();
    /* Choosing closes the modal; the Close button is only for one that stayed. */
    if (await overlay.isVisible()) await done.click();
    await expect(overlay).toBeHidden();
  }
  if (await overlay.isVisible()) {
    const toast = ((await page.locator("#toast").textContent().catch(() => "")) || "").trim();
    const line = await page.evaluate(() => {
      const l = (window.KM.quotation.current().lines || [])[0] || {};
      return { colors: l.colors || [], colorways: (l.colorways || []).length };
    });
    throw new Error(
      "colorTheLine left the Colors modal open. " + trail.join(" | ")
        + ` | still empty: ${await empty.count()} | toast: ${JSON.stringify(toast)}`
        + ` | line: ${JSON.stringify(line)}`,
    );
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
