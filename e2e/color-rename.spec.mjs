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

/* The colour a button holds, read from the copy rather than from the panel. */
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

/* Opens the colour's own "Edit color" dialog and writes the new name. The dialog
   is the page's shared one, not a React sheet: `#colorName` and `#colorSave`. */
async function renameColour(page, materialName, fromName, toName) {
  await page.evaluate(() => window.KM.setTab("materials"));
  await expectMaterialsSection(page);
  const panel = page.locator("[data-materials-panel]");

  const show = panel.locator(`button[aria-label="Show colors for ${materialName}"]`);
  if (await show.count()) await show.first().click();

  const chip = panel.locator("button").filter({ hasText: fromName }).first();
  await expect(chip, `the colour ${fromName} is in Materials`).toBeVisible();
  await chip.click();

  await expect(page.locator("#colorOverlay")).toBeVisible();
  await expect(page.locator("#colorName")).toHaveValue(fromName);
  await page.locator("#colorName").fill(toName);
  await page.locator("#colorSave").click();
  await expect(page.locator("#colorOverlay")).toBeHidden();
}

test("a library colour rename shows on the saved quote, the paper and the Production board", async ({ page }) => {
  /* A spool with a palette, else the picker has nothing to choose. */
  await ensurePalette(page);

  const productId = await page.evaluate(() => {
    const s = window.KM.state();
    const withPalette = new Set(
      (s.inputs.filaments || []).filter((f) => (f.colors || []).length).map((f) => f.id),
    );
    const hit = (s.products || []).find((p) =>
      (p.materialRequirements || []).some((r) => withPalette.has(r.materialId)),
    );
    return hit ? hit.id : "";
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
    return c ? { materialId: c.materialId, colorId: c.colorId, name: c.name || "" } : null;
  });
  /* A record saved before ids were stored keeps its own copy by design, so this
     spec skips instead of failing on such a copy. */
  test.skip(!colour || !colour.colorId, "the picked colour carries no library id");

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
  await expect
    .poll(async () => {
      const quote = ((await storedState(page)).quotes || []).find((q) => q.id === quoteId);
      return quote?.lines?.[0]?.colors?.[0]?.name || "";
    }, { timeout: 20_000 })
    .toBe(oldName);

  /* --- rename in Materials, with the quote already saved ---------------- */
  await renameColour(page, materialName, oldName, newName);
  await expect
    .poll(() => colourInState(page, colour.materialId, colour.colorId), { timeout: 20_000 })
    .toBe(newName);

  /* The paper is the blob's own DOM, and the Materials tab is still open. Read it
     here, without a reload: that is what makes "live" mean live. */
  await expect(page.locator("#qPreview"), "the paper repaints with the new name").toContainText(newName);

  /* The stored copy is unchanged: only the display resolves. */
  const storedName = await page.evaluate(async (id) => {
    const reply = await fetch("/api/state");
    const body = await reply.json();
    const quote = (body.state?.quotes || []).find((q) => q.id === id);
    return quote?.lines?.[0]?.colors?.[0]?.name || "";
  }, quoteId);
  expect(storedName, "the rename rewrote the stored copy").toBe(oldName);

  /* --- the saved quote's editor ---------------------------------------- */
  await openQuotation(page);
  await expect(page.locator(`${HOST} .line-color-pick`).first()).toContainText(newName);

  /* --- the Production board, grouped by colour -------------------------- */
  await page.evaluate(() => window.KM.setTab("production"));
  await expectProductionSection(page);
  await page
    .locator("[data-production-panel]")
    .getByRole("button", { name: "By Color", exact: true })
    .click();
  await expect(page.locator("[data-production-panel]"), "the board names the new colour").toContainText(newName);
  await expect(page.locator("[data-production-panel]")).not.toContainText(oldName);

  /* --- leave the copy as it was found ----------------------------------- */
  await renameColour(page, materialName, newName, oldName);
  await expect
    .poll(() => colourInState(page, colour.materialId, colour.colorId), { timeout: 20_000 })
    .toBe(oldName);
});
