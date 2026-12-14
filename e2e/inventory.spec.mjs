/* Inventory: weight on hand for each spool color, end to end.

   The unit tests (tests/domain-inventory.test.mjs, view-inventory, hard-c-inventory,
   the stock-hook tests) pin each rule on its own. What they cannot see is the whole
   path in a real page: the sidebar, the Receive sheet, a real tick on the Production
   board taking weight off, a reload proving the server kept it, and the History
   ledger telling the same story. That is this file.

   One test walks the path in order, because every step reads what the one before wrote:
     1. Receive 1,000 g of one spool color through the sheet; the sheet starts at the
        spool's net weight from Materials; the row reads "1,000 g" and "In stock".
     2. Tick that color set on the Production board; the server holds one `consume`
        of exactly the grams the model gives (rounded), and Inventory, after a
        reload, reads 1,000 minus that. The tick's own time is stored with it
        (`printsAt`) and is still on the record after that reload — the stamp the
        ledger audit reads.
     3. Typing in the low-weight box changes nothing; pressing Set does (the weight
        equal to the limit reads Low: the limit is inclusive).
     4. Untick; the weight comes back and the ledger holds a `reverse`.
     5. Count the spool on the scale, typed as a sum (900-20, with stray letters
        dropped as typed); the preview names the change, and the row reads 880 g.
     6. History, reached through the sidebar, lists the four movements newest first
        with the right signs, and the Kind filter narrows them.
     7. A second order is colored with a library color that was never received, so
        its tick can take no weight. Overview's not-deducted fold counts it; expand
        lists the order and color; the server holds a `skip` and no `consume`.
        Dismiss clears the fold without a consume (tick stays). A third order on the
        same colour, then Receive + Deduct, takes the grams and clears the fold.

   The order is seeded the way one-part-color-sync.spec.mjs does it: the real
   `buildPublicOrder` in Node, written through the state API with `baseRevision`,
   so the stored set has exactly the fields a real order gives it.

   Run it on a throwaway copy, never on :3999 or the live shop. The argument is a
   file name from `e2e/`, not a path — the runner matches `inventory` or
   `inventory.spec.mjs`, and a path is refused as "no spec named":
     npm run e2e -- 4010 inventory
   Red looks like: a weight that did not move after the tick (the stock hook is not
   wired), a weight that moved by a different amount (grams or rounding changed), a
   status that flipped while typing (the threshold applies on input), a ledger
   with a missing or mis-signed row, a not-deducted count with no row under it (the
   snapshot's `notDeductedRows` is not reaching the panel), a row that names the
   wrong order or piece (the print key or the quote lookup), a count that stays
   after the untick (the `unskip` is not paired), or a tick with no `printsAt` stamp
   after the reload / a stamp naming a key the record does not tick (the save's
   normalizer drops the field, and the audit goes blind exactly where it should
   speak). */

import {
  test,
  expect,
  ensurePalette,
  expectInventorySection,
  expectProductionSection,
} from "./fixtures.mjs";
import { buildPublicOrder, manilaToday } from "../lib/public-order.mjs";
import { measurementBasis, productionPieceShare } from "../lib/shop-model.mjs";

const QTY = 3;
const RECEIVED = 1000;

const uniqueName = (word) =>
  `E${word} ` + Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");

const readServer = async (page) => {
  const reply = await page.request.get("/api/state");
  return reply.json();
};

const grams = (n) => `${Math.abs(n).toLocaleString("en-US")} g`;

/* A product with exactly one part that can take a color and no print text, whose
   QTY pieces weigh between 1 g and 700 g, so 1,000 g received leaves more than the
   250 g default limit. Found from the copy rather than named. The weight is the
   model's own per-piece figure (a batch part is shared across the batch).
   `onlyProductId` makes the second order reuse the product the first one used: the
   skip case needs a color on the spool that product's part is made from, and two
   independent searches could pick different products if the copy changes. */
