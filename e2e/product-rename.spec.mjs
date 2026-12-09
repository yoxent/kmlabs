/* A catalog rename is a Products edit, but the name it changes is printed on
   three other surfaces: the quotation editor, the buyer paper (HTML + canvas) and
   the Calendar peek. Every one of them used to read the `line.name` a quote
   stored when its product was picked, so a renamed product stayed stale there
   until the quote was saved again.

   The rule now is display-resolve: a line's title comes from `productId` at read
   time (`lineProductLabel` in `lib/shop-model.mjs`), and a product name edit
   repaints the paper and the calendar. Neither of those is visible to a unit
   test — the model test pins the rule and the source test pins the calls, but
   only a browser can show the paper carrying the new words.

   The live read is the point, so this does **not** reload between the rename and
   the assertions. A reload would pass even if the open tab kept the old title,
   which is exactly the complaint: the shop renames a product and the paper in
   front of them still says the old one. The Calendar is therefore read from the
   view model first, while the Products tab is still active — a snapshot rebuilt
   by a product edit is the only thing that can put the new title in a calendar
   that is not on screen — and then from the painted chip after switching, which
   is what a person sees.

   It leaves the copy as it found it: the product is renamed back, and the quote
   it makes is a buyer with a timestamp, like the other specs. */

import {
  test,
  expect,
  addCustomerQuote,
  colorTheLine,
  ensurePalette,
  ensureTwoPartProduct,
  reloadShop,
  expectProductsSection,
  expectProductionSection,
} from "./fixtures.mjs";

/* The shop's own local day, the way `todayISO()` builds it: a Calendar chip has
   to land in the month the board opens on. */
function dayIso(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function storedRecord(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state || {};
}

async function settle(page) {
  await expect
    .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
    .toBe(false);
}

/* The board's own print keys for this quote's one colour set. Taken from the
   painted snapshot rather than rebuilt here, so the schedule entry matches the
   same keys the board ticks — a hand-built key would schedule nothing. */
async function setKeysFor(page, quoteId) {
  return page.evaluate((id) => {
    const snap = window.__kmlabsShop?.getView?.("production");
    const hits = [];
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        n.forEach(walk);
        return;
      }
      if (n.kind === "set-date" && n.quoteId === id) hits.push(n);
      Object.keys(n).forEach((k) => walk(n[k]));
    };
    walk(snap);
    return (hits[0] && hits[0].printKeys) || [];
  }, quoteId);
}

function productionTitle(page, quoteId, iso) {
  return page.evaluate(
    ([id, when]) => {
      const snap = window.__kmlabsShop?.getView?.("calendar");
      const day = (snap?.days || []).find((d) => d.iso === when);
      const event = (day?.events || []).find((e) => e.quoteId === id && e.kind === "production");
      return event?.title || "";
    },
    [quoteId, iso],
  );
}

