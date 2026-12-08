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
   here asserts a total: each test compares the stored count with itself. */

import { test, expect, addCustomerQuote, openQuotation, ensurePalette, reloadShop } from "./fixtures.mjs";

const HOST = "#quotationReactHost";

/* A copy with no two-part product (the CI seed holds one one-part product) gets
   one: the first one-part product with a palette, cloned with a second part. It
   is added through the state API with `baseRevision` and retried on a 409, the way
   the inventory spec seeds its order. A copy that already has a two-part product
   with a palette is left exactly as it is, so a real shop copy is never padded.
   Returns true when it wrote one. */
async function ensureTwoPartProduct(page) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const reply = await page.request.get("/api/state");
    const { state, revision } = await reply.json();
    const withPalette = new Set(
      (state.inputs?.filaments || []).filter((f) => (f.colors || []).length).map((f) => f.id),
    );
    const colorable = (p) => (p.materialRequirements || []).filter((r) => withPalette.has(r.materialId));
    const products = state.products || [];
    if (products.some((p) => colorable(p).length === 2)) return false;
    const template = products.find((p) => colorable(p).length === 1);
    expect(template, "no one-part product with a palette to build a two-part one from").toBeTruthy();

    const clone = JSON.parse(JSON.stringify(template));
    const materialId = colorable(template)[0].materialId;
    clone.id = "p-e2e-two-part";
    clone.name = "E2E Two Part";
    clone.parts = [
      { ...clone.parts[0], id: "t-e2e-two-body", name: "Body" },
      { ...clone.parts[0], id: "t-e2e-two-lid", name: "Lid" },
    ];
    clone.materialRequirements = [
      { id: "m-e2e-two-body", grams: 20, label: "Body", materialId, measurementBasis: "per_unit" },
      { id: "m-e2e-two-lid", grams: 20, label: "Lid", materialId, measurementBasis: "per_unit" },
    ];
    clone.otherCosts = [{ id: "o-e2e-two", name: "", amount: 0 }];
    clone.otherCostNames = { "o-e2e-two": "" };

    const write = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: { ...state, products: [...products, clone], baseRevision: revision },
    });
    if (write.status() === 409) continue;
    expect(write.ok(), "writing the two-part product failed: " + write.status()).toBe(true);
    return true;
  }
  throw new Error("could not add the two-part product: the revision kept moving");
}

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
      timeout: 30_000,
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
  await openQuotation(page);
  const { one } = await findProducts(page);

  await newDraft(page, one.id, 2, `E2e Guard ${Date.now()}`);
  const before = (await storedQuotes(page)).length;

  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
  await expect(page.locator("#toast")).toContainText(one.labels[0]);
  /* The panel opens and names the part, which a blank one-part line did not do
     while it was being built. */
  await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(
    `Choose a color for ${one.labels[0]}`,
  );
  await expectNothingWritten(page, before);

  await pickFirstEmpty(page);
  await expect(page.locator(`${HOST} .colorway-warn`)).toHaveCount(0);

  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Saved as /);
  await expect.poll(async () => (await storedQuotes(page)).length).toBe(before + 1);
});

test("an Update is refused for a gap on a saved quote, and the message narrows as parts are colored", async ({ page }) => {
  await openQuotation(page);
  const { one, two } = await findProducts(page);

  /* A saved, fully colored quote to update. */
  await newDraft(page, one.id, 1, `E2e Update ${Date.now()}`);
  /* No refusal has opened the Colors fold yet, so open it the way a person does. */
  await page.locator(`${HOST} .line-colors-toggle`).first().click();
  await pickFirstEmpty(page);
  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Saved as /);
  await expect(saveButton(page)).toHaveText("Update quote");
  const saved = (await storedQuotes(page)).length;

  /* Add a two-part line with nothing picked, then Update. */
  await page.evaluate((id) => window.KM.quotation.addLine(id, 3), two.id);
  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
  await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(nameList(two.labels));
  await expectNothingWritten(page, saved);

  /* One part colored: the message names only the other one. */
  await pickFirstEmpty(page);
  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText(two.labels[1]);
  await expect(page.locator("#toast")).not.toContainText(two.labels[0]);
  await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(two.labels[1]);
  await expectNothingWritten(page, saved);

  await pickFirstEmpty(page);
  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Updated /);
});

test("Duplicate of a finished order with a gap leaves an unsaved copy to fix, not a saved gap", async ({ page }) => {
  await openQuotation(page);
  const { one } = await findProducts(page);

  /* A finished order with a gap is what a quote saved before the guard looks like.
     The button refuses to make one, so the test hook builds it. */
  const buyer = `E2e Finished ${Date.now()}`;
  await newDraft(page, one.id, 1, buyer);
  await page.locator("#qOrderStatusReact").selectOption("Quote Sent");
  await page.locator("#qPayStatusReact").selectOption("Fully Paid");
  await page.locator("#qDeliveryStatusReact").selectOption("Delivered");
  const originalId = await page.evaluate(() => {
    window.KM.quotation.save();
    return window.KM.quotation.current().id;
  });
  await expect
    .poll(async () => (await storedQuotes(page)).find((q) => q.id === originalId)?.deliveryStatus)
    .toBe("Delivered");

  /* Reload the finished record the way a person reaches it. */
  await page.evaluate(() => window.KM.setTab("orders"));
  await page.evaluate((id) => window.KM.orders.load(id), originalId);
  await expect(page.locator("#panel-quotation")).toBeVisible();
  await expect(saveButton(page)).toHaveText("Duplicate quote");
  const before = (await storedQuotes(page)).length;

  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText("This copy is not saved yet");
  await expect(page.locator(`${HOST} .colorway-warn`)).toContainText(
    `Choose a color for ${one.labels[0]}`,
  );
  await expectNothingWritten(page, before);

  /* The copy is its own, unsaved quote, so the button now says Save, and the
     finished order it came from is untouched. */
  await expect(saveButton(page)).toHaveText("Save quote");
  await pickFirstEmpty(page);
  await saveButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Saved as /);
  await expect.poll(async () => (await storedQuotes(page)).length).toBe(before + 1);

  const after = await storedQuotes(page);
  const original = after.find((q) => q.id === originalId);
  expect(original.deliveryStatus, "the finished order was changed").toBe("Delivered");
  expect(original.lines[0].colors?.length ?? 0, "the finished order gained a color").toBe(0);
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
  await openQuotation(page);
  const { one } = await findProducts(page);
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
    await newDraft(page, one.id, 1, `E2e OutOfStock ${Date.now()}`);
    await page.locator(`${HOST} .line-colors-toggle`).first().click();
    await expect(pick).toBeVisible();
    const before = await metrics();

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

    /* Nothing to pick, so nothing is demanded: the save goes through. */
    const count = (await storedQuotes(page)).length;
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText(/^Saved as /);
    await expect.poll(async () => (await storedQuotes(page)).length).toBe(count + 1);

    /* Back in stock, the chip asks again and the guard returns. */
    await setSpoolStock(page, one.materialId, true);
    await expect(pick).not.toHaveClass(/is-unavailable/);
    await newDraft(page, one.id, 1, `E2e BackInStock ${Date.now()}`);
    const again = (await storedQuotes(page)).length;
    await saveButton(page).click();
    await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
    await expectNothingWritten(page, again);
  } finally {
    /* The copy is shared with the other tests, which need a pickable color: leave
       every color of the spool in stock whatever happened above. */
    await setSpoolStock(page, one.materialId, true);
  }
});
