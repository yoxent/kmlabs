/* The eddyb admin session, on a closed order.

   Until 2026-12-13 a closed order (sent, paid, delivered) locked the editor, and
   only the eddyb role could correct one: the panel said "Closed order — admin
   edit", and Save offered a copy for every other role. The shop's owner made that
   the rule for everyone, so the exception and its notice are gone: a closed order
   opens on Update quote for both roles (`editorClosedLocked` answers false).

   What this file still proves, and nothing else does:

     - an eddyb session reaches the editor and saves a correction to a closed order
     - a changed buyer still asks the Overwrite question first, on a saved quote,
       and nothing is written until the question is answered

   It no longer claims a typed unit price survives on a closed order. The agreed
   price follows the quote's rate slot like any other status (`quoteIsLocked`
   answers false), so the editor derives it again.

   A role is a fact about the session row, so it cannot be switched on a page that
   already holds kmlabs. The spec opens a browser of its own and unlocks it with
   the admin code, the way `e2e/fixtures.mjs` unlocks with the shop code. That
   code is the copy's own: `scripts/pglite-dev.mjs` writes `EDDYB_TEST_CODE`
   (`admintest` by default) into the copy's `.env.local`.

   Each stage is its own `test.step`, so a 60s timeout in the report or the trace
   names the stage that never finished. */

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  pickCustomerRow,
  storedQuoteByBuyer,
} from "./fixtures.mjs";

const EDDYB_CODE = process.env.EDDYB_TEST_CODE || "admintest";

const toolbar = (page, name) =>
  page.locator("[data-quotation-toolbar]").getByRole("button", { name, exact: true });
/* The React toolbar's button; the hidden vanilla `#btnSaveQuote` answers the same
   words from a surface nobody can press. */
const saveLabel = (page) => page.locator("#quotationToolbarHost [data-quotation-save]");
const closedNotice = (page) => page.locator("#quotationReactHost [data-quote-admin-closed]");

/* A browser of its own, unlocked as the admin. */
async function openAdmin(browser, baseURL) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/");
  /* Same 60 s budget as the page fixture's unlock: a rebuild can hold the route. */
  const unlock = await page.request.post("/api/session", {
    timeout: 60_000,
    headers: { "x-kmlabs-code": EDDYB_CODE, "content-type": "application/json" },
    data: { trust: false },
  });
  if (!unlock.ok()) {
    await context.close();
    throw new Error(
      `the copy refused the admin code "${EDDYB_CODE}" (HTTP ${unlock.status()}). `
        + "Set EDDYB_TEST_CODE to the copy's own eddyb code.",
    );
  }
  /* The reply names the role the server put on the session row, which is what the
     page and the merge both read. */
  expect((await unlock.json()).role).toBe("eddyb");
  await page.goto("/");
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  /* The page asks for its role on boot. */
  await expect.poll(() => page.evaluate(() => window.__kmlabsShop.getRole())).toBe("eddyb");
  return { context, page };
}

/* The stored record, read raw, by id: a buyer name is what the swap changes. */
async function storedById(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

test("the admin corrects a closed order, and a changed buyer asks first", async ({ browser, baseURL }) => {
  const admin = await openAdmin(browser, baseURL);
  const page = admin.page;
  const stamp = Date.now();
  const otherBuyer = `E2e Admin Other ${stamp}`;
  const closedBuyer = `E2e Admin Closed ${stamp}`;
  let otherId = "";
  let closedId = "";

  try {
    /* A copy with no product cannot quote; the step is written out of it rather
       than timing out on a save that had nothing to write. */
    test.skip(
      !(await page.evaluate(() => (window.KM.state().products || []).length > 0)),
      "this copy has no products to quote from",
    );

    await test.step("a second customer, so the closed order's buyer has somewhere to go", async () => {
      /* A customer row is a quote in this shop, so this one is saved: the buyer
         picker offers the rows the book holds, not a minted name. */
      otherId = await addCustomerQuote(page, { buyer: otherBuyer });
      await addLineAndColor(page);
      await toolbar(page, "Save quote").click();
      await expect
        .poll(async () => (await storedQuoteByBuyer(page, otherBuyer))?.id || "", { timeout: 10_000 })
        .not.toBe("");
    });

    await test.step("save a quote and close it: paid, delivered, sent", async () => {
      await addCustomerQuote(page, { buyer: closedBuyer });
      await addLineAndColor(page);
      await toolbar(page, "Save quote").click();
      await expect
        .poll(async () => (await storedQuoteByBuyer(page, closedBuyer))?.id || "", { timeout: 10_000 })
        .not.toBe("");

      /* Payment first, then delivery, then the send: the send is what files the
         record and issues its bill. */
      await page.selectOption("#qPayStatusReact", "Fully Paid");
      await page.selectOption("#qDeliveryStatusReact", "Delivered");
      /* Delivered is a promise the shop keeps off-app as often as not, so it asks
         rather than blocks while production is open. It always asks here: the
         new order is not marked Done. */
      await expect(page.locator("#confirmTitle")).toHaveText("Production still open");
      await page.locator("#confirmOk").click();
      await expect(page.locator("#confirmOverlay")).toBeHidden();
      /* The send files the record in the same press, then issues its bill. */
      await page.selectOption("#qOrderStatusReact", "Quote Sent");

      await expect
        .poll(
          async () => {
            const stored = await storedQuoteByBuyer(page, closedBuyer);
            if (!stored) return "";
            closedId = stored.id;
            return [stored.orderStatus, stored.payStatus, stored.deliveryStatus].join("|");
          },
          { timeout: 20_000 },
        )
        .toBe("Quote Sent|Fully Paid|Delivered");
    });

    await test.step("the closed order opens on Update quote, with no admin notice", async () => {
      /* The exception's own line is gone: both roles now edit a closed order, so
         the panel has nothing special to say about it. */
      await expect(closedNotice(page)).toHaveCount(0);
      await expect(saveLabel(page)).toHaveText("Update quote");
    });

    await test.step("a changed buyer asks before it overwrites the closed order", async () => {
      await pickCustomerRow(page, otherId);
      await toolbar(page, "Update quote").click();

      await expect(page.locator("#confirmOverlay")).toBeVisible();
      await expect(page.locator("#confirmTitle")).toHaveText("Overwrite this quote?");
      /* The question names the buyer the record was made for, so the press is a
         real choice rather than a hurdle. */
      await expect(page.locator("#confirmOverlay")).toContainText(closedBuyer);
      await expect(page.locator("#confirmOk")).toHaveText("Overwrite");
      /* Nothing is written while the question stands. */
      expect((await storedById(page, closedId))?.buyer).toBe(closedBuyer);

      await page.locator("#confirmOk").click();
      await expect(page.locator("#confirmOverlay")).toBeHidden();
      await expect
        .poll(async () => (await storedById(page, closedId))?.buyer, { timeout: 20_000 })
        .toBe(otherBuyer);
      await expect(page.locator("[data-customer-picked]")).toContainText(otherBuyer);
    });
  } finally {
    await admin.context.close();
  }
});