test("a catalog rename reaches the buyer paper and the calendar without a reload", async ({ page }) => {
  /* The calendar chip this spec reads is a production one, and a production chip
     needs a colour set: a one-part line has none (`colorwaySetsFor` synthesises a
     set only from two or more parts), so a one-part product schedules nothing and
     the test would skip. The CI seed holds exactly one one-part product, so seed
     the two-part one, reload to read it, and quote that product by id. */
  await ensurePalette(page);
  const twoPartId = await ensureTwoPartProduct(page);
  await reloadShop(page);
  /* A reload reads the server again, but the page pulls after it mounts, so a
     single read right after `reloadShop` can still be the state without it. */
  await expect
    .poll(() => page.evaluate((id) => window.KM.state().products.some((p) => p.id === id), twoPartId), {
      timeout: 20_000,
    })
    .toBe(true);
  const product = await page.evaluate(
    (id) => window.KM.state().products.find((p) => p.id === id) || null,
    twoPartId,
  );
  test.skip(!product, "the seeded two-part product never reached the page");
  const oldName = String(product.name || "").trim();
  test.skip(!oldName, "the copy's product has no name to change");

  const stamp = Date.now();
  const newName = `E2E Renamed ${stamp}`;
  const iso = dayIso(0);

  /* --- an order for that product, dated so the board can schedule it ----- */
  await addCustomerQuote(page, { buyer: `E2E Rename ${stamp}` });
  await page.evaluate((pid) => window.KM.quotation.addLine(pid, 1), product.id);
  await colorTheLine(page);
  await settle(page);

  /* The React editor is the one on screen; the vanilla inputs of the same name
     are the hidden surface, and Save is the bridge that presses it for us. */
  /* The heads-up window (three days by default) leaves production no later than
     delivery minus three, so a delivery a day away has no bookable day at all. */
  await page.locator("#qDeliveryDateReact").fill(dayIso(3));
  await page.evaluate(() => window.KM.quotation.save());
  await settle(page);
  const quoteId = await page.evaluate(() => window.KM.quotation.current().id);
  expect(quoteId, "the quote saved and has an id").toMatch(/^q/);

  await page.evaluate(() => window.KM.setTab("production"));
  await expectProductionSection(page);
  const printKeys = await setKeysFor(page, quoteId);
  test.skip(!printKeys.length, "the board painted no colour set for this quote");

  /* The board's own action, the one its date box calls; `KM` is the verification
     surface and has no production namespace. */
  await page.evaluate(
    ([id, keys, date]) => window.__kmlabsShop.production.setSetDate(id, keys, date),
    [quoteId, printKeys, iso],
  );
  await settle(page);
  /* The chip only exists if the schedule entry exists: a refused date toasts and
     writes nothing, and an empty calendar would make the next assertion vacuous. */
  await expect
    .poll(async () => {
      const state = await storedRecord(page);
      const q = (state.quotes || []).find((x) => x.id === quoteId);
      return (q?.production || []).length;
    }, { timeout: 20_000 })
    .toBeGreaterThan(0);

  /* --- the calendar names the old title before the rename ---------------- */
  await page.evaluate(() => window.KM.setTab("calendar"));
  await expect(page.locator("[data-calendar-panel]")).toBeVisible();
  /* Scoped to the peel's panel, and to the production kind.

     The panel: `html[data-calendar-react="1"] #calendarVanillaSurface` only
     hides the vanilla calendar — it stays in the DOM with its own `#calGrid`,
     and the blob keeps painting chips into it. Once it has painted, the same
     quote holds **two** chips with identical attributes on the same day, one in
     each grid, so an unscoped locator counts 2 and fails here (same trap as
     `#pn-<id>` on Products).

     The kind: a quote can carry a delivery chip on the day it is also produced
     (delivery today clears both windows when `soonDays` is 0). */
  const chip = page.locator(
    `[data-calendar-panel] [data-cal-day="${iso}"]`
      + ` [data-cal-quote="${quoteId}"][data-cal-kind="production"]`,
  );
  await expect(chip, "the scheduled set lands on today's chip").toHaveCount(1);
  await expect(chip).toHaveAttribute("title", new RegExp(escapeRe(oldName)));

  /* --- rename in Products ----------------------------------------------- */
  await page.evaluate(() => window.KM.setTab("products"));
  await expectProductsSection(page);
  const header = page.locator(`[data-product-card="${product.id}"] > button`).first();
  if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
  /* The React card and the hidden vanilla row both carry `#pn-<id>`; the panel's
     is the one on screen, so name it by its surface. */
  const nameBox = page.locator(`[data-products-panel] #pn-${product.id}`);
  await expect(nameBox).toBeVisible();
  await nameBox.fill(newName);
  await nameBox.blur();
  await expect
    .poll(async () => (await storedRecord(page)).products?.find((p) => p.id === product.id)?.name, {
      timeout: 20_000,
    })
    .toBe(newName);

  /* --- the open tab already shows it ------------------------------------ */
  /* Still on Products: the paper is the blob's own DOM, repainted by the rename.
     Reading it here is what makes "live" mean live — switching tabs rebuilds the
     quotation view and would hide a rename that painted nothing. */
  await expect(page.locator("#qPreview"), "the paper repaints with the new title").toContainText(newName);
  await expect(page.locator("#qPreview"), "and drops the old one").not.toContainText(oldName);

  /* The calendar is not on screen either, so a snapshot that still says the old
     title is a calendar that would show it the moment it is opened. */
  const live = await productionTitle(page, quoteId, iso);
  expect(live, "the calendar view rebuilt with the new title").toContain(newName);
  expect(live).not.toContain(oldName);

  /* And the painted chip, once the shop looks at it. */
  await page.evaluate(() => window.KM.setTab("calendar"));
  await expect(chip).toHaveAttribute("title", new RegExp(escapeRe(newName)));

  /* --- leave the copy as it was found ----------------------------------- */
  await page.evaluate(() => window.KM.setTab("products"));
  await expectProductsSection(page);
  const backBox = page.locator(`[data-products-panel] #pn-${product.id}`);
  const reopened = page.locator(`[data-product-card="${product.id}"] > button`).first();
  if ((await reopened.getAttribute("aria-expanded")) !== "true") await reopened.click();
  await backBox.fill(oldName);
  await backBox.blur();
  await expect
    .poll(async () => (await storedRecord(page)).products?.find((p) => p.id === product.id)?.name, {
      timeout: 20_000,
    })
    .toBe(oldName);
});

function escapeRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
