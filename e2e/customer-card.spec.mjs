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
  openOrders,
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

  /* Rename lives under the row kebab; Save closes the inline editor. */
  await row.locator(`[data-customer-menu="${customerId}"]`).click();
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
  /* The card stores digits only (`contactDigits`), so this is what is compared. */
  const contact = "09175550123";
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
     pick: nothing was typed into it. Contact/address/handles only mount inside
     the Client information fold. */
  await page.evaluate(() => window.KM.quotation.newQuote());
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().lines.length))
    .toBe(0);
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("client", true));
  await expect(card(page).locator("#qContactReact")).toHaveValue("");
  await pickCustomerRow(page, customerId);

  await expect(card(page).locator("#qContactReact")).toHaveValue(contact);
  await expect(card(page).locator("#qAddressReact")).toHaveValue(address);
  await expect(card(page).getByLabel("Social handle").first()).toHaveValue(handle);
});

test("the card offers the customer's newer number and address without writing them", async ({ page }) => {
  await openQuotation(page);
  const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
  test.skip(!hasProducts, "the copy has no products to quote");

  const stamp = Date.now();
  const buyer = `E2e Hint ${stamp}`;
  const oldContact = "09174000001";
  const oldAddress = "1 Earlier Street";
  const newContact = "09174000002";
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
  await expect(card(page).locator("#qAddressReact")).toHaveValue(oldAddress);
  const contactHint = card(page).locator('[data-customer-hint="contact"]');
  const addressHint = card(page).locator('[data-customer-hint="address"]');
  await expect(contactHint).toContainText("Using an old contact number");
  await expect(addressHint).toContainText("Using an old address");
  /* The value being offered rides the button's tooltip, so the line stays one
     short sentence. */
  await expect(contactHint.getByRole("button")).toHaveAttribute("title", new RegExp(newContact));
  await expect(addressHint.getByRole("button")).toHaveAttribute("title", new RegExp(newAddress));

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
  await expect(card(page).locator("#qAddressReact")).toHaveValue(newAddress);
  await expect(card(page).locator('[data-customer-hint="address"]')).toHaveCount(0);
});

/* The directory's own grouping, asked of the model the page is already running
   rather than copied here: the file the blob imports is the one this spec reads,
   so two spellings it folds into one customer, an alias that joins a name row to
   a filed customer, and a test quote it leaves out all resolve the way All
   Customers resolves them. A hand-rolled key could put an open quote in a row
   this spec believes is closed, and then fail for a reason the feature is not
   about. */
async function directoryGroups(page) {
  await openOrders(page);
  await expect
    .poll(() => page.evaluate(() => window.KM.orders.records().length), { timeout: 30_000 })
    .toBeGreaterThan(0);
  return page.evaluate(async () => {
    /* The specifier the page itself loaded, never a guessed path: prebuild owns
       both the location and the `?v=` hash, so a module that moves must reach
       this spec as the URL the blob asked for. Resource timing already names
       every module the page fetched; the blob's own import block is the
       fallback for a page whose entries were cleared. Either miss throws here,
       naming what it looked for, instead of arriving as a module-not-found
       inside an assertion about customers. */
    const loaded = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((name) => /\/shop-model\.mjs(\?|$)/.test(name));
    let specifier = loaded[0] || "";
    if (!specifier) {
      const script = [...document.scripts].find((el) => el.src && /kmlabs\.js/.test(el.src));
      const source = script ? await (await fetch(script.src)).text() : "";
      const block = /from\s+["']([^"']*shop-model\.mjs[^"']*)["']/.exec(source);
      if (!block) {
        throw new Error(
          "the page names no shop-model.mjs (checked resource timing and the client's import block)",
        );
      }
      specifier = new URL(block[1], location.href).href;
    }
    const model = await import(specifier);
    const state = window.KM.state();
    const book = window.KM.orders.records();
    const names = state.customerNames;
    const aliases = state.customerAliases;
    const groups = model.customerGroups(book, names, aliases);
    return groups.map((group) => {
      const quotes = (group.quotes || []).filter((q) => q && q.id && q.isTest !== true);
      const closed = quotes.filter((q) => model.quoteIsCompleted(q));
      /* The guard itself, asked the way the browser asks it — the name typed
         into Add Customer. Its answer is the quote that press will open, so the
         id this spec asserts is the guard's own pick: no second newest-rule and
         no namesake guess that could hand back a different quote. */
      const offered = model.findCustomerMatch(
        book,
        names,
        { buyer: String(group.displayName || "") },
        aliases,
      );
      return {
        key: group.key,
        customerId: String(group.customerId || ""),
        name: String(group.displayName || ""),
        quoteCount: quotes.length,
        closedCount: closed.length,
        offeredKey: offered ? String(offered.key || "") : "",
        offeredId: offered ? String(offered.quoteId || "") : "",
      };
    });
  });
}

