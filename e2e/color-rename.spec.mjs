/* A library colour rename shows on the quote that already stored its old name.

   Unit tests pin the lookup (`liveColorRecord`) and the view models. Only a
   browser can show the whole path: rename in Materials, and the open paper, the
   Quotation editor and the Production board all read the new name without the
   quote being re-picked or saved again.

   The stored record must stay old — that is the rule, not an accident. The tick
   key, `completedPrints` and the inventory movement ids are built from it, so a
   rename rewrites nothing. This spec reads the server record after the rename to
   prove the copy is still the old one.

   No reload between the rename and the assertions: a reload would pass even if
   the open tab kept the old name, which is the complaint this spec exists for.
   The copy is a real `app_state` shared with the other specs, so the colour is
   renamed back at the end. */

import {
  test,
  expect,
  addCustomerQuote,
  colorTheLine,
  ensurePalette,
  openQuotation,
  expectMaterialsSection,
  expectProductionSection,
} from "./fixtures.mjs";

const HOST = "#quotationReactHost";

async function storedState(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state || {};
}

async function settle(page) {
  await expect
    .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
    .toBe(false);
}

/* The colour's name in the copy, read from the model rather than from the panel. */
function colourInState(page, materialId, colorId) {
  return page.evaluate(
    ([m, c]) => {
      const filament = (window.KM.state().inputs.filaments || []).find((f) => f.id === m);
      const color = (filament?.colors || []).find((x) => x.id === c);
      return color?.name || "";
    },
    [materialId, colorId],
  );
}

const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* Opens the colour's own "Edit color" dialog and writes the new name. The dialog
   is the page's shared one, not a React sheet: `#colorName` and `#colorSave`. */
async function renameColour(page, materialName, fromName, hex, toName) {
  await page.evaluate(() => window.KM.setTab("materials"));
  await expectMaterialsSection(page);
  const panel = page.locator("[data-materials-panel]");

  const show = panel.locator(`button[aria-label="Show colors for ${materialName}"]`);
  if (await show.count()) await show.first().click();

  /* The chip's accessible name is its tip: "name · hex · …". Keying on the name
     and the hex keeps "Black" from opening "Black Charcoal" and this spool's
     "Black" from opening another spool's. */
  const chip = panel.getByRole("button", {
    name: new RegExp(`^${escapeRe(fromName)} · ${escapeRe(hex)}`),
  });
  /* Exactly one chip, so a second colour with the same name and hex cannot be
     picked silently. The count waits 5s, so a missing chip fails there rather
     than in the click. */
  await expect(chip, `the colour ${fromName} is in Materials`).toHaveCount(1);
  await chip.first().click();

  await expect(page.locator("#colorName")).toHaveValue(fromName);
  await page.locator("#colorName").fill(toName);
  await page.locator("#colorSave").click();
  await expect(page.locator("#colorOverlay")).toBeHidden();
}

