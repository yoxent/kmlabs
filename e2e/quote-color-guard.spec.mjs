/* A quote cannot be saved while a piece that can take a color has none.

   What the unit tests can see: `quoteColorGaps` names the right lines and parts
   (tests/shop-model.test.mjs). What they cannot see is the page doing something
   with it: the Save / Update / Duplicate button refusing, the offending line and
   its Colors panel opening, the panel naming what is still unpicked, and the
   server never receiving the quote. Those are this file's.

   Two rules it follows:

   1. It clicks the real button. `KM.quotation.save()` and `KM.orders.save()` call
      `saveQuote` directly and skip the guard on purpose (they are test hooks, not
      people), so using them to "save" here would prove nothing. The one place the
      hook is used is to build a finished order with a gap, which is what a quote
      saved before the guard looks like and cannot be made any other way.

   2. It asks the server, not the screen. A refused save that still wrote the
      record would show the same toast, so the stored list is read back.

   The setup shortcuts: a spool with no palette is given one through the Add color
   dialog (`ensurePalette`), and a copy with no two-part product is given one
   through the state API (`ensureTwoPartProduct`; the CI seed has a single one-part
   product). That is setup, not the thing under test.

   The copy is a real `app_state` and the other specs add quotes to it, so nothing
   here asserts a total: each test compares the stored count with itself.

   Each phase is its own `test.step`, so a 60 s timeout names the phase that used
   the time instead of reporting an empty step and losing the trace with it. */

import {
  test, expect, addCustomerQuote, openQuotation, ensurePalette, ensureTwoPartProduct, reloadShop,
} from "./fixtures.mjs";

const HOST = "#quotationReactHost";

/* Products whose parts can take a color, found from the copy rather than named,
   so the test follows the shop's own catalog. A part whose material has no palette
   cannot be picked, so it never counts. */
async function findProducts(page) {
  await ensurePalette(page);
  /* The page only learns of a write made beside it through its poll, and the poll
     skips the pull while the page holds unsaved work; late in a full run that kept
     the new product off the page for the whole wait. A reload reads it, the way the
     inventory spec reads the order it seeds. */
  if (await ensureTwoPartProduct(page)) {
    await reloadShop(page);
    await openQuotation(page);
  }
  const look = () => page.evaluate(() => {
    const s = window.KM.state();
    const withPalette = new Set(
      (s.inputs.filaments || []).filter((f) => (f.colors || []).length).map((f) => f.id),
    );
    const found = { one: null, two: null };
    for (const p of s.products || []) {
      const parts = (p.materialRequirements || []).filter((r) => withPalette.has(r.materialId));
      const labels = parts.map((r) => String(r.label || r.name || "").trim());
      if (parts.length === 1 && !found.one) found.one = { id: p.id, labels, materialId: parts[0].materialId };
      if (parts.length === 2 && !found.two) found.two = { id: p.id, labels };
    }
    return found;
  });
  /* The page starts on the app's built-in catalog and swaps in the shop's after
     the first fetch. The built-in products have no color palette, so reading too
     early reports "no product" for the wrong reason. Poll for what is needed
     instead of for an arrival signal. A copy that truly lacks one must fail, not
     skip: a skipped test reads as a pass, and this file exists to prove the
     refusal happens. */
  await expect
    .poll(async () => {
      const f = await look();
      return Boolean(f.one && f.two);
    }, {
      /* Fifteen, not thirty: the mounted page needs about 2.4 s, so this is six
         times the real cost. Thirty was half the test's whole budget, spent from
         the allowance before a single check ran. */
      timeout: 15_000,
      message: "the page never showed a one-part and a two-part product with a color palette "
        + "(the two-part one is added by ensureTwoPartProduct when the copy has none)",
    })
    .toBe(true);
  return look();
}

async function storedQuotes(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state?.quotes || [];
}

/* The toolbar is its own host beside the editor, so look in the whole panel. The
   hidden vanilla `#btnSaveQuote` has the same label but is not exposed, so the
   role query finds only the one a person can press. */
