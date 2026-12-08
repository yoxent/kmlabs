/* The two Buyer-card customer flows no model test can see.

   Renaming: the directory row's own button turns its name into a box, and the
   id stays the identity — so the row, the quote left open in the editor and the
   stored record all follow the new spelling, and a reload reads it back.

   Loading: a pick writes the customer's number, address and handles onto the
   card, not just its name. Those values live on the customer's newest quote, so
   this spec writes them there first (the form for number and address, the card
   for the handle) and then picks the customer on a fresh draft, which is the
   only way to see the pick load them rather than the form.

   Both tests mint their own customer on a fresh draft; the copy is the e2e one.
*/

import {
  test,
  expect,
  addCustomerQuote,
  addLineAndColor,
  openCustomers,
  openQuotation,
  pickCustomerRow,
  reloadShop,
} from "./fixtures.mjs";

const panel = (page) => page.locator("[data-customers-panel]");
const card = (page) => page.locator("#quotationReactHost");

test("a rename keeps the customer's quotes and reaches the open quote", async ({ page }) => {
  const stamp = Date.now();
  const buyer = `E2e Rename ${stamp}`;
  const renamed = `E2e Renamed ${stamp}`;

  const customerId = await addCustomerQuote(page, { buyer });
  test.skip(!(await addLineAndColor(page)), "the copy has no products to quote");
  const quoteId = await page.evaluate(async () => {
    await window.KM.quotation.save();
    return window.KM.quotation.current().id || "";
  });
  expect(quoteId, "the quote was saved").toBeTruthy();
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        return (state?.quotes || []).some((q) => q.id === quoteId);
      },
      { timeout: 20_000 },
    )
    .toBe(true);

  /* The pick key is the customer's id, which is what the rename has to keep. */
  await openQuotation(page);
  await expect(page.locator("[data-customer-picked]")).toHaveAttribute("data-customer-picked", customerId);

  await openCustomers(page);
  const row = panel(page).locator(`tr[data-customer="${customerId}"]`);
  await expect(row).toContainText(buyer);

  /* The row's button turns its name into a box; Save closes it. */
  await row.locator(`[data-customer-rename="${customerId}"]`).click();
  await page.getByLabel(`New name for ${buyer}`).fill(renamed);
  await row.getByRole("button", { name: "Save", exact: true }).click();

  /* Same row, same id, same quote count: the name is what changed. */
  await expect(row).toContainText(renamed);
  await expect(row).not.toContainText(buyer);
  await expect(row.getByRole("button", { name: `Show quotes for ${renamed}` })).toBeVisible();
  await expect(row).toHaveAttribute("data-customer-id", customerId);
  await expect(row.locator("td").nth(1)).toHaveText("1");

  /* The quote left open in the editor follows its customer, and so does the
     record the server holds — read there, not from the screen that just typed it. */
  await openQuotation(page);
  await expect(page.locator("[data-customer-picked]")).toContainText(renamed);
  await expect(page.locator("[data-customer-picked]")).toHaveAttribute("data-customer-picked", customerId);
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        const stored = (state?.quotes || []).find((q) => q.id === quoteId) || {};
        return `${stored.customerId || ""}|${stored.buyer || ""}`;
      },
      { timeout: 20_000 },
    )
    .toBe(`${customerId}|${renamed}`);

  /* Reload: the directory and the quote both have to come back wearing it. */
  await reloadShop(page);
  await openQuotation(page);
  await page.evaluate((id) => window.KM.quotation.open(id), quoteId);
  await expect(page.locator("[data-customer-picked]")).toContainText(renamed);
  await openCustomers(page);
  await expect(panel(page).locator(`tr[data-customer="${customerId}"]`)).toContainText(renamed);
});

test("a pick loads the customer's number, address and handles", async ({ page }) => {
  await openQuotation(page);
  const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
  test.skip(!hasProducts, "the copy has no products to quote");

  const stamp = Date.now();
  const buyer = `E2e Loaded ${stamp}`;
  const contact = "0917 555 0123";
  const address = "12 Picker Street";
  const handle = `e2e.loaded.${stamp}`;

  /* The details live on the customer's newest quote: the form fills the number
     and address, the handle is typed on the card the way a person types it. */
  const customerId = await addCustomerQuote(page, { buyer, contact, address });
  await addLineAndColor(page);
  await page.evaluate((value) => {
    const shop = window.__kmlabsShop.quotation;
    if (!(window.KM.quotation.current().socials || []).length) shop.addSocial();
    shop.setSocial(0, "handle", value);
    shop.setSocial(0, "platform", "Facebook");
  }, handle);
  await expect
    .poll(() => page.evaluate(() => ((window.KM.quotation.current().socials || [])[0] || {}).handle || ""))
    .toBe(handle);
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        const stored = (state?.quotes || []).find((q) => q.customerId === customerId);
        if (!stored) return "";
        return `${stored.contact || ""}|${((stored.socials || [])[0] || {}).handle || ""}`;
      },
      { timeout: 20_000 },
    )
    .toBe(`${contact}|${handle}`);

  /* A blank draft, so what the card ends up holding can only have come from the
     pick: nothing was typed into it. */
  await page.evaluate(() => window.KM.quotation.newQuote());
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().lines.length))
    .toBe(0);
  await expect(card(page).locator("#qContactReact")).toHaveValue("");
  await pickCustomerRow(page, customerId);

  /* Open the Client information fold, then read the three fields the pick filled. */
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("client", true));
  await expect(card(page).locator("#qContactReact")).toHaveValue(contact);
  await expect(card(page).getByPlaceholder("Address")).toHaveValue(address);
  await expect(card(page).getByLabel("Social handle").first()).toHaveValue(handle);
});

