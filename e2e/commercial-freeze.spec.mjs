/* §6 commercial freeze, on a paper that is already out.

   A sent quote keeps its buyer-facing half still: lines, colours, print, rate
   slot, buyer, fees, specials and payments are locked. The paper's buttons stay
   pressable, so a press asks the reopen question instead of doing nothing, while
   production, delivery, and buyer notes keep moving. Reopening is the way
   back, and it asks first because the buyer may still be holding the old paper.

   A disabled control is not the rule, so one step goes past it: the spec drops
   the qty box's `disabled` attribute and types, and the writer refuses the value.
   That is the stale-tab case — the shop has a sent paper open in another tab.

   Each stage is its own `test.step`, so a 60s timeout in the HTML report or the
   trace names the stage that never finished. */

import { test, expect, addCustomerQuote, addLineAndColor } from "./fixtures.mjs";

async function settle(page) {
  await expect
    .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
    .toBe(false);
}

/* Add Customer is the only way a quote gets a buyer, so it starts one; the line
   is coloured because Save refuses an unpicked colour. */
async function savedQuote(page, buyer) {
  await addCustomerQuote(page, { buyer });
  const lined = await addLineAndColor(page);
  test.skip(!lined, "this seed has no products to quote from");
  await page.evaluate(() => window.KM.quotation.save());
  await settle(page);
  await expect
    .poll(
      () => page.evaluate((b) => window.KM.orders.records().some((q) => q.buyer === b), buyer),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function openTheLine(page) {
  const toggle = page.locator("#quotationReactHost .litem-toggle").first();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(page.getByPlaceholder("Search a product")).toBeVisible();
}

/* The freeze reads the stored record, so the status has to reach it: a status box
   writes the draft, and the record only moves when the quote is Updated. The
   draft shows Quote Sent the instant the box changes, and a check taken then is a
   check of an unsaved draft — which is the accepted older-blob gap, not the rule. */
async function setOrderStatus(page, value) {
  await page.selectOption("#qOrderStatusReact", value);
  await page.evaluate(() => window.KM.quotation.save());
  await waitForStoredStatus(page, value);
}

async function waitForStoredStatus(page, value) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const cur = window.KM.quotation.current();
          const rec = window.KM.orders.records().find((q) => q.id === cur.id);
          return rec ? rec.orderStatus : "";
        }),
      { timeout: 20_000 },
    )
    .toBe(value);
}

