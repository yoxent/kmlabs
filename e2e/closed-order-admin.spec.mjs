/* The eddyb admin exception, on a closed order.

   Sent, paid and delivered close an order: the editor locks, the Save turns into
   Duplicate quote, and the price box stays read-only. The admin role is the one
   exception, so an old record a new rule broke can be put right in the record
   itself. This spec is that role, on a real closed record, and it checks the four
   things that make the exception usable and still safe:

     - the panel says the order is closed, and that Update quote writes the change
     - Update quote updates the record instead of copying it
     - a typed unit price is written, and is not derived over afterwards
     - a changed buyer still asks the Overwrite question before anything is written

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
const HOST = "#quotationReactHost";

const toolbar = (page, name) =>
  page.locator("[data-quotation-toolbar]").getByRole("button", { name, exact: true });
/* The React toolbar's button; the hidden vanilla `#btnSaveQuote` answers the same
   words from a surface nobody can press. */
const saveLabel = (page) => page.locator("#quotationToolbarHost [data-quotation-save]");
const notice = (page) => page.locator(`${HOST} [data-quote-admin-closed]`);
const priceBox = (page) => page.locator(HOST).getByLabel("Unit price").first();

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
  /* The page asks for its role on boot; the editor's lock answers from it. */
  await expect.poll(() => page.evaluate(() => window.__kmlabsShop.getRole())).toBe("eddyb");
  return { context, page };
}

/* The stored record, read raw, by id: a buyer name is what the swap changes. */
async function storedById(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

test("the admin corrects a closed order, and its price and buyer stay as typed", async ({ browser, baseURL }) => {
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

      /* Payment first, then delivery, then the send: a sent paper's money is
         frozen, so a Fully Paid pick after it would ask to reopen instead. */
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

    await test.step("the panel says the order is closed, and the edit is open", async () => {
      await expect(notice(page)).toBeVisible();
      await expect(notice(page)).toContainText("Closed order — admin edit");
      /* An update, not a copy: the record is what gets written. */
      await expect(saveLabel(page)).toHaveText("Update quote");
      /* The agreed price is not derived on a closed order, and this role may type
         it, so the box takes a figure instead of refusing one. */
      await expect(priceBox(page)).toBeEditable();
    });

    await test.step("a typed price reaches the record and is not derived over", async () => {
      await priceBox(page).fill("1234");
      await toolbar(page, "Update quote").click();

      await expect
        .poll(async () => (await storedById(page, closedId))?.lines?.[0]?.unitPrice ?? null, {
          timeout: 20_000,
        })
        .toBe(1234);
      /* The write corrected the paper and did not reopen the order. */
      const after = await storedById(page, closedId);
      expect([after.orderStatus, after.payStatus, after.deliveryStatus].join("|"))
        .toBe("Quote Sent|Fully Paid|Delivered");
      /* The figure the admin typed is still the one on screen: a page that derived
         a price again would show its own suggestion here. */
      await expect(priceBox(page)).toHaveValue("1234");
      await expect
        .poll(() => page.evaluate(() => Number(window.KM.quotation.current().lines[0].unitPrice)))
        .toBe(1234);
      await expect(notice(page)).toBeVisible();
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
