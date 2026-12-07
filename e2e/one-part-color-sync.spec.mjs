/* The one-part color picker and a line's stored color set.

   A line from the public order form on a one-part product carries its color twice:
   `line.colors` and one stored set in `line.colorways`. The picker writes only the
   first; Production (`lineColorPieces`) and the save guard (`quoteColorGaps`) read
   the second. So a color changed in the picker never reaches the production board,
   and a color cleared there is not seen by the guard.
   Spec: docs/superpowers/specs/2026-12-07-one-part-color-sync-design.md

   The unit tests (tests/one-part-color-sync.test.mjs) cover the write itself. What
   they cannot see is the page: the real picker, the real Update button, and the
   record the server stores. Those are this file's.

   The line is built the way the shop builds it: by the real `buildPublicOrder`,
   run here in Node against the copy's own state, then written through the same
   state API the app uses. Nothing is hand-shaped, so the stored set has exactly
   the fields a real order gives it. (`KM.quotation.current()` is a deep copy, so
   the page cannot be used to plant one.)

   Written before the fix, so on today's code both tests fail:
   - "changes the stored set": the picker moves `line.colors` and the set keeps
     the old color;
   - "clearing ... is seen by the guard": the set still has its color, so the
     guard lets an uncolored line save. */

import { test, expect, openQuotation, ensurePalette, expectProductionSection } from "./fixtures.mjs";
import { buildPublicOrder, manilaToday } from "../lib/public-order.mjs";

const HOST = "#quotationReactHost";

/* The public form accepts letters only in a name, so no digits and no clock. */
const uniqueName = (word) =>
  `E${word} ` + Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");

const readServer = async (page) => {
  const reply = await page.request.get("/api/state");
  return reply.json();
};

/* The copy's PLA can have one color or sixteen. The picker test needs a second
   one to change to, so make sure there are two, through the Add color dialog. */
async function ensureTwoColors(page) {
  await ensurePalette(page);
  const count = async () => {
    const { state } = await readServer(page);
    const onPage = await page.evaluate(
      () => Math.max(0, ...window.KM.state().inputs.filaments.map((f) => (f.colors || []).length)),
    );
    return Math.min(
      Math.max(0, ...(state?.inputs?.filaments || []).map((f) => (f.colors || []).length)),
      onPage,
    );
  };
  if ((await count()) >= 2) return;
  const { state } = await readServer(page);
  const withColors = (state.inputs.filaments || []).find((f) => (f.colors || []).length) || state.inputs.filaments[0];
  await page.evaluate((id) => window.__kmlabsShop.materials.openColor(id, "", null), withColors.id);
  await page.locator("#colorName").fill("E2e White");
  await page.locator("#colorHex").fill("#eeeeee");
  await page.locator("#colorSave").click();
  await expect.poll(count, { timeout: 30_000, message: "a second color never reached server and page" })
    .toBeGreaterThanOrEqual(2);
}

/* A product with exactly one part that can take a color, no print text (a public
   order would demand words), found from the copy rather than named. */
function findOnePartProduct(state) {
  const palette = new Map(
    (state.inputs.filaments || []).filter((f) => (f.colors || []).length).map((f) => [f.id, f]),
  );
  for (const p of state.products || []) {
    const colorable = (p.materialRequirements || []).filter((r) => palette.has(r.materialId));
    const hasText = (p.parts || []).some((part) => part.isPrintText === true);
    if (colorable.length === 1 && !hasText) return { product: p, palette };
  }
  return null;
}

/* A pending order exactly as the public form would have stored it, then written
   through the state API. Returns the stored quote and the colors involved. */
async function seedPublicOrder(page, buyer) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    const found = findOnePartProduct(state);
    expect(found, "the copy has no one-part product with a color palette and no print text").not.toBeNull();
    const { product, palette } = found;
    /* The form only offers products marked for it; mark the local copy so the
       real builder accepts this one. The stored product is not touched. */
    const shop = JSON.parse(JSON.stringify(state));
    shop.products.find((p) => p.id === product.id).showInOrderForm = true;
    /* The builder prices from the newest rate slot's own copy of the inputs, and
       the copy's slot library carries no palette, so no color would be recorded.
       Without slots it reads the live library, which is the one under test. */
    shop.rateSets = [];
    const colorablePart = (product.parts || []).filter((part) => palette.has(part.materialId));
    const options = palette.get(colorablePart[0].materialId).colors.filter((c) => c.inStock !== false);
    expect(options.length, "need two in-stock colors to change between").toBeGreaterThanOrEqual(2);
    const built = buildPublicOrder(
      {
        name: buyer,
        contact: "09170000000",
        address: "1 Test St, Manila",
        neededBy: manilaToday(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
        deliveryMode: "Courier",
        items: [{
          productId: product.id,
          qty: 3,
          colors: colorablePart.map((part) => ({ partId: part.id, colorId: options[0].id })),
          printTexts: [],
          notes: "",
        }],
      },
      manilaToday(new Date()),
      "q" + Math.random().toString(16).slice(2, 10) + Date.now().toString(16),
      new Date().toISOString(),
      shop,
    );
    expect(built.ok, "the real public order builder refused the line: " + built.message).toBe(true);
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: { ...state, quotes: [...(state.quotes || []), built.quote], baseRevision: revision },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "writing the seeded order failed: " + reply.status()).toBe(true);
    return { id: built.quote.id, buyer, first: options[0], other: options[1], productId: product.id };
  }
  throw new Error("could not seed the order: the revision kept moving");
}

