/* The shop's category list is a stored list, and its moves only exist as a click:
   add a label, file a product under it, press its chip to filter, rename it,
   delete it. The model tests pin the rules (`addCategory` / `renameCategory` /
   `removeCategory`) and the source test pins that the blob calls them; none of
   those can see the chip reach the blob, the blob reach `commit()`, or the write
   come back from the server. That round trip is this file's seam, so it reloads
   instead of trusting the screen it just typed into.

   It leaves the copy as it found it: the product it files is the one it unfiles
   by deleting the category, and the category it adds is the one it deletes. The
   name carries a timestamp so a run that dies halfway cannot be mistaken for a
   later one. */

import { test, expect, expectProductsSection } from "./fixtures.mjs";

async function openProducts(page) {
  await page.evaluate(() => window.KM.setTab("products"));
  await expectProductsSection(page);
}

function escaped(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* A chip's accessible name is its label plus the count, so the anchored pattern
   keeps "E2e Cat 1" from matching "E2e Cat 1 Renamed". */
function chipButton(page, name) {
  return page.getByRole("button", { name: new RegExp(`^${escaped(name)}\\s+\\d+$`) });
}

async function openManager(page) {
  const toggle = page.getByRole("button", { name: /^(Manage categories|Done)$/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.textContent())?.trim() !== "Done") await toggle.click();
  await expect(page.getByRole("textbox", { name: "New category" })).toBeVisible();
}

async function serverState(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state || {};
}

test("a category is added, files a product, filters the list, renames and deletes", async ({ page }) => {
  await openProducts(page);
  const cards = page.locator("[data-product-card]");
  const cardCount = await cards.count();
  test.skip(cardCount === 0, "the copy has no products to file");

  const name = `E2e Cat ${Date.now()}`;
  const renamed = `${name} Renamed`;

  /* --- add ------------------------------------------------------------- */
  await openManager(page);
  const manager = page.locator("[data-category-manager]");
  await manager.getByRole("textbox", { name: "New category" }).fill(name);
  await manager.getByRole("button", { name: "Add", exact: true }).click();

  const chip = chipButton(page, name);
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(chip).toHaveText(new RegExp(`^${escaped(name)}\\s+0$`), "a new chip starts empty");

  /* The id is what a product stores, so the rest of the flow needs it. The write
     is asynchronous, so wait for the server rather than reading once. */
  let categoryId = "";
  await expect
    .poll(async () => {
      categoryId = ((await serverState(page)).categories || []).find((c) => c.name === name)?.id || "";
      return categoryId;
    })
    .toMatch(/^cat[0-9a-f]{8}$/);

  /* --- file a product in it -------------------------------------------- */
  const cardId = await cards.first().getAttribute("data-product-card");
  const header = page.locator(`[data-product-card="${cardId}"] > button`).first();
  if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
  const select = page.locator(`[data-product-card="${cardId}"] select[aria-label="Category"]`);
  await expect(select).toBeVisible();
  await select.selectOption(categoryId);

  await expect(chip).toHaveText(new RegExp(`^${escaped(name)}\\s+1$`));
  await expect
    .poll(async () => (await serverState(page)).products?.find((p) => p.id === cardId)?.categoryId)
    .toBe(categoryId);

  /* --- the chip filters ------------------------------------------------- */
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(1);
  await expect(page.locator(`[data-product-card="${cardId}"]`)).toBeVisible();

  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(cards).toHaveCount(cardCount);

  /* --- rename keeps the filing ----------------------------------------- */
  const row = page.locator(`li[data-category-row="${categoryId}"]`);
  const nameBox = row.getByRole("textbox", { name: "Category name" });
  await nameBox.fill(renamed);
  await nameBox.press("Enter");

  const renamedChip = chipButton(page, renamed);
  await expect(renamedChip).toHaveText(new RegExp(`^${escaped(renamed)}\\s+1$`), "the count survives the rename");
  await expect(chipButton(page, name)).toHaveCount(0);

  await expect
    .poll(async () => ((await serverState(page)).categories || []).map((c) => `${c.id}:${c.name}`).join("|"))
    .toBe(`${categoryId}:${renamed}`);

  /* The reload is the test: a rename that only repainted the panel would pass
     everything above. */
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  await openProducts(page);
  await expect(chipButton(page, renamed)).toHaveText(new RegExp(`^${escaped(renamed)}\\s+1$`));
  await expect
    .poll(async () => (await serverState(page)).products?.find((p) => p.id === cardId)?.categoryId)
    .toBe(categoryId);

  /* --- delete unfiles, without deleting the product --------------------- */
  await openManager(page);
  const deleteRow = page.locator(`li[data-category-row="${categoryId}"]`);
  await deleteRow.getByRole("button", { name: "Delete" }).click();
  await expect(deleteRow.getByRole("button", { name: "Keep" })).toBeVisible();
  await deleteRow.getByRole("button", { name: "Delete" }).click();

  await expect(chipButton(page, renamed)).toHaveCount(0);
  await expect
    .poll(async () => ((await serverState(page)).categories || []).some((c) => c.id === categoryId))
    .toBe(false);
  await expect
    .poll(async () => (await serverState(page)).products?.find((p) => p.id === cardId)?.categoryId)
    .toBe("");

  /* The product is still there, unfiled: that is the whole point of the rule. */
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
  await openProducts(page);
  await expect(cards).toHaveCount(cardCount);
  await expect(page.locator(`[data-product-card="${cardId}"]`)).toHaveCount(1);
});
