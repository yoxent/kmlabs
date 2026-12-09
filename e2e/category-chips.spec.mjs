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
   later one.

   A second test is the write itself: a filing the server refuses because the
   revision moved has to survive the retry that saves it. The report for a quote
   is `payments-ledger.spec.mjs`; this one pins the product field, which is the
   same put-back in `lib/sync.mjs`. */

import { test, expect, expectProductsSection, holdNextWrite } from "./fixtures.mjs";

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

/* One GET of the record. `state` is what the panel shows; `revision` is the only
   thing that moves when a save lands, so it is how "nothing was written" is said
   from the browser. */
async function serverRecord(page) {
  const reply = await page.request.get("/api/state");
  const { state, revision } = await reply.json();
  return { state: state || {}, revision };
}

/* A blur that commits would POST /api/state/write (the save endpoint; the poll
   is a GET on /api/state/stamp). Watching requests catches the save as it is
   dispatched, so a reply that arrives after the sample cannot hide it. */
function stateWrites(page) {
  const writes = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (new URL(request.url()).pathname === "/api/state/write") writes.push(request.url());
  });
  return writes;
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
      categoryId = ((await serverRecord(page)).state.categories || []).find((c) => c.name === name)?.id || "";
      return categoryId;
    })
    .not.toBe("");

  await expect(chip(page, categoryId), "a new chip starts empty").toHaveText(`${name} 0`);

  /* A second add of the same label in another case is refused, and the panel
     says so instead of leaving the draft sitting there with no reason. */
  const storedNames = ((await serverRecord(page)).state.categories || []).map((c) => c.name);
  const refusal = manager.getByRole("alert");
  await draftBox.fill(name.toLowerCase());
  await manager.getByRole("button", { name: "Add", exact: true }).click();
  await expect(refusal).toHaveText(/already a category/);
  await expect(draftBox).toHaveValue(name.toLowerCase(), "the text stays so it can be edited");
  await expect(chip(page, categoryId), "a refused add changes nothing").toHaveText(`${name} 0`);
  /* The stored list is the proof: a refusal that still committed would show up
     here as a second row whatever the panel painted. */
  await expect
    .poll(async () => ((await serverRecord(page)).state.categories || []).map((c) => c.name))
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
    .poll(async () => (await serverRecord(page)).state.products?.find((p) => p.id === cardId)?.categoryId)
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
      ((await serverRecord(page)).state.categories || []).some((c) => c.id === categoryId && c.name === renamed),
    )
    .toBe(true);

  /* The reload is the test: a rename that only repainted the panel would pass
     everything above. */
  await reloadProducts(page);
  await expect(chip(page, categoryId)).toHaveText(`${renamed} 1`);
  await expect
    .poll(async () => (await serverRecord(page)).state.products?.find((p) => p.id === cardId)?.categoryId)
    .toBe(categoryId);

  /* --- an unchanged name writes nothing --------------------------------- */
  /* Reload → setTab("products") commits when the stored tab was another section
     (the shared e2e copy often still says quotation). That write is unrelated to
     the blur below; wait it out or the quiet assert catches a stranger's POST. */
  await expect
    .poll(() =>
      page.evaluate(() => {
        const d = window.KM.sync.dirty();
        return !d.flag && !d.pending && !d.pushing;
      }),
    )
    .toBe(true);
  await openManager(page);
  const quietRow = page.locator(`li[data-category-row="${categoryId}"]`);
  const quietBox = quietRow.getByRole("textbox", { name: "Category name" });
  await quietBox.click();
  const revisionBefore = (await serverRecord(page)).revision;
  /* Count the writes, not only the revision: a save the blur starts is dispatched
     before its reply moves the revision, so a slow reply would otherwise land
     after the sample and pass. */
  const writes = stateWrites(page);
  await quietBox.blur();
  /* What this waits for is the save queue, not a duration. `commit()` marks it
     inside the blur handler itself — `dirty` flagged and `pending` set — and only
     the 350 ms debounce stands between that and the request, so a blur that
     committed is already visible in this read. A blur that commits nothing
     leaves no timer behind that could write later. */
  const queued = await page.evaluate(() => window.KM.sync.dirty());
  expect(
    { flag: queued.flag, pending: queued.pending },
    "a blur with no edit leaves nothing queued",
  ).toEqual({ flag: false, pending: false });
  expect(writes, "a blur with no edit must not post a save").toEqual([]);
  expect((await serverRecord(page)).revision, "a blur with no edit must not commit").toBe(revisionBefore);
  await expect(chip(page, categoryId), "and the chip is untouched").toHaveText(`${renamed} 1`);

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
    .poll(async () => ((await serverRecord(page)).state.categories || []).some((c) => c.id === categoryId))
    .toBe(false);
  await expect
    .poll(async () => (await serverRecord(page)).state.products?.find((p) => p.id === cardId)?.categoryId)
    .toBe("");

  /* The product is still there, unfiled: that is the whole point of the rule. */
  await reloadProducts(page);
  await expect.poll(() => visibleCardIds(page)).toEqual(allIds);

  const reopened = page.locator(`[data-product-card="${cardId}"] > button`).first();
  if ((await reopened.getAttribute("aria-expanded")) !== "true") await reopened.click();
  await expect(select, "the card reads unfiled after the reload").toHaveValue("");
});