test("a sent quote freezes its lines, keeps its fulfillment writable, and asks before reopening", async ({ page }) => {
  await test.step("save a quote with one coloured line", async () => {
    await savedQuote(page, "Freeze " + Date.now());
    await openTheLine(page);
  });

  await test.step("mark the quote Quote Sent", async () => {
    await setOrderStatus(page, "Quote Sent");
  });

  await test.step("the frozen half is locked and says so", async () => {
    await expect(page.locator("[data-quote-frozen]")).toBeVisible();
    await expect(page.locator("[data-quote-frozen]")).toContainText("Quote sent — the paper is out.");
    /* One press that always works, whatever else is disabled. */
    await expect(page.locator("[data-quote-reopen]")).toBeVisible();
    await expect(page.getByPlaceholder("Search a product")).toBeDisabled();
    await expect(page.locator('#quotationReactHost .litem-nums input[type="number"]').first()).toBeDisabled();
    /* The rate slot and the buyer are paper too, but their press has to reach the
       guard that asks the question, so they stay pressable. */
    await expect(page.locator("#qRateSetReact")).toBeEnabled();
    await expect(page.locator("#qCustomerSearchReact")).toBeEnabled();
  });

  await test.step("a frozen button asks to reopen instead of doing nothing", async () => {
    const before = await page.evaluate(() => window.KM.quotation.current().lines.length);
    await page.locator("#quotationReactHost [data-qdel]").first().click();
    await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
    await page.locator("#confirmCancel").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
    expect(await page.evaluate(() => window.KM.quotation.current().lines.length)).toBe(before);
  });

  await test.step("a typed value on a frozen line is refused", async () => {
    /* The disabled attribute is not the rule. A stale tab or a script can drop it
       and type, so the spec does exactly that and reads the record back: the write
       is refused inside the writer, not merely by the control. */
    const qty = page.locator('#quotationReactHost .litem-nums input[type="number"]').first();
    const before = await page.evaluate(() => window.KM.quotation.current().lines[0].qty);
    await page.evaluate(() => {
      document.querySelector('#quotationReactHost .litem-nums input[type="number"]').removeAttribute("disabled");
    });
    await qty.fill("9");
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.KM.quotation.current().lines[0].qty)).toBe(before);
    /* The write is refused by opening the reopen dialog, so clear it here: it
       covers the page and the fee card below cannot be clicked behind it. */
    if (await page.locator("#confirmOverlay").isVisible()) {
      await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
      await page.locator("#confirmCancel").click();
      await expect(page.locator("#confirmOverlay")).toBeHidden();
    }
    /* Put the control back the way the shop painted it. The reopen dialog only
       opens for a *disabled* control, so leaving this box enabled would make the
       locked-field stage below click a live input and see no question. */
    await page.evaluate(() => {
      document.querySelector('#quotationReactHost .litem-nums input[type="number"]').setAttribute("disabled", "");
    });
  });

  await test.step("fees and payments are locked", async () => {
    await page.getByRole("button", { name: /Packing, rush fee & shipping/ }).click();
    await expect(page.locator("#quotationReactHost").getByLabel("Packing")).toBeDisabled();
    /* Add payment is a button, so it stays pressable and the guard answers. */
    const addPayment = page.getByRole("button", { name: "Add payment", exact: true });
    await expect(addPayment).toBeEnabled();
    const paymentsBefore = await page.evaluate(() => (window.KM.quotation.current().payments || []).length);
    /* The press reaches the panel's own handler without depending on the fold
       being open; the dialog is the claim under test. */
    await addPayment.evaluate((el) => el.click());
    await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
    await page.locator("#confirmCancel").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
    expect(await page.evaluate(() => (window.KM.quotation.current().payments || []).length)).toBe(paymentsBefore);
  });

  await test.step("delivery still moves", async () => {
    const fulfillment = page.getByRole("button", { name: /^Show$|^Hide$/ }).first();
    if ((await fulfillment.textContent()) === "Show") await fulfillment.click();
    await page.selectOption("#qDeliveryStatusReact", "Booking");
    await expect
      .poll(() => page.evaluate(() => window.KM.quotation.current().deliveryStatus))
      .toBe("Booking");
  });

  await test.step("Cancel keeps the freeze", async () => {
    await page.selectOption("#qOrderStatusReact", "Pending");
    await expect(page.locator("#confirmOverlay")).toBeVisible();
    await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
    await page.locator("#confirmCancel").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
    await expect(page.locator("[data-quote-frozen]")).toBeVisible();
    await expect(page.locator("#qOrderStatusReact")).toHaveValue("Quote Sent");
  });

  await test.step("a locked field opens the reopen dialog", async () => {
    /* No trip through Fulfillment: the click itself asks. */
    const frozenQty = page.locator('#quotationReactHost .litem-nums input[type="number"]').first();
    await expect(frozenQty).toBeDisabled();
    await frozenQty.click({ force: true });
    await expect(page.locator("#confirmOverlay")).toBeVisible();
    await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
    await page.locator("#confirmCancel").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
  });

  await test.step("Reopen unlocks the paper and keeps its fees", async () => {
    await page.selectOption("#qOrderStatusReact", "Pending");
    await expect(page.locator("#confirmOverlay")).toBeVisible();
    await expect(page.locator("#confirmOk")).toHaveText("Reopen and edit");
    await page.locator("#confirmOk").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
    /* Confirm writes the draft first; wait for that before Update, so a save that
       raced the callback cannot re-read Quote Sent off a stale control. */
    await expect
      .poll(() => page.evaluate(() => window.KM.quotation.current().orderStatus))
      .toBe("Pending");
    /* A status box writes the draft; Update is what puts it on the record. Pressing
       it proves the reopened paper can be saved, and that the freeze guard lets the
       write through once the order is Pending again. */
    await page.evaluate(async () => {
      await window.KM.quotation.save();
    });
    await waitForStoredStatus(page, "Pending");
    await expect(page.locator("[data-quote-frozen]")).toBeHidden();
    await expect(page.locator("#qOrderStatusReact")).toHaveValue("Pending");
    await expect(page.getByPlaceholder("Search a product")).toBeEnabled();
    await expect(page.locator("#qRateSetReact")).toBeEnabled();
    await expect(page.locator("#qCustomerSearchReact")).toBeEnabled();
    await expect(page.locator("#quotationReactHost").getByLabel("Packing")).toBeEnabled();
    await expect(page.getByRole("button", { name: "Add payment", exact: true })).toBeEnabled();
  });
});