/* One group with nothing left open, and the guard's own answer for its name
   landing on that very group — so the only way out of the guard is the locked
   order this spec then asserts. `offeredKey === group.key` is also what settles
   a namesake: two groups can carry one spelling, and the guard answers the first
   in the directory's order, so a group whose own name resolves somewhere else
   is one this spec cannot be sure of and skips. `unfiled` keeps the File spec to
   a name row the directory still shows. */
function closedGroup(groups, options) {
  const unfiled = !!(options && options.unfiled);
  const filed = !!(options && options.filed);
  return groups.find(
    (group) =>
      group.name &&
      group.quoteCount > 0 &&
      group.closedCount === group.quoteCount &&
      group.offeredId &&
      group.offeredKey === group.key &&
      (!unfiled || !group.customerId) &&
      (!filed || !!group.customerId),
  ) || null;
}

test("a closed name-only buyer is filed under a customer, and the join can be undone", async ({ page }) => {
  await openQuotation(page);
  const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
  test.skip(!hasProducts, "the copy has no products to quote");

  /* A customer that exists for real, to file the name row under. */
  const stamp = Date.now();
  const target = `E2e File Target ${stamp}`;
  const targetId = await addCustomerQuote(page, { buyer: target });
  await addLineAndColor(page);
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });

  const group = closedGroup(await directoryGroups(page), { unfiled: true });
  test.skip(!group, "this record has no unfiled buyer whose every quote is closed");
  const found = { buyer: group.name, quoteId: group.offeredId };

  /* The directory shows that buyer as its own "by name" row. */
  await openCustomers(page);
  const panel = page.locator("[data-customers-panel]");
  const nameRow = panel.locator('tr[data-customer-id=""]').filter({ hasText: found.buyer });
  await expect(nameRow).toHaveCount(1);
  await expect(nameRow).toContainText("by name");

  /* File it under the customer: the editor opens on no choice at all, and its
     line names the join before the button will make it. */
  await nameRow.locator("[data-customer-file]").click();
  await expect(nameRow.getByLabel(`File ${found.buyer} under`)).toHaveValue("");
  await expect(nameRow.getByRole("button", { name: "File", exact: true })).toBeDisabled();
  await nameRow.getByLabel(`File ${found.buyer} under`).selectOption({ label: target });
  const fileNote = nameRow.locator("[data-customer-file-note]");
  await expect(fileNote).toContainText(found.buyer);
  await expect(fileNote).toContainText(`join ${target}`);
  await expect(fileNote).toContainText("Unfile");
  await nameRow.getByRole("button", { name: "File", exact: true }).click();

  const filedRow = panel.locator(`tr[data-customer-id="${targetId}"]`);
  await expect(filedRow).toHaveCount(1);
  await expect(filedRow).toHaveAttribute("data-customer-id", targetId);
  await expect(filedRow.locator("td").nth(1), "both quotes count as one customer").toHaveText("2");
  await expect(panel.locator("tr").filter({ hasText: found.buyer }), "the name row is gone").toHaveCount(0);

  /* The join is stored, not painted from this tab's memory. */
  await reloadShop(page);
  await openCustomers(page);
  const afterReload = page
    .locator("[data-customers-panel]")
    .locator(`tr[data-customer-id="${targetId}"]`);
  await expect(afterReload).toHaveCount(1);
  await expect(afterReload.locator("td").nth(1)).toHaveText("2");

  /* And the closed quote itself still carries no id: the map is the join. */
  const stored = await page.evaluate(async (id) => {
    const reply = await fetch("/api/state");
    const { state } = await reply.json();
    const quote = (state?.quotes || []).find((q) => q.id === id) || {};
    return { customerId: String(quote.customerId || ""), aliases: state?.customerAliases || {} };
  }, found.quoteId);
  expect(stored.customerId, "no stored quote was rewritten").toBe("");
  expect(Object.values(stored.aliases), "the map holds the join").toContain(targetId);

  /* The join is reversible, and the undo is stored too: the buyer's own row comes
     back and the customer counts one quote again. */
  await afterReload.locator(`[data-customer-unfile="${targetId}"]`).click();
  const undoSelect = afterReload.getByLabel(`Undo a join on ${target}`);
  await expect(undoSelect).toHaveValue("");
  await undoSelect.selectOption({ label: `${found.buyer} (by name)` });
  const undoNote = afterReload.locator("[data-customer-unfile-note]");
  await expect(undoNote).toContainText(found.buyer);
  await expect(undoNote).toContainText("by-name row");
  await afterReload.getByRole("button", { name: "Unfile", exact: true }).click();

  const directory = page.locator("[data-customers-panel]");
  await expect(
    directory.locator('tr[data-customer-id=""]').filter({ hasText: found.buyer }),
  ).toHaveCount(1);
  const targetRow = directory.locator(`tr[data-customer-id="${targetId}"]`);
  await expect(targetRow.locator("td").nth(1)).toHaveText("1");

  /* A reload reads the undo from the record, not from this tab's memory. */
  await reloadShop(page);
  await openCustomers(page);
  await expect(
    page
      .locator("[data-customers-panel]")
      .locator(`tr[data-customer-id="${targetId}"]`)
      .locator("td")
      .nth(1),
  ).toHaveText("1", { timeout: 20_000 });
});