/* A product edit the server refuses must not be lost by the retry that saves it.

   A refused write is re-sent after the page re-fetches the reply and merges its
   own records into it. Products and the shared inputs are only put back when the
   retry counts itself dirty — an edit made since the request, or a field left
   focused — so a filing carried by the refused write itself can be replaced by
   the reply's older product and then stored that way. The quote ledger had the
   same hole (`payments-ledger.spec.mjs` owns that test); this one pins the
   product field, which is the same `if` in `lib/sync.mjs`.

   Choosing a category leaves the `<select>` focused, and a focused field is what
   the retry treats as unsaved work, so the click away is part of the window
   rather than an accident: the test blurs the select while the refused write is
   still on the wire. */
test("a product edit refused by a moved revision still reaches the record", async ({ page }) => {
  await openProducts(page);
  const allIds = await visibleCardIds(page);
  test.skip(allIds.length === 0, "the copy has no products to file");

  const name = `E2e Conflict ${Date.now()}`;
  await openManager(page);
  const manager = page.locator("[data-category-manager]");
  await manager.getByRole("textbox", { name: "New category" }).fill(name);
  await manager.getByRole("button", { name: "Add", exact: true }).click();
  let categoryId = "";
  await expect
    .poll(async () => {
      categoryId = ((await serverRecord(page)).state.categories || []).find((c) => c.name === name)?.id || "";
      return categoryId;
    })
    .not.toBe("");

  /* The card under test has to start unfiled: a copy whose first card is already
     filed would make "it was kept" and "it was never changed" the same reading. */
  const unfiled = ((await serverRecord(page)).state.products || []).find(
    (p) => allIds.includes(p.id) && !p.categoryId,
  );
  test.skip(!unfiled, "the copy has no unfiled products to file");
  const cardId = unfiled.id;
  const header = page.locator(`[data-product-card="${cardId}"] > button`).first();
  if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
  const select = page.locator(`[data-product-card="${cardId}"] select[aria-label="Category"]`);
  await expect(select).toBeVisible();

  const filedAs = async () =>
    (await serverRecord(page)).state.products?.find((p) => p.id === cardId)?.categoryId;
  expect(await filedAs(), "the card starts unfiled").toBe("");

  /* A rival save lands while this one is on the wire, so the server must refuse
     this one. `holdMs` is the pause that lets the blur happen inside the refused
     write's window. */
  const refuse = await holdNextWrite(page, { holdMs: 400 });

  await select.selectOption(categoryId);
  await page.evaluate(() => {
    const el = document.activeElement;
    if (el && typeof el.blur === "function") el.blur();
  });

  await expect.poll(filedAs, { timeout: 20_000 }).toBe(categoryId);
  await expect
    .poll(() => refuse.status(), { timeout: 20_000 })
    .toBe(200);
  await refuse.release();

  /* The reload is the test: the panel would repaint the filing from its own
     state, so only a fresh load proves the server kept it. */
  await reloadProducts(page);
  await expect(chip(page, categoryId)).toHaveText(`${name} 1`);

  /* Leave the copy as it was found: deleting the category unfiles the card. */
  await openManager(page);
  await page
    .locator(`li[data-category-row="${categoryId}"]`)
    .getByRole("button", { name: "Delete" })
    .click();
  await page
    .locator(`li[data-category-row="${categoryId}"]`)
    .getByRole("button", { name: "Delete" })
    .click();
  await expect.poll(async () => (await serverRecord(page)).state.products?.find((p) => p.id === cardId)?.categoryId).toBe("");
});
