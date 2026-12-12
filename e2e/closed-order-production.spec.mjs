/* A closed order's Production board is dead, for every control on it.

   Sent, paid and delivered close an order, and its schedule is part of the record.
   The view shuts the status select, the print boxes and each colour set's date
   (`quoteIsCompleted` in `lib/view-production.mjs`), and the four schedule writers
   refuse the write as well (`refuseClosedOrderWrite` in `webapp/index.html`), so a
   disabled control is not the only wall: a forced change is refused too.

   The legacy date row is shut as well: its day, its minutes and its remove button.
   A disabled control is not the rule, so this spec also presses the writers behind
   that row, with the seeded row's own id: a day, a figure and a remove, each of
   which must be refused. The React board paints no Add date at all (the vanilla
   `[data-prod-add]` row is the peeled surface), so Add is pressed through the
   action that row called, `production.addLegacyDate`.

   The record is read after each press, so a screen that only snaps back while the
   model took the change cannot pass.

   Each stage is its own `test.step`, so a timeout in the report names the stage
   that never finished. Run it on a throwaway copy, never on :3999 or the live shop
   (`npm run migrate` is not involved):
     npm run e2e -- 4010 closed-order-production
   Red looks like: an enabled status select, print box or colour-set date on a
   closed order; a colour-set box that says "Set a delivery date first" instead of
   why it is shut; a legacy row that is still live, or keeps a pressed day or
   minutes; a Remove that drops the row; an Add that appends one; or a stored record
   that changed while the screen looked shut. */

import {
  test,
  expect,
  addCustomerQuote,
  colorTheLine,
  ensureTwoPartProduct,
  expectProductionSection,
  openOrders,
  storedQuoteByBuyer,
} from "./fixtures.mjs";

const HOST = "#quotationReactHost";

const card = (page, id) => page.locator(`[data-prod-row="${id}"]`);
const toast = (page) => page.locator("#toast");

/* The stored record, read raw from the server: a refusal that reached `commit()`
   would show here. */
async function storedById(page, id) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.id === id) || null;
}

const scheduleShape = (list) =>
  (list || []).map((entry) => [entry.id, entry.date, Number(entry.minutes)]);

const dayFromToday = (days) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/* The schedule the closed order already holds: one old order-level day, the row
   the board paints enabled. It is written through the state API because a closed
   record re-imposes its own copy, so the row must exist before the order closes,
   and because the day is then the record's own fact rather than a writer's. */
async function seedSchedule(page, buyer) {
  const day = dayFromToday(3);
  const deliveryDate = dayFromToday(30);
  const production = [{ id: "e2e-legacy-row", date: day, minutes: 60 }];
  for (let attempt = 0; attempt < 6; attempt++) {
    const reply = await page.request.get("/api/state");
    const { state, revision } = await reply.json();
    const stored = (state.quotes || []).find((q) => q.buyer === buyer);
    expect(stored, "the saved quote should be on the server").toBeTruthy();
    const write = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: {
        ...state,
        quotes: (state.quotes || []).map((q) =>
          q.id === stored.id ? { ...q, deliveryDate, production } : q,
        ),
        baseRevision: revision,
      },
    });
    if (write.status() === 409) continue;
    expect(write.ok(), "writing the schedule failed: " + write.status()).toBe(true);
    return { id: stored.id, day, deliveryDate, production, minutes: 60 };
  }
  throw new Error("could not seed the schedule: the revision kept moving");
}

/* Show every order, grouped one card per customer, narrowed to the seeded buyer:
   the closed order sits in the Completed section, so "Show completed" is pressed
   by name. Both presses are idempotent (they set true). */