const saveButton = (page) =>
  page.locator("#panel-quotation").getByRole("button", { name: /^(Save|Update|Duplicate) quote$/ });

async function newDraft(page, productId, qty, buyer) {
  /* A quote belongs to a customer, and a customer is created only in Customers →
     Add Customer: the form opens the quote this helper then lines. */
  await addCustomerQuote(page, { buyer });
  await page.evaluate(
    ([id, n]) => {
      window.KM.quotation.addLine(id, n);
    },
    [productId, qty],
  );
  await expect
    .poll(() => page.evaluate(() => (window.KM.quotation.current().lines || []).length))
    .toBeGreaterThan(0);
}

/* Pick one color on the first part still empty, through the real picker. */
async function pickFirstEmpty(page) {
  await page.locator(`${HOST} .line-color-pick.is-empty`).first().click();
  await page.locator(".line-color-opt").first().click();
  const done = page.locator("#lineColorDone");
  if (await done.isVisible()) await done.click();
}

/* The refusal must not have written anything. The write is debounced, so wait the
   same beat the other specs do before reading the stored list back. */
async function expectNothingWritten(page, countBefore) {
  await page.waitForTimeout(1500);
  expect((await storedQuotes(page)).length, "a refused save wrote a quote").toBe(countBefore);
}

const nameList = (labels) =>
  new RegExp(labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(",\\s*"));

test("a one-part line with no color cannot be saved, and saves once colored", async ({ page }) => {
  const one = await test.step("find a one-part product with a palette", async () => {
    await openQuotation(page);
    return (await findProducts(page)).one;
  });

  const before = await test.step("build a draft with the product uncolored", async () => {
    await newDraft(page, one.id, 2, `E2e Guard ${Date.now()}`);
    return (await storedQuotes(page)).length;
  });

  await test.step("the Save button refuses and names the part", async () => {
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
    await expect(page.locator("#toast")).toContainText(one.labels[0]);
    /* The panel opens and names the part, which a blank one-part line did not do
       while it was being built. */
    await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(
      `Choose a color for ${one.labels[0]}`,
    );
    await expectNothingWritten(page, before);
  });

  await test.step("color the part and save", async () => {
    await pickFirstEmpty(page);
    await expect(page.locator(`${HOST} .colorway-warn`)).toHaveCount(0);

    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText(/^Saved as /);
    await expect.poll(async () => (await storedQuotes(page)).length).toBe(before + 1);
  });
});

test("an Update is refused for a gap on a saved quote, and the message narrows as parts are colored", async ({ page }) => {
  const { one, two } = await test.step("find a one-part and a two-part product", async () => {
    await openQuotation(page);
    return findProducts(page);
  });

  /* A saved, fully colored quote to update. */
  const saved = await test.step("save a fully colored quote", async () => {
    await newDraft(page, one.id, 1, `E2e Update ${Date.now()}`);
    /* No refusal has opened the Colors fold yet, so open it the way a person does. */
    await page.locator(`${HOST} .line-colors-toggle`).first().click();
    await pickFirstEmpty(page);
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText(/^Saved as /);
    await expect(saveButton(page)).toHaveText("Update quote");
    return (await storedQuotes(page)).length;
  });

  await test.step("a two-part gap is refused, and the message names both parts", async () => {
    /* Add a two-part line with nothing picked, then Update. */
    await page.evaluate((id) => window.KM.quotation.addLine(id, 3), two.id);
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
    await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(nameList(two.labels));
    await expectNothingWritten(page, saved);
  });

  await test.step("coloring one part narrows the message to the other", async () => {
    await pickFirstEmpty(page);
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText(two.labels[1]);
    await expect(page.locator("#toast")).not.toContainText(two.labels[0]);
    await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(two.labels[1]);
    await expectNothingWritten(page, saved);
  });

  await test.step("the last color lets the Update through", async () => {
    await pickFirstEmpty(page);
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText(/^Updated /);
  });
});