test("two filed customers merge into one, and the target keeps its name", async ({ page }) => {
  await openQuotation(page);
  const hasProducts = await page.evaluate(() => window.KM.state().products.length > 0);
  test.skip(!hasProducts, "the copy has no products to quote");

  const stamp = Date.now();
  const first = `E2e Merge A ${stamp}`;
  const second = `E2e Merge B ${stamp}`;
  const savedOne = async (customerId) => {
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
  };

  const firstId = await addCustomerQuote(page, { buyer: first });
  await addLineAndColor(page);
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  await savedOne(firstId);

  const secondId = await addCustomerQuote(page, { buyer: second });
  await addLineAndColor(page);
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  await savedOne(secondId);

  await openCustomers(page);
  const panel = page.locator("[data-customers-panel]");
  const firstRow = panel.locator(`tr[data-customer-id="${firstId}"]`);
  await expect(firstRow).toContainText(first);

  /* Merge waits for a target, and its line names both sides before anything is
     written. It starts from the row kebab. */
  await firstRow.locator(`[data-customer-menu="${firstId}"]`).click();
  await firstRow.locator(`[data-customer-merge="${firstId}"]`).click();
  const select = firstRow.getByLabel(`Merge ${first} into`);
  await expect(select).toHaveValue("");
  await expect(firstRow.getByRole("button", { name: "Merge", exact: true })).toBeDisabled();
  await select.selectOption({ label: second });
  const note = firstRow.locator(`[data-customer-merge-note="${firstId}"]`);
  await expect(note).toContainText(first);
  await expect(note).toContainText(second);
  await expect(note).toContainText("keeps its name");
  await firstRow.getByRole("button", { name: "Merge", exact: true }).click();

  /* One row: the one merged into, wearing its own name, holding both quotes. */
  await expect(panel.locator(`tr[data-customer-id="${firstId}"]`)).toHaveCount(0);
  const merged = panel.locator(`tr[data-customer-id="${secondId}"]`);
  await expect(merged).toHaveCount(1);
  await expect(merged).toContainText(second);
  await expect(merged.locator("td").nth(1)).toHaveText("2");

  /* The map is the join: the source's quote still carries its own id. Merge
     commits through syncPush without awaiting, so wait for the server. */
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        return (state?.customerAliases || {})[firstId] || "";
      },
      { timeout: 20_000 },
    )
    .toBe(secondId);
  const stored = await page.evaluate(async (id) => {
    const reply = await fetch("/api/state");
    const { state } = await reply.json();
    const quote = (state?.quotes || []).find((q) => q.customerId === id) || {};
    return { aliases: state?.customerAliases || {}, customerId: String(quote.customerId || "") };
  }, firstId);
  expect(stored.customerId, "no stored quote was rewritten").toBe(firstId);
  expect(stored.aliases[firstId], "the map joins the two ids").toBe(secondId);

  await reloadShop(page);
  await openCustomers(page);
  await expect(
    page
      .locator("[data-customers-panel]")
      .locator(`tr[data-customer-id="${secondId}"]`)
      .locator("td")
      .nth(1),
  ).toHaveText("2", { timeout: 20_000 });
});

/* The one way out the duplicate guard can find is a quote that is already closed:
   a buyer whose every quote is delivered has nothing open to land on, so the
   fallback hands over that quote, which opens as an ordinary record.

   The customer is built here rather than found in the served book. The old
   version searched the seed for a filed buyer whose every quote was closed, and
   the committed catalogue holds none — it has one delivered quote and it is
   unfiled — so this test skipped in every CI run, and the line the
   editable-everything change rewrote (a closed record opening on Update quote,
   with its contact box live) was never checked. `addCustomerQuote` mints a real
   customer, which is the filed row the guard answers with. */