async function openBoard(page, buyer) {
  await page.evaluate(() => window.KM.setTab("production"));
  await expectProductionSection(page);
  const panel = page.locator("[data-production-panel]");
  await panel.getByRole("button", { name: "By Customer", exact: true }).click();
  await panel.getByRole("button", { name: "Show completed", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search production orders" }).fill(buyer);
  await expect(panel).toContainText(buyer, { ignoreCase: true });
}

/* The print box's own write, taken from the snapshot the box was painted from, so
   the spec presses exactly the keys that box would set. */
async function printKeysOfCard(page, quoteId) {
  return page.evaluate((id) => {
    const snap = window.__kmlabsShop.getView("production");
    const all = [...(snap?.board?.open || []), ...(snap?.board?.done || [])];
    const cardNode = all.find((node) => node.quoteId === id);
    const find = (nodes) => {
      for (const node of nodes || []) {
        if (node.kind === "check" && (node.printKeys || []).length) return node;
        const hit = find(node.children);
        if (hit) return hit;
      }
      return null;
    };
    const check = cardNode ? find(cardNode.children) : null;
    return check ? { printKeys: check.printKeys, ownerIds: check.ownerIds } : null;
  }, quoteId);
}

test("a closed order's production board takes no write from any control", async ({ page }) => {
  const stamp = Date.now();
  const buyer = `E2e Board Closed ${stamp}`;

  /* A colour set needs two parts on the line; the closed board paints one box and
     one date per set, and a one-part line would have neither. */
  const productId = await ensureTwoPartProduct(page);

  let seeded = null;

  await test.step("a saved quote with a colour set and an old schedule day", async () => {
    await addCustomerQuote(page, { buyer });
    const added = await page.evaluate((pid) => {
      window.KM.quotation.addLine(pid, 2);
      return (window.KM.quotation.current().lines || []).length > 0;
    }, productId);
    expect(added, "the two-part product should give the draft a line").toBe(true);
    await colorTheLine(page);
    /* The colour pick writes on its own; a save that catches it would read the
       pick, not the quote. */
    await expect
      .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
      .toBe(false);

    await page.locator("#quotationToolbarHost [data-quotation-save]").click();
    await expect
      .poll(async () => (await storedQuoteByBuyer(page, buyer))?.id || "", { timeout: 20_000 })
      .not.toBe("");

    seeded = await seedSchedule(page, buyer);
    /* The write went behind the page's back, so a reload is the pull that shows it. */
    await page.reload();
    await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
      timeout: 30_000,
    });
  });

  await test.step("close it: paid, delivered, sent", async () => {
    await openOrders(page);
    await page.evaluate((id) => window.KM.orders.load(id), seeded.id);
    await expect(page.locator(HOST)).toBeVisible({ timeout: 10_000 });

    /* Payment first, then delivery, then the send: a sent paper's money is frozen,
       so a Fully Paid pick after it would ask to reopen instead. */
    await page.selectOption("#qPayStatusReact", "Fully Paid");
    await page.selectOption("#qDeliveryStatusReact", "Delivered");
    /* Delivered asks before it leaves work open, and this order's schedule is
       still open. The words can follow the dialog's own rule; the press is what
       this spec needs. */
    if (await page.locator("#confirmOverlay").isVisible().catch(() => false)) {
      await page.locator("#confirmOk").click();
      await expect(page.locator("#confirmOverlay")).toBeHidden();
    }
    await page.selectOption("#qOrderStatusReact", "Quote Sent");

    await expect
      .poll(
        async () => {
          const stored = await storedById(page, seeded.id);
          if (!stored) return "";
          return [stored.orderStatus, stored.payStatus, stored.deliveryStatus].join("|");
        },
        { timeout: 20_000 },
      )
      .toBe("Quote Sent|Fully Paid|Delivered");
  });

  await test.step("the board paints the order with every control shut", async () => {
    await openBoard(page, buyer);
    const row = card(page, seeded.id);
    await expect(row, "the closed order's card is on the board").toBeVisible();
    /* A card remembers its fold; open it rather than read a hidden control. */
    if (!(await row.evaluate((el) => el.open !== false))) {
      await row.locator("summary").first().click();
    }

    const status = row.getByLabel("Production status");
    await expect(status, "the status select is shut").toBeDisabled();
    await expect(status).toHaveAttribute("title", "Completed orders cannot be changed");

    const checks = row.getByRole("checkbox", { name: "Mark color set complete" });
    expect(await checks.count(), "the colour set has a print box").toBeGreaterThan(0);
    await expect(checks.first(), "the print box is shut").toBeDisabled();
    await expect(checks.first()).toHaveAttribute("title", "Completed orders cannot be changed");

    const setDate = row.getByLabel("Production date for this colour set");
    await expect(setDate, "the colour-set date is shut").toBeDisabled();
    /* Why it is shut is the closed order, not a missing delivery date: the wrong
       words send the owner to a box that would not help. */
    expect(await setDate.getAttribute("title")).toBe(
      "Completed order \u2014 the schedule stays as issued",
    );

    /* The old order-level row is the last control on the card, and it is painted
       shut the same way: the day, the minutes and the remove button. */
    for (const [label, control] of [
      ["the old row's day", row.getByLabel("Legacy production date")],
      ["the old row's minutes", row.getByLabel("Legacy production minutes")],
      ["the old row's remove button", row.getByRole("button", { name: "Remove legacy production date" })],
    ]) {
      await expect(control, `${label} is shut`).toBeDisabled();
      await expect(control).toHaveAttribute(
        "title",
        "Completed order \u2014 the schedule stays as issued",
      );
    }
    await expect(row.getByLabel("Legacy production date"), "and still shows the stored day")
      .toHaveValue(seeded.day);
    await expect(row.getByLabel("Legacy production minutes"), "and the stored minutes")
      .toHaveValue(String(seeded.minutes));
  });

  await test.step("the status select takes no change, even forced", async () => {
    const row = card(page, seeded.id);
    const before = (await storedById(page, seeded.id)).productionStatus;
    await row.getByLabel("Production status").evaluate((el) => {
      el.value = el.value === "Done" ? "Pending" : "Done";
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(page.locator("#toast")).toContainText("cannot be changed");
    await expect(row.getByLabel("Production status")).toHaveValue(before);
    expect((await storedById(page, seeded.id)).productionStatus).toBe(before);
  });

  await test.step("the print box writes nothing", async () => {
    const row = card(page, seeded.id);
    const keys = await printKeysOfCard(page, seeded.id);
    expect(keys, "the painted print box should carry the keys it would tick").toBeTruthy();
    const before = (await storedById(page, seeded.id)).completedPrints || [];

    await page.evaluate(
      ({ printKeys, ownerIds }) =>
        window.__kmlabsShop.production.setPrints(printKeys, ownerIds, true),
      keys,
    );
    await expect(page.locator("#toast")).toContainText("cannot be changed");
    expect((await storedById(page, seeded.id)).completedPrints || []).toEqual(before);
    await expect(row.getByRole("checkbox", { name: "Mark color set complete" }).first())
      .not.toBeChecked();
  });

  await test.step("the legacy day writer refuses", async () => {
    const row = card(page, seeded.id);
    const date = row.getByLabel("Legacy production date");
    /* The box is disabled, so a click cannot reach the writer. The writer the box
       calls is pressed with the seeded row's own id instead: a guard that slipped
       is caught, and the paint is not what is being trusted. */
    await page.evaluate(
      ({ quoteId, entryId }) =>
        window.__kmlabsShop.production.setEntryDate(quoteId, entryId, "2099-01-02"),
      { quoteId: seeded.id, entryId: seeded.production[0].id },
    );
    await expect(page.locator("#toast")).toContainText("cannot be changed");
    await expect(date, "the day is still the stored one").toHaveValue(seeded.day);

    expect(scheduleShape((await storedById(page, seeded.id)).production)).toEqual(
      scheduleShape(seeded.production),
    );
  });

  await test.step("the legacy minutes writer refuses", async () => {
    const row = card(page, seeded.id);
    const minutes = row.getByLabel("Legacy production minutes");
    /* The writer the box calls, pressed directly, for the same reason as the day. */
    await page.evaluate(
      ({ quoteId, entryId }) =>
        window.__kmlabsShop.production.setMinutes(quoteId, entryId, 999),
      { quoteId: seeded.id, entryId: seeded.production[0].id },
    );
    await expect(page.locator("#toast")).toContainText("cannot be changed");
    await expect(minutes, "the figure is still the stored one").toHaveValue(
      String(seeded.minutes),
    );

    expect(scheduleShape((await storedById(page, seeded.id)).production)).toEqual(
      scheduleShape(seeded.production),
    );
  });

  await test.step("the remove writer leaves the row", async () => {
    const row = card(page, seeded.id);
    /* The button is disabled, so its writer is pressed directly. */
    await page.evaluate(
      ({ quoteId, entryId }) =>
        window.__kmlabsShop.production.removeLegacyDate(quoteId, entryId),
      { quoteId: seeded.id, entryId: seeded.production[0].id },
    );
    await expect(page.locator("#toast")).toContainText("cannot be changed");
    await expect(row.getByLabel("Legacy production date"), "the row is still there").toHaveCount(1);
    expect(scheduleShape((await storedById(page, seeded.id)).production)).toEqual(
      scheduleShape(seeded.production),
    );
  });

  await test.step("add writes no row", async () => {
    /* No Add date is painted on the React board; the action the vanilla row pressed
       is called here, so a writer that slipped its guard is still caught. */
    await page.evaluate((id) => window.__kmlabsShop.production.addLegacyDate(id), seeded.id);
    await expect(page.locator("#toast")).toContainText("cannot be changed");
    const after = await storedById(page, seeded.id);
    expect(scheduleShape(after.production), "no row was appended").toEqual(
      scheduleShape(seeded.production),
    );
  });

  await test.step("the server holds the order exactly as it was closed", async () => {
    const stored = await storedById(page, seeded.id);
    expect(stored, "the order is still on the server").toBeTruthy();
    expect([stored.orderStatus, stored.payStatus, stored.deliveryStatus].join("|")).toBe(
      "Quote Sent|Fully Paid|Delivered",
    );
    expect(scheduleShape(stored.production)).toEqual(scheduleShape(seeded.production));
    expect(stored.productionStatus).toBe("Pending");
    expect(stored.completedPrints || []).toEqual([]);
    expect(stored.deliveryDate).toBe(seeded.deliveryDate);
  });
});