test("a library colour rename shows on the saved quote, the paper and the Production board", async ({ page }) => {
  /* A spool with a palette, else the picker has nothing to choose. */
  await ensurePalette(page);

  /* A one-part product, so the picked colour is a flat `line.colors[0]` record:
     a two-part line can store a colour set instead, and the record this spec
     renames would not be the one it reads back. */
  const productId = await page.evaluate(() => {
    const s = window.KM.state();
    const withPalette = new Set(
      (s.inputs.filaments || []).filter((f) => (f.colors || []).length).map((f) => f.id),
    );
    const onePart = (s.products || []).find(
      (p) => (p.materialRequirements || []).filter((r) => withPalette.has(r.materialId)).length === 1,
    );
    return onePart ? onePart.id : "";
  });
  test.skip(!productId, "this seed has no product on a spool with colours");

  const stamp = Date.now();
  const newName = `E2E Colour ${stamp}`;

  /* The buyer must not read like the colour, or the board's text assertion below
     could be satisfied by the buyer name instead of the colour. */
  await addCustomerQuote(page, { buyer: `E2E Rename ${stamp}` });
  await page.evaluate((id) => window.KM.quotation.addLine(id, 1), productId);
  await colorTheLine(page);
  await settle(page);

  const colour = await page.evaluate(() => {
    const line = (window.KM.quotation.current().lines || [])[0];
    const c = (line?.colors || [])[0] || null;
    return c
      ? { materialId: c.materialId, colorId: c.colorId, name: c.name || "", hex: c.hex || "" }
      : null;
  });
  /* A record saved before ids were stored keeps its own copy by design, so this
     spec skips instead of failing on such a copy. */
  test.skip(!colour || !colour.colorId || !colour.hex, "the picked colour carries no library id and hex");

  const materialName = await page.evaluate(
    (id) => (window.KM.state().inputs.filaments.find((f) => f.id === id)?.name || ""),
    colour.materialId,
  );
  test.skip(!materialName, "the colour's spool has no name to open in Materials");
  const oldName = String(colour.name).trim();
  test.skip(!oldName, "the picked colour has no name to rename");

  /* Save first: the quote stores the name it was picked under. */
  await page.evaluate(async () => {
    await window.KM.quotation.save();
  });
  await settle(page);
  const quoteId = await page.evaluate(() => window.KM.quotation.current().id);
  expect(quoteId, "the quote saved and has an id").toMatch(/^q/);
  /* The paper prints a colour only while the preview's Show colors box is on,
     so turn it on before the rename: the check below is about the name changing,
     not about a paper that hides the line. */
  await page.evaluate(() => window.__kmlabsShop.quotation.setPreviewFlag("showColors", true));
  await settle(page);
  await expect(page.locator("#qPreview"), "the paper shows the colour line").toContainText(oldName);
  await expect
    .poll(async () => {
      const quote = ((await storedState(page)).quotes || []).find((q) => q.id === quoteId);
      return quote?.lines?.[0]?.colors?.[0]?.name || "";
    }, { timeout: 20_000 })
    .toBe(oldName);

  /* --- rename in Materials, with the quote already saved ---------------- */
  /* The copy is shared with the specs that come after this one, so the old name
     goes back in `finally`, even when an assertion here throws. A failed check
     that skipped the restore would carry `E2E Colour …` into the next spec. */
  try {
    await renameColour(page, materialName, oldName, colour.hex, newName);
    await expect
      .poll(() => colourInState(page, colour.materialId, colour.colorId), { timeout: 20_000 })
      .toBe(newName);

    /* The paper is the blob's own DOM, and the Materials tab is still open. Read
       it here, without a reload: that is what makes "live" mean live. */
    await expect(page.locator("#qPreview"), "the paper repaints with the new name").toContainText(newName);

    /* The stored copy is unchanged: only the display resolves. */
    const storedName = ((await storedState(page)).quotes || [])
      .find((q) => q.id === quoteId)?.lines?.[0]?.colors?.[0]?.name || "";
    expect(storedName, "the rename rewrote the stored copy").toBe(oldName);

    /* --- the saved quote's editor -------------------------------------- */
    await openQuotation(page);
    await expect(page.locator(HOST), "the saved quote's editor shows the new name").toContainText(newName);

    /* --- the Production board, grouped by colour ------------------------ */
    await page.evaluate(() => window.KM.setTab("production"));
    await expectProductionSection(page);
    await page
      .locator("[data-production-panel]")
      .getByRole("button", { name: "By Color", exact: true })
      .click();
    /* Scoped to the colour's own card, not the whole board: another quote or
       colour may still hold the old name, and a board-wide not-contains would
       then fail for a reason that has nothing to do with this rename. Grouped
       by colour, the card is the innermost <details> whose summary carries the
       new name (the product panel above it contains that summary too). */
    const colourCard = page
      .locator("[data-production-panel] details")
      .filter({ has: page.locator("summary", { hasText: newName }) })
      .last();

    await expect(colourCard, "the board never painted this colour's card").toContainText(newName);
    await expect(colourCard, "the card still shows the old name").not.toContainText(oldName);
  } finally {
    /* Only rename back when the copy really holds the new name: a first rename
       that never saved has nothing to undo, and a chip named `E2E Colour …`
       would not be found. A broken page reports "" here, so the original error
       stays the one on screen. */
    const live = await colourInState(page, colour.materialId, colour.colorId).catch(() => "");
    if (live === newName) {
      await renameColour(page, materialName, newName, colour.hex, oldName);
      await expect
        .poll(() => colourInState(page, colour.materialId, colour.colorId), { timeout: 20_000 })
        .toBe(oldName);
    }
  }
});