test("a customer whose orders are all closed opens that quote", async ({ page }) => {
  await openQuotation(page);
  const stamp = Date.now();
  const buyer = `E2e Closed Only ${stamp}`;
  const customerId = await addCustomerQuote(page, { buyer });
  test.skip(!(await addLineAndColor(page)), "the copy has no colour to pick");

  /* Save it, then close it the way a person does. The order is the one
     `closed-order-admin` proves: payment, then delivery, then the send. The
     sequence is not a workaround — nothing is frozen since 2026-12-13 — but the
     send issues the bill, and the bill freezes the money the quote holds at that
     moment, so paying first means the bill is issued already settled. The send
     files the record in the same press, so nothing here needs a second Save. */
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  const quoteId = await page.evaluate(() => window.KM.quotation.current().id || "");
  expect(quoteId, "the quote was saved").toBeTruthy();
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("fulfillment", true));
  await page.locator("#qPayStatusReact").selectOption("Fully Paid");
  await page.locator("#qDeliveryStatusReact").selectOption("Delivered");
  /* Delivered asks while production is still open; the press is what matters. */
  if (await page.locator("#confirmOverlay").isVisible().catch(() => false)) {
    await page.locator("#confirmOk").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
  }
  await page.locator("#qOrderStatusReact").selectOption("Quote Sent");
  /* Closed means all three, and the server holds it: `quoteIsCompleted` reads the
     stored record, so a screen that only looked closed is not this case. */
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        const record = (state?.quotes || []).find((q) => q.id === quoteId);
        if (!record) return "";
        return [record.orderStatus, record.payStatus, record.deliveryStatus].join("|");
      },
      { timeout: 20_000 },
    )
    .toBe("Quote Sent|Fully Paid|Delivered");

  const found = { buyer, quoteId };
  expect(customerId, "the buyer is a filed customer").toMatch(/^c-[0-9a-f]{8}$/);

  await openCustomers(page);
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "Add Customer", exact: true })
    .click();
  const form = page.locator("[data-add-customer-panel]");
  await expect(form).toBeVisible();
  await form.locator("#addCustomerBuyer").fill(found.buyer);
  await form.getByRole("button", { name: "Add customer and start a quote" }).click();

  /* Warned, not minted. The warning is read by its own words, not by the name
     typed into the box: a renamed customer's newest quote can still carry the old
     spelling, and that is not a failure of the guard or of this fallback. */
  await expect(form).toBeVisible();
  const warning = form.getByRole("status");
  await expect(warning).toContainText("already belongs to");
  await expect(warning).toContainText("split their history in two");
  expect(new URL(page.url()).pathname, "no quote was started").toBe("/customers/new");

  /* The fallback: the only quote this customer has is closed, so the button opens
     it anyway. Every quote is editable now, whatever its status, so the record
     opens as an ordinary one. The button is enabled, which is what says a quote
     was found at all. */
  const openNewest = form.getByRole("button", { name: /newest quote/ });
  await expect(openNewest).toBeEnabled();
  await openNewest.click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "quotation");
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().id)).toBe(found.quoteId);
  const card = page.locator("#quotationReactHost");
  await page.evaluate(() => window.__kmlabsShop.quotation.setFold("client", true));
  await expect(card.locator("#qContactReact")).toBeEnabled();
  /* The button the shop sees. The React toolbar renders into
     `#quotationToolbarHost`, beside the hidden vanilla one that carries the same
     label as `#btnSaveQuote`; the marker is only on the React button. */
  await expect(page.locator("#quotationToolbarHost [data-quotation-save]")).toHaveText("Update quote");
});

/* A buyer whose quotes were never filed is a by-name row, not a customer. The
   guard used to answer as if it were one: "that name already belongs to …" and
   an offer to open its newest quote — which, for the buyer this record has, is
   closed and locked. The right offer is the add the form was already making. */
test("a buyer with only unfiled quotes is added as a customer, not sent to a quote", async ({ page }) => {
  const group = closedGroup(await directoryGroups(page), { unfiled: true });
  test.skip(!group, "this record has no unfiled buyer whose every quote is closed");
  const buyer = group.name;

  await openCustomers(page);
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "Add Customer", exact: true })
    .click();
  const form = page.locator("[data-add-customer-panel]");
  await expect(form).toBeVisible();
  await form.locator("#addCustomerBuyer").fill(buyer);
  await form.getByRole("button", { name: "Add customer and start a quote" }).click();

  /* Named for what the row is, with no duplicate language and no quote offered. */
  const notice = form.locator("[data-add-customer-unfiled]");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("but no customer");
  await expect(notice).toContainText("by-name row");
  await expect(form).not.toContainText("already belongs to");
  await expect(form.getByRole("button", { name: /newest quote/ })).toHaveCount(0);
  expect(new URL(page.url()).pathname, "nothing was started yet").toBe("/customers/new");

  /* The offer adds the buyer: a minted id and an open quote, the only order a
     shop can write against a buyer who is not a customer yet. */
  await notice.getByRole("button", { name: `Add ${buyer} as a customer` }).click();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "quotation");
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().customerId))
    .toMatch(/^c-[0-9a-f]{8}$/);
  await expect(page.locator("[data-customer-picked]")).toContainText(buyer);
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