test("a finished order with a gap is corrected, not copied, once the gap is colored", async ({ page }) => {
  const one = await test.step("find a one-part product with a palette", async () => {
    await openQuotation(page);
    return (await findProducts(page)).one;
  });

  const originalId = await test.step("build a finished order with a gap", async () => {
    /* A finished order with a gap is what a quote saved before the guard looks like.
       The button refuses to make one, so the test hook builds it. */
    const buyer = `E2e Finished ${Date.now()}`;
    await newDraft(page, one.id, 1, buyer);
    /* A new draft keeps Fulfillment folded, so it paints no status box until the
       fold opens. Open it the way a person does: its toggle is the one button
       named exactly "Show" (the other folds read "Special requests · None Show"). */
    const showFulfillment = page
      .locator(HOST)
      .getByRole("button", { name: "Show", exact: true });
    if (await showFulfillment.count()) await showFulfillment.click();
    await expect(page.locator("#qOrderStatusReact")).toBeVisible();
    await page.locator("#qOrderStatusReact").selectOption("Quote Sent");
    await page.locator("#qPayStatusReact").selectOption("Fully Paid");
    /* Delivered asks when production is still open (§10). Cancel would leave
       Pending and the save below would store an unfinished order. */
    await page.locator("#qDeliveryStatusReact").selectOption("Delivered");
    await expect(page.locator("#confirmOverlay")).toBeVisible();
    await expect(page.locator("#confirmOk")).toHaveText("Mark delivered");
    await page.locator("#confirmOk").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => window.KM.quotation.current().deliveryStatus))
      .toBe("Delivered");
    /* Await the save: a fire-and-forget return of the id raced the write under a
       full suite load and left the stored delivery on Pending. */
    const id = await page.evaluate(async () => {
      await window.KM.quotation.save();
      return window.KM.quotation.current().id;
    });
    /* Ten seconds, not twenty: a stored read is 27 ms and a write 78 ms on a copy
       with 122 quotes. The shorter allowance makes this poll's own message the one
       the run reports; a 20 s poll started late can lose to the 60 s test clock,
       which names nothing. */
    await expect
      .poll(async () => (await storedQuotes(page)).find((q) => q.id === id)?.deliveryStatus, {
        timeout: 10_000,
      })
      .toBe("Delivered");
    return id;
  });

  const before = await test.step("open the finished record, whose save reads Update quote", async () => {
    /* Reload the finished record the way a person reaches it. */
    await page.evaluate(() => window.KM.setTab("orders"));
    await page.evaluate((id) => window.KM.orders.load(id), originalId);
    await expect(page.locator("#panel-quotation")).toBeVisible();
    await expect(saveButton(page)).toHaveText("Update quote");
    return (await storedQuotes(page)).length;
  });

  await test.step("the update is refused and writes nothing", async () => {
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
    await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(
      `Choose a color for ${one.labels[0]}`,
    );
    await expectNothingWritten(page, before);
  });

  await test.step("coloring the gap lets the update through", async () => {
    /* The same record, still one record: the button reads Update and the stored
       count does not grow. */
    await expect(saveButton(page)).toHaveText("Update quote");
    await pickFirstEmpty(page);
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText(/^Updated /);
    /* Update toasts as soon as commit() schedules the push; creates await flush,
       updates do not. Poll the stored colour — the quote count already matches
       before the write lands, so a length poll alone races (same pattern as
       delivered-status-correction). */
    await expect
      .poll(
        async () =>
          (await storedQuotes(page)).find((q) => q.id === originalId)?.lines?.[0]?.colors
            ?.length ?? 0,
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);
    await expect.poll(async () => (await storedQuotes(page)).length).toBe(before);
  });

  await test.step("the finished order is the record that changed, and no copy was made", async () => {
    const after = await storedQuotes(page);
    expect(after.length, "the update made a second record").toBe(before);
    const original = after.find((q) => q.id === originalId);
    expect(original.deliveryStatus, "the order was copied, not corrected").toBe("Delivered");
    expect(original.lines[0].colors?.length ?? 0, "the colour never reached the record")
      .toBeGreaterThan(0);
  });
});