function findProduct(state, onlyProductId) {
  const palette = new Map(
    (state.inputs.filaments || []).filter((f) => (f.colors || []).length).map((f) => [f.id, f]),
  );
  for (const p of state.products || []) {
    if (onlyProductId && p.id !== onlyProductId) continue;
    const reqs = (p.materialRequirements || []).filter((r) => palette.has(r.materialId));
    const hasText = (p.parts || []).some((part) => part.isPrintText === true);
    if (reqs.length !== 1 || hasText) continue;
    const req = reqs[0];
    const share = productionPieceShare(p);
    const base = Math.max(0, Number(req.grams) || 0);
    const perPiece = measurementBasis(req) === "per_batch" && share > 0 ? base / share : base;
    const used = Math.round(perPiece * QTY);
    const spool = palette.get(req.materialId);
    const color = (spool.colors || []).find((c) => c.inStock !== false);
    if (used >= 1 && used <= 700 && color) return { product: p, palette, spool, color, used };
  }
  return null;
}

async function seedOrder(page, buyer, opts = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    const found = findProduct(state, opts.productId);
    expect(
      found,
      "the copy has no one-part product with a palette, no print text and a 1-700 g use for 3 pieces",
    ).not.toBeNull();
    const { product, palette, spool, color: foundColor, used } = found;
    /* `opts.colorId` strains the line with a color the deduct rule has never seen:
       the skip case is the pair, not the product. */
    const color = opts.colorId ? { id: opts.colorId, name: opts.colorName || "" } : foundColor;
    const shop = JSON.parse(JSON.stringify(state));
    shop.products.find((p) => p.id === product.id).showInOrderForm = true;
    shop.rateSets = [];
    const colorablePart = (product.parts || []).filter((part) => palette.has(part.materialId));
    const built = buildPublicOrder(
      {
        name: buyer,
        contact: "09170000000",
        address: "1 Test St, Manila",
        neededBy: manilaToday(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
        deliveryMode: "Courier",
        items: [{
          productId: product.id,
          qty: QTY,
          colors: colorablePart.map((part) => ({ partId: part.id, colorId: color.id })),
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
    return { id: built.quote.id, buyer, spool, color, used, productId: product.id };
  }
  throw new Error("could not seed the order: the revision kept moving");
}

/* One more library color on this spool, never received, added through the app's own
   Add color dialog. Receive is the only thing that tracks a (spool, color) pair, so a
   color created here and never received is the sure way to make a tick that cannot
   deduct — without depending on which colors the seed happened to carry.

   No tab switch: `materials.openColor` is a blob action on the dialog, which lives at
   the top of the page outside every panel, and reads the spool from client state. The
   shipped specs call it from whatever tab is open (see one-part-color-sync.spec.mjs),
   so the Materials tab does not have to be mounted for this. */
async function addUnreceivedColor(page, spoolId) {
  const name = uniqueName("skip");
  await page.evaluate((id) => window.__kmlabsShop.materials.openColor(id, "", null), spoolId);
  await page.locator("#colorName").fill(name);
  await page.locator("#colorHex").fill("#2b8a3e");
  await page.locator("#colorSave").click();
  let id = "";
  await expect
    .poll(
      async () => {
        const { state } = await readServer(page);
        const fil = (state?.inputs?.filaments || []).find((f) => f.id === spoolId);
        /* Pickable, which is what the public order builder will demand: the dialog
           defaults a new color to in stock. */
        const color = ((fil && fil.colors) || []).find((c) => c.name === name && c.inStock !== false);
        id = color ? color.id : "";
        return !!id;
      },
      { timeout: 20_000, message: "the new color never reached the server as a pickable one" },
    )
    .toBe(true);
  return { id, name };
}

/* The sidebar, as the owner uses it. The parent opens Stock (and the submenu);
   a second press on an open parent only folds it, so the child is pressed when it
   is already showing. */
async function goInventory(page, view) {
  const title = view === "history" ? "History" : "Stock";
  /* By role inside the sidebar: the parent is a collapsible trigger rendering the
     menu button, so its data-slot is not the menu button's. */
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  const sub = sidebar.getByRole("button", { name: title, exact: true });
  if (!(await sub.isVisible())) {
    await sidebar.getByRole("button", { name: "Inventory", exact: true }).click();
  }
  if (view === "history" || !(await page.locator("[data-inventory-panel]").isVisible())) await sub.click();
  await expectInventorySection(page, view);
}

const rowFor = (page, seeded) =>
  page.locator("[data-inventory-row]").filter({
    has: page.getByRole("button", { name: `Adjust ${seeded.color.name} ${seeded.spool.name}`, exact: true }),
  });

/* Open the not-deducted fold only when it is collapsed. A leftover open flag from a
   prior clear would make a blind click close it instead. */
async function expandNotDeducted(page) {
  const toggle = page.locator("[data-inventory-not-deducted-toggle]");
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) === "true") return;
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/* Narrow the board to this buyer, make sure every order shows (a ticked set is
   scheduled, so Waiting would drop it), and give back the one set checkbox. */
async function productionCheck(page, seeded) {
  await page.evaluate(() => window.KM.setTab("production"));
  await expectProductionSection(page);
  const panel = page.locator("[data-production-panel]");
  await panel.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search production orders" }).fill(seeded.buyer);
  await expect(panel).toContainText(seeded.buyer, { ignoreCase: true });
  return panel.getByRole("checkbox", { name: "Mark color set complete" });
}

const movementsFor = async (page, seeded) => {
  const { state } = await readServer(page);
  return (state?.inventory?.movements || []).filter(
    (m) => m.materialId === seeded.spool.id && m.colorId === seeded.color.id,
  );
};

test("receive, tick, count and the ledger agree, and the server keeps them", async ({ page }) => {
  await ensurePalette(page);
  /* The copy's palette can read back empty on the server after a fresh page's
     first write (see ensurePalette); the order is built from the server's copy. */
  await expect
    .poll(async () => ((await readServer(page)).state?.inputs?.filaments || []).some((f) => (f.colors || []).length), {
      timeout: 30_000,
      message: "the palette never reached the server",
    })
    .toBe(true);
  const seeded = await seedOrder(page, uniqueName("inventory"));
  const left = RECEIVED - seeded.used;
  expect(left, "the setup should leave more than the default limit").toBeGreaterThan(250);

  /* 1. Receive. */
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 30_000 });
  await goInventory(page, "overview");
  await expect(page.locator("#invWarnGrams")).toHaveValue("250");
  await expect(page.getByRole("button", { name: "Set", exact: true })).toBeDisabled();
  await expect(rowFor(page, seeded), "nothing is counted before a Receive").toHaveCount(0);

  /* Scoped: the Products panel has its own Add buttons in the page. */
  await page
    .locator("[data-inventory-panel]")
    .getByRole("button", { name: "Add", exact: true })
    .click();
  const sheet = page.getByRole("dialog", { name: "Add weight" });
  await expect(sheet).toBeVisible();
  await sheet.locator("#invReceiveSpool").selectOption(seeded.spool.id);
  await sheet.locator("#invReceiveColor").selectOption(seeded.color.id);
  await expect(
    sheet.locator("#invReceiveGrams"),
    "the sheet starts at the spool's net weight from Materials",
  ).toHaveValue(String(Math.round(Number(seeded.spool.netGrams) || 1000)));
  await sheet.locator("#invReceiveGrams").fill(String(RECEIVED));
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet).toBeHidden();

  const row = rowFor(page, seeded);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(grams(RECEIVED));
  await expect(row).toContainText("In stock");
  await expect(
    page.locator("[data-inventory-not-deducted]"),
    "nothing has been ticked yet, so nothing is undeducted",
  ).toHaveCount(0);

  /* 2. A tick on the Production board takes weight off, and the server keeps it. */
  const check = await productionCheck(page, seeded);
  await check.check();
  await expect
    .poll(async () => (await movementsFor(page, seeded)).filter((m) => m.kind === "consume").map((m) => m.deltaGrams), {
      timeout: 20_000,
      message: "the tick never reached the server as a consume of the model's grams",
    })
    .toEqual([-seeded.used]);

  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 30_000 });
  await goInventory(page, "overview");
  await expect(rowFor(page, seeded)).toContainText(grams(left));

  /* 2b. The tick's own time survived a real save and a reload. The audit's stamp
     rule rests on this: if `printsAt` were dropped by the normalizer or by the
     save's diff, every tick would read as pre-feature and the audit would go quiet
     where it should speak. Both halves are asserted — the stamp covers exactly the
     keys the record ticks, and it is the write's ISO time. */
  const { state: afterTick } = await readServer(page);
  const tickedQuote = (afterTick.quotes || []).find((q) => q.id === seeded.id);
  const tickedKeys = (tickedQuote?.completedPrints || []);
  const stamps = tickedQuote?.printsAt || {};
  expect(tickedKeys.length, "the tick should still be on the record").toBe(1);
  expect(Object.keys(stamps), "the stamp names exactly the key the record ticks").toEqual(tickedKeys);
  expect(stamps[tickedKeys[0]], "a stamp is the write's own ISO time").toMatch(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  );

  /* 3. Typing changes nothing; Set does. */
  await page.locator("#invWarnGrams").fill(String(left));
  await expect(page.getByRole("button", { name: "Set", exact: true })).toBeEnabled();
  await expect(rowFor(page, seeded), "typing alone must not move the limit").toContainText("In stock");
  expect(await page.evaluate(() => window.__kmlabsShop.getView("inventory").overview.warnGrams)).toBe(250);
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(rowFor(page, seeded), "a weight equal to the limit is Low").toContainText("Low");
  await expect(page.getByRole("button", { name: "Set", exact: true })).toBeDisabled();

  /* 4. Untick puts it back. */
  const again = await productionCheck(page, seeded);
  await expect(again).toBeChecked();
  await again.uncheck();
  await expect
    .poll(async () => (await movementsFor(page, seeded)).filter((m) => m.kind === "reverse").map((m) => m.deltaGrams), {
      timeout: 20_000,
      message: "the untick never reached the server as a reverse",
    })
    .toEqual([seeded.used]);
  /* The untick's save deletes the stamp as well: a stamp left behind would let the
     audit believe an unticked key was ticked, and it would never clear. */
  const afterUntick = (await readServer(page)).state.quotes.find((q) => q.id === seeded.id);
  /* Asserted first, so a vanished order cannot make the empty-stamp check pass by
     reading an absent record as "no stamps". */
  expect(afterUntick, "the seeded order should still be on the server after the untick").toBeTruthy();
  expect(afterUntick.printsAt || {}, "an untick takes its stamp with it").toEqual({});
  await goInventory(page, "overview");
  await expect(rowFor(page, seeded)).toContainText(grams(RECEIVED));

  /* 5. A count sets the weight to what the scale says. */
  const counted = 880;
  await page.getByRole("button", { name: `Adjust ${seeded.color.name} ${seeded.spool.name}`, exact: true }).click();
  const input = page.getByLabel("Weight on the scale (g)");
  /* The box takes digits, + and - only (the letters here are dropped as typed) and
     the sum is the count: 900-20 is 880. */
  await input.fill("9a0b0-2c0");
  await expect(input).toHaveValue("900-20");
  await expect(page.getByText(`-${RECEIVED - counted} g · new weight ${grams(counted)}`)).toBeVisible();
  await page.getByRole("button", { name: "Save count", exact: true }).click();
  await expect(rowFor(page, seeded)).toContainText(grams(counted));
  await expect
    .poll(async () => (await movementsFor(page, seeded)).filter((m) => m.kind === "adjust").map((m) => m.deltaGrams), {
      timeout: 20_000,
    })
    .toEqual([counted - RECEIVED]);

  /* 6. The ledger, through the sidebar. */
  await goInventory(page, "history");
  const rows = page.locator("[data-inventory-history-row]");
  await expect(rows).toHaveCount(4);
  expect(
    await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-inventory-history-row"))),
    "newest first",
  ).toEqual(["adjust", "reverse", "consume", "receive"]);
  await expect(rows.nth(0)).toContainText("Count");
  await expect(rows.nth(0)).toContainText(`-${RECEIVED - counted} g`);
  await expect(rows.nth(1)).toContainText("Restored");
  await expect(rows.nth(1)).toContainText(`+${grams(seeded.used)}`);
  await expect(rows.nth(2)).toContainText("Used");
  await expect(rows.nth(2)).toContainText(`-${grams(seeded.used)}`);
  await expect(rows.nth(2), "a tick names its order").toContainText(seeded.buyer, { ignoreCase: true });
  await expect(rows.nth(3)).toContainText("Receive");
  await expect(rows.nth(3)).toContainText(`+${grams(RECEIVED)}`);

  await page.locator("#invHistKind").selectOption("consume");
  await expect(rows).toHaveCount(1);
  await expect(page.locator("[data-inventory-history-count]")).toHaveText("1 of 4 movements");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(rows).toHaveCount(4);

  /* Back to Stock through the sidebar: the weight is the counted one. */
  await goInventory(page, "overview");
  await expect(rowFor(page, seeded)).toContainText(grams(counted));

  /* 7. A tick whose color was never received: fold + Dismiss, then Deduct after Receive. */
  const spare = await addUnreceivedColor(page, seeded.spool.id);
  const skippedOrder = await seedOrder(page, uniqueName("skip"), {
    colorId: spare.id,
    colorName: spare.name,
    productId: seeded.productId,
  });
  const skipCheck = await productionCheck(page, skippedOrder);
  await skipCheck.check();
  await expect
    .poll(
      async () => {
        const { state } = await readServer(page);
        const skipped = state?.inventory?.skipped || [];
        const consumed = (state?.inventory?.movements || []).filter(
          (m) => m.kind === "consume" && m.quoteId === skippedOrder.id,
        );
        return {
          skips: skipped.filter((s) => s.indexOf("skip:" + skippedOrder.id + ":") === 0).length,
          consumes: consumed.length,
        };
      },
      { timeout: 20_000, message: "the tick never reached the server as a skip with no weight taken" },
    )
    .toEqual({ skips: 1, consumes: 0 });

  await goInventory(page, "overview");
  const block = page.locator("[data-inventory-not-deducted]");
  await expect(block).toContainText("1 piece not deducted");
  await expect(page.locator("[data-inventory-not-deducted-row]"), "fold starts collapsed").toHaveCount(0);
  await expandNotDeducted(page);
  const undeducted = page.locator("[data-inventory-not-deducted-row]");
  await expect(undeducted, "the count has exactly one row behind it").toHaveCount(1);
  await expect(undeducted.first(), "the row names the order").toContainText(skippedOrder.buyer, {
    ignoreCase: true,
  });
  await expect(undeducted.first(), "the row names the piece's color").toContainText(spare.name, {
    ignoreCase: true,
  });

  /* Dismiss: clears the fold without a consume; the Production tick stays. */
  await undeducted.first().locator("[data-inventory-dismiss]").click();
  const dismissConfirm = page.locator("#confirmCard");
  await expect(dismissConfirm).toBeVisible();
  await dismissConfirm.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect
    .poll(
      async () => {
        const { state } = await readServer(page);
        const skipped = state?.inventory?.skipped || [];
        return {
          skips: skipped.filter((s) => s.indexOf("skip:" + skippedOrder.id + ":") === 0).length,
          unskips: skipped.filter((s) => s.indexOf("unskip:" + skippedOrder.id + ":") === 0).length,
          consumes: (state?.inventory?.movements || []).filter(
            (m) => m.kind === "consume" && m.quoteId === skippedOrder.id,
          ).length,
          stillTicked: ((state?.quotes || []).find((q) => q.id === skippedOrder.id)?.completedPrints || []).length,
        };
      },
      { timeout: 20_000, message: "Dismiss never wrote the unskip (or took weight / unticked)" },
    )
    .toEqual({ skips: 1, unskips: 1, consumes: 0, stillTicked: 1 });
  await expect(block, "Dismiss clears the fold").toHaveCount(0);
  expect(
    await movementsFor(page, { spool: seeded.spool, color: spare }),
    "Dismiss writes no movement",
  ).toEqual([]);

  /* Deduct: another skip on the same colour, Receive, then Deduct takes the grams. */
  const deductOrder = await seedOrder(page, uniqueName("deduct"), {
    colorId: spare.id,
    colorName: spare.name,
    productId: seeded.productId,
  });
  const deductCheck = await productionCheck(page, deductOrder);
  await deductCheck.check();
  await expect
    .poll(
      async () => {
        const { state } = await readServer(page);
        return (state?.inventory?.skipped || []).filter(
          (s) => s.indexOf("skip:" + deductOrder.id + ":") === 0,
        ).length;
      },
      { timeout: 20_000, message: "the second skip never reached the server" },
    )
    .toBe(1);

  await goInventory(page, "overview");
  await page
    .locator("[data-inventory-panel]")
    .getByRole("button", { name: "Add", exact: true })
    .click();
  const sheet2 = page.getByRole("dialog", { name: "Add weight" });
  await sheet2.locator("#invReceiveSpool").selectOption(seeded.spool.id);
  await sheet2.locator("#invReceiveColor").selectOption(spare.id);
  await sheet2.locator("#invReceiveGrams").fill(String(RECEIVED));
  await sheet2.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet2).toBeHidden();

  await expect(block).toContainText("1 piece not deducted");
  await expandNotDeducted(page);
  const deductRow = page.locator("[data-inventory-not-deducted-row]");
  await expect(deductRow).toHaveCount(1);
  await expect(deductRow.locator("[data-inventory-deduct]")).toBeEnabled();
  await deductRow.locator("[data-inventory-deduct]").click();
  const deductConfirm = page.locator("#confirmCard");
  await expect(deductConfirm).toBeVisible();
  await deductConfirm.getByRole("button", { name: "Deduct", exact: true }).click();
  await expect
    .poll(
      async () => {
        const { state } = await readServer(page);
        const moves = (state?.inventory?.movements || []).filter(
          (m) => m.kind === "consume" && m.quoteId === deductOrder.id,
        );
        const skipped = state?.inventory?.skipped || [];
        return {
          consumes: moves.map((m) => m.deltaGrams),
          unskips: skipped.filter((s) => s.indexOf("unskip:" + deductOrder.id + ":") === 0).length,
          notDeducted: skipped.filter((s) => s.indexOf("skip:" + deductOrder.id + ":") === 0).length
            - skipped.filter((s) => s.indexOf("unskip:" + deductOrder.id + ":") === 0).length,
        };
      },
      { timeout: 20_000, message: "Deduct never wrote consume + unskip" },
    )
    .toEqual({ consumes: [-deductOrder.used], unskips: 1, notDeducted: 0 });
  await expect(block, "Deduct clears the fold").toHaveCount(0);
  await expect(rowFor(page, { spool: seeded.spool, color: spare })).toContainText(
    grams(RECEIVED - deductOrder.used),
  );
});
