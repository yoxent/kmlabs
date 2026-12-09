/* §6 commercial freeze, on a paper that is already out.

   A sent quote keeps its buyer-facing half still — lines, colours, print,
   rate slot, buyer, fees, specials and payments are disabled — while
   production, delivery, and buyer notes keep moving. Reopening is the way
   back, and it asks first because the buyer may still be holding the old paper.

   A disabled control is not the rule, so one step goes past it: the spec drops
   the qty box's `disabled` attribute and types, and the writer refuses the value.
   That is the stale-tab case — the shop has a sent paper open in another tab. */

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
  await savedQuote(page, "Freeze " + Date.now());
  await openTheLine(page);

  await setOrderStatus(page, "Quote Sent");

  /* The note and the frozen half. */
  await expect(page.locator("[data-quote-frozen]")).toBeVisible();
  await expect(page.locator("[data-quote-frozen]")).toHaveText(
    "Quote sent — click a locked field to reopen and edit.",
  );
  await expect(page.getByPlaceholder("Search a product")).toBeDisabled();
  await expect(page.locator('#quotationReactHost .litem-nums input[type="number"]').first()).toBeDisabled();
  await expect(page.locator("#qRateSetReact")).toBeDisabled();
  await expect(page.locator("#qCustomerSearchReact")).toBeDisabled();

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

  /* Fees and payments sit on the paper — locked until reopen. */
  await page.getByRole("button", { name: /Packing, rush fee & shipping/ }).click();
  await expect(page.locator("#quotationReactHost").getByLabel("Packing")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add payment", exact: true })).toBeDisabled();

  /* Delivery still moves (fulfillment, not the paper). */
  const fulfillment = page.getByRole("button", { name: /^Show$|^Hide$/ }).first();
  if ((await fulfillment.textContent()) === "Show") await fulfillment.click();
  await page.selectOption("#qDeliveryStatusReact", "Booking");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().deliveryStatus))
    .toBe("Booking");

  /* Cancel keeps the freeze: the write lives in the confirm's callback. */
  await page.selectOption("#qOrderStatusReact", "Pending");
  await expect(page.locator("#confirmOverlay")).toBeVisible();
  await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
  await page.locator("#confirmCancel").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();
  await expect(page.locator("[data-quote-frozen]")).toBeVisible();
  await expect(page.locator("#qOrderStatusReact")).toHaveValue("Quote Sent");

  /* A locked field opens the same reopen dialog — no trip through Fulfillment. */
  await page.locator('#quotationReactHost .litem-nums input[type="number"]').first().click({ force: true });
  await expect(page.locator("#confirmOverlay")).toBeVisible();
  await expect(page.locator("#confirmTitle")).toHaveText("Edit a sent quote?");
  await page.locator("#confirmCancel").click();
  await expect(page.locator("#confirmOverlay")).toBeHidden();

  /* Confirming reopens the paper, and the fees it collected stay. */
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