async function storedLine(page, quoteId) {
  const { state } = await readServer(page);
  return (state?.quotes || []).find((q) => q.id === quoteId)?.lines?.[0];
}

/* The stored order as the owner reaches it: the page pulls it, Orders opens it. */
async function openSeeded(page, quoteId) {
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 30_000 });
  await openQuotation(page);
  await expect
    .poll(() => page.evaluate((id) => window.KM.state().quotes.some((q) => q.id === id), quoteId), { timeout: 30_000 })
    .toBe(true);
  await page.evaluate(() => window.KM.setTab("orders"));
  await page.evaluate((id) => window.KM.orders.load(id), quoteId);
  await expect(page.locator("#panel-quotation")).toBeVisible();
  /* A saved quote opens with its lines folded: open the line, then its Colors. */
  await page.locator(`${HOST} .litem-toggle`).first().click();
  await page.locator(`${HOST} .line-colors-toggle`).first().click();
}

const updateButton = (page) =>
  page.locator("#panel-quotation").getByRole("button", { name: /^Update quote$/ });

const draftLine = (page) => page.evaluate(() => window.KM.quotation.current().lines[0]);

test("a one-part pick changes the stored set Production reads, and it is saved", async ({ page }) => {
  await openQuotation(page);
  await ensureTwoColors(page);
  const seeded = await seedPublicOrder(page, uniqueName("onepart"));

  await openSeeded(page, seeded.id);
  const before = await draftLine(page);
  expect(before.colorways, "the seeded line should carry one stored set").toHaveLength(1);
  expect(before.colorways[0].colors[0].colorId).toBe(seeded.first.id);

  await page.locator(`${HOST} .line-color-pick`).first().click();
  await page.locator(`[data-line-color-opt="${seeded.other.id}"]`).click();
  const done = page.locator("#lineColorDone");
  if (await done.isVisible()) await done.click();

  const picked = await draftLine(page);
  expect(picked.colors[0].colorId, "the picker's own copy").toBe(seeded.other.id);
  expect(picked.colorways, "the set is still the one stored set").toHaveLength(1);
  expect(picked.colorways[0].colors[0].colorId, "the set Production reads changes with it").toBe(seeded.other.id);
  expect(picked.colorways[0].colors[0].hex).toBe(seeded.other.hex);
  expect(picked.colorways[0].id, "the set keeps its id").toBe(before.colorways[0].id);

  await updateButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Updated /);
  await expect
    .poll(async () => (await storedLine(page, seeded.id))?.colorways?.[0]?.colors?.[0]?.colorId, { timeout: 20_000 })
    .toBe(seeded.other.id);
  const stored = await storedLine(page, seeded.id);
  expect(stored.colors[0].colorId, "and the line's own copy agrees").toBe(seeded.other.id);
});

test("the Production board shows the color the picker chose, not the buyer's first", async ({ page }) => {
  await openQuotation(page);
  await ensureTwoColors(page);
  const seeded = await seedPublicOrder(page, uniqueName("onepartboard"));

  await openSeeded(page, seeded.id);
  await page.locator(`${HOST} .line-color-pick`).first().click();
  await page.locator(`[data-line-color-opt="${seeded.other.id}"]`).click();
  const done = page.locator("#lineColorDone");
  if (await done.isVisible()) await done.click();
  await updateButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Updated /);

  /* The board, narrowed to this buyer so no other order's colors are read. */
  await page.evaluate(() => window.KM.setTab("production"));
  await expectProductionSection(page);
  const panel = page.locator("[data-production-panel]");
  await page.getByRole("searchbox", { name: "Search production orders" }).fill(seeded.buyer);
  /* The board title-cases the buyer. */
  await expect(panel).toContainText(seeded.buyer, { ignoreCase: true });
  const text = await panel.innerText();
  expect(text, "the board should show the picked color").toContain(seeded.other.name);
  expect(text, "the board still shows the buyer's first color").not.toContain(seeded.first.name);
});

test("clearing the color on a one-part line is seen by the save guard", async ({ page }) => {
  await openQuotation(page);
  await ensureTwoColors(page);
  const seeded = await seedPublicOrder(page, uniqueName("onepartclear"));

  await openSeeded(page, seeded.id);
  await page.locator(`${HOST} .line-color-pick`).first().click();
  await page.locator("#lineColorClear").click();
  const done = page.locator("#lineColorDone");
  if (await done.isVisible()) await done.click();

  await updateButton(page).click();
  await expect(page.locator("#toast")).toContainText("Pick the missing colors first");
  /* A refusal writes nothing: the stored line still has its color. */
  await page.waitForTimeout(1500);
  expect((await storedLine(page, seeded.id)).colorways[0].colors[0].colorId).toBe(seeded.first.id);

  /* And picking again clears the refusal: the guard reads the set the pick wrote. */
  await page.locator(`${HOST} .line-color-pick.is-empty`).first().click();
  await page.locator(`[data-line-color-opt="${seeded.other.id}"]`).click();
  if (await done.isVisible()) await done.click();
  await updateButton(page).click();
  await expect(page.locator("#toast")).toContainText(/^Updated /);
});