test("the card offers the customer's newer number and address without writing them", async ({ page }) => {
  await openQuotation(page);
  const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
  test.skip(!hasProducts, "the copy has no products to quote");

  const stamp = Date.now();
  const buyer = `E2e Hint ${stamp}`;
  const oldContact = "0917 400 0001";
  const oldAddress = "1 Earlier Street";
  const newContact = "0917 400 0002";
  const newAddress = "2 Later Street";

  /* One customer, two quotes. The second carries the newer number and address,
     which is what the directory shows and what a fresh pick would load; the
     first keeps the paper it was saved with. */
  const customerId = await addCustomerQuote(page, { buyer, contact: oldContact, address: oldAddress });
  await addLineAndColor(page);
  const firstId = await page.evaluate(async () => {
    await window.KM.quotation.save();
    return window.KM.quotation.current().id || "";
  });
  expect(firstId, "the first quote was saved").toBeTruthy();
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        return (state?.quotes || []).filter((q) => q.customerId === customerId).length;
      },
      { timeout: 20_000 },
    )
    .toBe(1);

  await page.evaluate(() => window.KM.quotation.newQuote());
  await addLineAndColor(page);
  await pickCustomerRow(page, customerId);
  await page.evaluate(
    (values) => {
      const shop = window.__kmlabsShop.quotation;
      shop.setField("contact", values.contact);
      shop.setField("address", values.address);
    },
    { contact: newContact, address: newAddress },
  );
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        const forCustomer = (state?.quotes || []).filter((q) => q.customerId === customerId);
        return `${forCustomer.length}|${forCustomer.some((q) => q.contact === newContact)}`;
      },
      { timeout: 20_000 },
    )
    .toBe("2|true");

  /* Back on the first quote: the card holds what it was saved with, and the
     customer now has something else. */
  await page.evaluate((id) => window.KM.quotation.open(id), firstId);
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("client", true));
  await expect(card(page).locator("#qContactReact")).toHaveValue(oldContact);
  await expect(card(page).getByPlaceholder("Address")).toHaveValue(oldAddress);
  const contactHint = card(page).locator('[data-customer-hint="contact"]');
  const addressHint = card(page).locator('[data-customer-hint="address"]');
  await expect(contactHint).toContainText("Using an old contact number");
  await expect(addressHint).toContainText("Using an old address");
  /* The value being offered rides the button's tooltip, so the line stays one
     short sentence. */
  await expect(contactHint).toHaveAttribute("title", new RegExp(newContact));
  await expect(addressHint).toHaveAttribute("title", new RegExp(newAddress));

  /* Offering is not writing: the stored record is still the old value. */
  const { state: stored } = await (await page.request.get("/api/state")).json();
  expect((stored?.quotes || []).find((q) => q.id === firstId)?.contact).toBe(oldContact);

  /* Pressing the line is the way to take it, one field at a time. Both buttons
     read "Update to latest", so the hint they sit in picks the one. */
  await expect(contactHint).toContainText("Update to latest");
  await contactHint.getByRole("button").click();
  await expect(card(page).locator("#qContactReact")).toHaveValue(newContact);
  await expect(card(page).locator('[data-customer-hint="contact"]')).toHaveCount(0);
  await addressHint.getByRole("button").click();
  await expect(card(page).getByPlaceholder("Address")).toHaveValue(newAddress);
  await expect(card(page).locator('[data-customer-hint="address"]')).toHaveCount(0);
});

test("a second Add Customer with a known number warns instead of minting", async ({ page }) => {
  await openQuotation(page);
  const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
  test.skip(!hasProducts, "the copy has no products to quote");

  const stamp = Date.now();
  const buyer = `E2e Duplicate ${stamp}`;
  const contact = "0917 555 0300";

  /* One customer that exists for real: a saved quote, so the book answers to
     that number. */
  const customerId = await addCustomerQuote(page, { buyer, contact });
  await addLineAndColor(page);
  const quoteId = await page.evaluate(async () => {
    await window.KM.quotation.save();
    return window.KM.quotation.current().id || "";
  });
  expect(quoteId, "the first quote was saved").toBeTruthy();
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        return (state?.quotes || []).some((q) => q.id === quoteId);
      },
      { timeout: 20_000 },
    )
    .toBe(true);

  /* The same person typed into the form again, number and all. */
  await openCustomers(page);
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "Add Customer", exact: true })
    .click();
  const form = page.locator("[data-add-customer-panel]");
  await expect(form).toBeVisible();
  await form.locator("#addCustomerBuyer").fill(buyer);
  await form.locator("#addCustomerContact").fill(contact);
  await form.getByRole("button", { name: "Add customer and start a quote" }).click();

  /* Warned, not minted: the form keeps its place and names what it found. */
  await expect(form).toBeVisible();
  await expect(form.getByRole("status")).toContainText(buyer);
  await expect(form.getByRole("status")).toContainText("That number already belongs to");
  expect(new URL(page.url()).pathname, "no quote was started").toBe("/customers/new");

  /* The way out keeps one customer: the quote they already have. */
  await form.getByRole("button", { name: `Open ${buyer}'s newest quote` }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "quotation");
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().id)).toBe(quoteId);
  await expect(page.locator("[data-customer-picked]")).toHaveAttribute(
    "data-customer-picked",
    customerId,
  );
});