/* Put every color of one spool in or out of stock through the Materials color
   dialog, the way the shop does, and wait for the page to hold it. */
async function setSpoolStock(page, materialId, inStock) {
  const colorIds = await page.evaluate(
    (id) => (window.KM.state().inputs.filaments.find((f) => f.id === id)?.colors || []).map((c) => c.id),
    materialId,
  );
  /* One write for the whole spool: a per-color dialog round trip took ~1 s each,
     which pushed this test past its 30 s budget before its assertion ran. */
  if (colorIds.length) {
    await page.evaluate(([m, v]) => window.__kmlabsShop.materials.setColorsInStock(m, v), [materialId, inStock]);
  }
  await expect
    .poll(() =>
      page.evaluate(
        ([id, want]) => {
          const f = window.KM.state().inputs.filaments.find((x) => x.id === id);
          return (f?.colors || []).every((c) => (c.inStock !== false) === want);
        },
        [materialId, inStock],
      ),
    )
    .toBe(true);
}

test("a part whose every color is out of stock says so and does not block a save", async ({ page }) => {
  const one = await test.step("find a one-part product with a palette", async () => {
    await openQuotation(page);
    return (await findProducts(page)).one;
  });
  const pick = page.locator(`${HOST} .line-color-pick`).first();
  const metrics = () =>
    pick.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const row = el.closest(".colorway-part");
      return {
        width: Math.round(r.width),
        rowHeight: Math.round(row.getBoundingClientRect().height),
        color: getComputedStyle(el.querySelector(".line-color-pick-txt")).color,
        clipped: el.querySelector(".line-color-pick-txt").scrollWidth > el.querySelector(".line-color-pick-txt").clientWidth,
      };
    });

  try {
    const before = await test.step("open a draft and its Colors fold", async () => {
      await newDraft(page, one.id, 1, `E2e OutOfStock ${Date.now()}`);
      await page.locator(`${HOST} .line-colors-toggle`).first().click();
      await expect(pick).toBeVisible();
      return metrics();
    });

    await test.step("an empty spool changes the chip's words, not its size", async () => {
      await setSpoolStock(page, one.materialId, false);
      await expect(pick).toHaveClass(/is-unavailable/);
      await expect(pick).toContainText("None in stock");
      await expect(pick).toHaveAttribute("title", /out of stock in Materials/);
      const after = await metrics();
      /* The explanation sits inside the existing chip: the chip and its row keep
         their size, the text still fits, and it reads in a different color. */
      expect(after.width, "the chip changed width").toBe(before.width);
      expect(after.rowHeight, "the row changed height").toBe(before.rowHeight);
      expect(after.clipped, "the text is cut off").toBe(false);
      expect(after.color, "the text kept the empty-chip color").not.toBe(before.color);
    });

    await test.step("nothing to pick means nothing is demanded, so the save goes through", async () => {
      const count = (await storedQuotes(page)).length;
      await saveButton(page).click();
      await expect(page.locator("#toast")).toContainText(/^Saved as /);
      await expect.poll(async () => (await storedQuotes(page)).length).toBe(count + 1);
    });

    await test.step("back in stock, the chip asks again and the guard returns", async () => {
      await setSpoolStock(page, one.materialId, true);
      await expect(pick).not.toHaveClass(/is-unavailable/);
      await newDraft(page, one.id, 1, `E2e BackInStock ${Date.now()}`);
      const again = (await storedQuotes(page)).length;
      await saveButton(page).click();
      await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
      await expectNothingWritten(page, again);
    });
  } finally {
    /* The copy is shared with the other tests, which need a pickable color: leave
       every color of the spool in stock whatever happened above. */
    await setSpoolStock(page, one.materialId, true);
  }
});
