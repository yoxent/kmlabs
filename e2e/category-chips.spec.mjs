/* The shop's category list is a stored list, and its moves only exist as a click:
   add a label, file a product under it, press its chip to filter, rename it,
   delete it. The model tests pin the rules (`addCategory` / `renameCategory` /
   `removeCategory` / `hasCategory`) and the source test pins that the blob calls
   them; none of those can see the chip reach the blob, the blob reach `commit()`,
   or the write come back from the server. That round trip is this file's seam, so
   it reloads instead of trusting the screen it just typed into.

   Chips are addressed by `data-category-chip`, not by their label: the label is
   what the flow changes, and a locator built from it cannot tell a renamed chip
   from a new one. The filter step compares the ids on screen for the same reason —
   a count says nothing about which cards survived on a copy that holds one.

   It leaves the copy as it found it: the product it files is the one it unfiles
   by deleting the category, and the category it adds is the one it deletes. The
   name carries a timestamp so a run that dies halfway cannot be mistaken for a
   later one. */

import { test, expect, expectProductsSection } from "./fixtures.mjs";

async function openProducts(page) {
  await page.evaluate(() => window.KM.setTab("products"));
  await expectProductsSection(page);
}

/* A reload is the test whenever the claim is "it was stored": the panel repaints
   from its own state, so only a fresh load proves the server has it. */
async function reloadProducts(page) {
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  await openProducts(page);
}

async function openManager(page) {
  const toggle = page.getByRole("button", { name: /^(Manage categories|Done)$/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.textContent())?.trim() !== "Done") await toggle.click();
  await expect(page.getByRole("textbox", { name: "New category" })).toBeVisible();
}

function chip(page, id) {
  return page.locator(`[data-category-chip="${id}"]`);
}

function visibleCardIds(page) {
  return page
    .locator("[data-product-card]")
    .evaluateAll((cards) => cards.map((card) => card.getAttribute("data-product-card")));
}

async function serverState(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state || {};
}

test("a category is added, files a product, filters the list, renames and deletes", async ({ page }) => {
  await openProducts(page);
  const allIds = await visibleCardIds(page);
  test.skip(allIds.length === 0, "the copy has no products to file");

  const name = `E2e Cat ${Date.now()}`;
  const renamed = `${name} Renamed`;

  /* --- add ------------------------------------------------------------- */
  await openManager(page);
  const manager = page.locator("[data-category-manager]");
  const draftBox = manager.getByRole("textbox", { name: "New category" });
  await draftBox.fill(name);
  await manager.getByRole("button", { name: "Add", exact: true }).click();

  /* The id is what a product stores and what the chip is addressed by. The write
     is asynchronous, so wait for the server rather than reading once. */
  let categoryId = "";
  await expect
    .poll(async () => {
      categoryId = ((await serverState(page)).categories || []).find((c) => c.name === name)?.id || "";
      return categoryId;
    })
    .not.toBe("");

  await expect(chip(page, categoryId), "a new chip starts empty").toHaveText(`${name} 0`);

  /* A second add of the same label in another case is refused, and the panel
     says so instead of leaving the draft sitting there with no reason. */
  const storedNames = ((await serverState(page)).categories || []).map((c) => c.name);
  const refusal = manager.getByRole("alert");
  await draftBox.fill(name.toLowerCase());
  await manager.getByRole("button", { name: "Add", exact: true }).click();
  await expect(refusal).toHaveText(/already a category/);
  await expect(draftBox).toHaveValue(name.toLowerCase(), "the text stays so it can be edited");
  await expect(chip(page, categoryId), "a refused add changes nothing").toHaveText(`${name} 0`);
  /* The stored list is the proof: a refusal that still committed would show up
     here as a second row whatever the panel painted. */
  await expect
    .poll(async () => ((await serverState(page)).categories || []).map((c) => c.name))
    .toEqual(storedNames);
  await draftBox.fill("");
  await expect(refusal, "typing again clears the refusal").toHaveCount(0);

  /* --- file a product in it -------------------------------------------- */
  const cardId = allIds[0];
  const cardHeader = page.locator(`[data-product-card="${cardId}"] > button`).first();
  if ((await cardHeader.getAttribute("aria-expanded")) !== "true") await cardHeader.click();
  const select = page.locator(`[data-product-card="${cardId}"] select[aria-label="Category"]`);
  await expect(select).toBeVisible();
  await select.selectOption(categoryId);

  await expect(chip(page, categoryId)).toHaveText(`${name} 1`);
  await expect
    .poll(async () => (await serverState(page)).products?.find((p) => p.id === cardId)?.categoryId)
    .toBe(categoryId);

  /* --- the chip filters ------------------------------------------------- */
  await chip(page, categoryId).click();
  await expect(chip(page, categoryId)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => visibleCardIds(page)).toEqual([cardId]);

  await chip(page, categoryId).click();
  await expect(chip(page, categoryId)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => visibleCardIds(page)).toEqual(allIds);

  /* --- rename keeps the filing ----------------------------------------- */
  const row = page.locator(`li[data-category-row="${categoryId}"]`);
  const nameBox = row.getByRole("textbox", { name: "Category name" });
  await nameBox.fill(renamed);
  await nameBox.press("Enter");

  /* The same chip, by id: a rename that replaced the row with a new one would
     pass a label-based locator and fail this. */
  await expect(chip(page, categoryId), "the count survives the rename").toHaveText(`${renamed} 1`);
  await expect
    .poll(async () =>
      ((await serverState(page)).categories || []).some((c) => c.id === categoryId && c.name === renamed),
    )
    .toBe(true);

  /* The reload is the test: a rename that only repainted the panel would pass
     everything above. */
  await reloadProducts(page);
  await expect(chip(page, categoryId)).toHaveText(`${renamed} 1`);
  await expect
    .poll(async () => (await serverState(page)).products?.find((p) => p.id === cardId)?.categoryId)
    .toBe(categoryId);

  /* Deleted while its own chip is the filter: the blob no longer clears the
     filter, so the view must clamp the dead id and show the whole catalog. */
  await chip(page, categoryId).click();
  await expect.poll(() => visibleCardIds(page)).toEqual([cardId]);

  /* --- delete unfiles, without deleting the product --------------------- */
  await openManager(page);
  const deleteRow = page.locator(`li[data-category-row="${categoryId}"]`);
  await deleteRow.getByRole("button", { name: "Delete" }).click();
  await expect(deleteRow.getByRole("button", { name: "Keep" })).toBeVisible();
  await deleteRow.getByRole("button", { name: "Delete" }).click();

  await expect(chip(page, categoryId)).toHaveCount(0);
  await expect
    .poll(() => visibleCardIds(page), { message: "a deleted filter shows the whole catalog" })
    .toEqual(allIds);
  await expect
    .poll(async () => ((await serverState(page)).categories || []).some((c) => c.id === categoryId))
    .toBe(false);
  await expect
    .poll(async () => (await serverState(page)).products?.find((p) => p.id === cardId)?.categoryId)
    .toBe("");

  /* The product is still there, unfiled: that is the whole point of the rule. */
  await reloadProducts(page);
  await expect.poll(() => visibleCardIds(page)).toEqual(allIds);

  const reopened = page.locator(`[data-product-card="${cardId}"] > button`).first();
  if ((await reopened.getAttribute("aria-expanded")) !== "true") await reopened.click();
  await expect(select, "the card reads unfiled after the reload").toHaveValue("");
});
