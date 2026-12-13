/* Opening the shop for a test.

   The access gate is in the way on every fresh browser profile, and the numbers on
   the Customers tab arrive from the server after the first paint. Both of those
   were the source of wrong measurements when done ad hoc — once the panel was
   still hidden and every card measured (0,0), which looks exactly like perfect
   alignment. So unlocking and waiting for real figures happen in one place, and a
   test cannot accidentally measure a page that has not loaded. */

import { test as base, expect } from "@playwright/test";
import { isOwnServerLoss, serverGoneError, serverIsGone } from "./port.mjs";

const CODE = process.env.KMLABS_TEST_CODE || "test";

/* A navigation that cannot connect is not a product failure: Playwright called the
   run's server ready, and then it stopped. The bare `net::ERR_CONNECTION_REFUSED`
   names neither, so every `goto` on this page asks the port once and, when nothing
   answers it, says the run's own server went away and where to read why. */
function translateRefusal(page, baseURL) {
  const port = Number(new URL(baseURL).port);
  const goto = page.goto.bind(page);
  page.goto = async (url, options) => {
    try {
      return await goto(url, options);
    } catch (error) {
      throw (await serverGoneError(error, port)) || error;
    }
  };
  return port;
}

/* A peel flag is set by a client effect once the shell mounts and the section's
   chunk has compiled. On a cold dev server that is a compile, not a product
   failure: the default 5s expired once mid-run while the same helper passed for
   the spec that ran two tests later. A panel that never mounts still fails, only
   later than a cold start does. */
const PEEL_WAIT = { timeout: 20_000 };

/* A small subset of the app's own verification surface, declared here so the tests
   read in the shop's vocabulary rather than in DOM selectors. */
export const test = base.extend({
  page: async ({ page, baseURL }, use, testInfo) => {
    const port = translateRefusal(page, baseURL);
    const errors = [];
    const missing = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (msg) => {
      /* A 404 for a resource is reported here as "Failed to load resource", which
         does not name the URL. The response listener below keeps the URL so a
         failure says what is actually missing. */
      if (msg.type() === "error" && !/Failed to load resource/i.test(msg.text())) {
        errors.push(msg.text());
      }
    });
    page.on("response", (r) => {
      if (r.status() >= 400) missing.push(`${r.status()} ${r.url()}`);
    });

    /* Unlock the way the app does: the code goes in a header the session route
       accepts, so no form has to be typed into and the cookie lands on this
       browser's context. */
    await page.goto("/");
    /* 60 s, not the 10 s action default: the copy rebuilds from the working tree
       while the suite runs, and the first request behind a rebuild waits for the
       compile. A 10 s budget failed a working server and painted the public form
       in tests that had nothing to do with login. */
    let unlock;
    try {
      unlock = await page.request.post(`${baseURL}/api/session`, {
        timeout: 60_000,
        headers: { "x-kmlabs-code": CODE, "content-type": "application/json" },
        data: { trust: false },
      });
    } catch (error) {
      /* The server can also be gone before the unlock, and that refusal deserves
         the same sentence as a navigation's. */
      throw (await serverGoneError(error, port)) || error;
    }
    if (!unlock.ok()) {
      throw new Error(
        `could not unlock the shop with code "${CODE}" (HTTP ${unlock.status()}). `
        + "Pass the real one with KMLABS_TEST_CODE.",
      );
    }

    await page.goto("/");
    /* `KM` appearing is the real "the shop is running" signal: the script mounts
       after the markup paints, and until it does, every panel is hidden and every
       rect is zero. */
    await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 30_000 });

    await use(page);

    /* A test that silently swallowed a page error is not evidence of anything, so
       this fails the test that caused it rather than the next one.

       Two expected statuses are excluded, both with a reason rather than because
       they were noisy:

       - `401` on `/api/state/stamp` is the app asking for the revision before it
         knows whether it is unlocked. That is the gate working.
       - `409` on `/api/state/write` is optimistic concurrency: another write moved
         the revision, and the app re-fetches, merges, and retries once. A test that
         mutates the record will see this happen and it is the mechanism working,
         not a failure. */
    const BENIGN = [
      /^401 .*\/api\/state\/stamp$/,
      /^409 .*\/api\/state\/write$/,
    ];
    const unexpected = missing.filter((m) => !BENIGN.some((re) => re.test(m)));
    /* One death, one failure. When the run's own server stops, the page hears it
       first: its HMR socket to this port closes, and that refusal arrives here as
       a console error. A navigation that could not connect has already failed the
       test with the sentence naming the server, so a second assertion for the same
       death only hides the first. So an error that names this port is dropped —
       but only once the port answers nothing, and only that error: every other
       console error still fails, while the shop is up and while it is gone. */
    const gone = await serverIsGone(port);
    const lostServer = gone ? errors.filter((text) => isOwnServerLoss(text, port)) : [];
    const kept = gone ? errors.filter((text) => !isOwnServerLoss(text, port)) : errors;
    expect(kept, `the page logged errors:\n${kept.join("\n")}`).toEqual([]);
    expect(unexpected, `requests failed:\n${unexpected.join("\n")}`).toEqual([]);
    /* A test that passed said nothing else about the death, so the death is said
       here, once. A test that already failed keeps its one failure. */
    if (lostServer.length && testInfo.status === "passed") {
      throw new Error(
        `the run's own server on :${port} went away during this test (${lostServer[0]}). `
        + "Read the [WebServer] lines in this run's output: they say why it stopped.",
      );
    }
  },
});

/** Materials hard-C: vanilla `#panel-materials` surface may stay hidden; React peel is the UI. */
export async function expectMaterialsSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "materials");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/materials");
  await expect(page.locator("html")).toHaveAttribute("data-materials-react", "1", PEEL_WAIT);
  await expect(page.locator("[data-materials-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search materials" })).toBeVisible();
}

/** Orders hard-C: vanilla `#panel-orders` surface may stay hidden; React peel is the UI. */
export async function expectOrdersSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "orders");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/orders");
  await expect(page.locator("html")).toHaveAttribute("data-orders-react", "1", PEEL_WAIT);
  await expect(page.locator("[data-orders-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search orders" })).toBeVisible();
}

/** Products hard-C: vanilla `#panel-products` surface may stay hidden; React peel is the UI. */
export async function expectProductsSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "products");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/products");
  await expect(page.locator("html")).toHaveAttribute("data-products-react", "1", PEEL_WAIT);
  await expect(page.locator("[data-products-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search products" })).toBeVisible();
}

/** Calculator hard-C: vanilla `#panel-calculator` surface may stay hidden; React peel is the UI. */
export async function expectCalculatorSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "calculator");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/calculator");
  await expect(page.locator("html")).toHaveAttribute("data-calculator-react", "1", PEEL_WAIT);
  await expect(page.locator("[data-calculator-panel]")).toBeVisible();
  /* The panel cards fold through one control each; the Machine fold is always painted. */
  await expect(
    page.getByRole("button", { name: /^(Collapse|Expand) Machine$/ }),
  ).toBeVisible();
}

/** Production hard-C: vanilla `#panel-production` surface may stay hidden; React peel is the UI. */
export async function expectProductionSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "production");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/production");
  await expect(page.locator("html")).toHaveAttribute("data-production-react", "1", PEEL_WAIT);
  await expect(page.locator("[data-production-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search production orders" })).toBeVisible();
}

/** Customers hard-C: the vanilla `#panel-customers` surface stays hidden; the React peel is the UI. */
export async function expectCustomersSection(page) {
  await expect(page.locator("body")).toHaveAttribute("data-tab", "customers");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/customers");
  await expect(page.locator("html")).toHaveAttribute("data-customers-react", "1", PEEL_WAIT);
  await expect(page.locator("[data-customers-panel]")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search customers" })).toBeVisible();
}

/* The sidebar nests Customers → All Customers / Add Customer, so the section is
   reached the way a person reaches it: a parent that does not open its children,
   or a child with no path of its own, fails here. */
export async function showCustomers(page) {
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  const parent = sidebar.getByRole("button", { name: "Customers", exact: true });
  const addChild = sidebar.getByRole("button", { name: "Add Customer", exact: true });
  await parent.click();
  await expectCustomersSection(page);
  /* The parent is a collapsible trigger: pressing it while its children are
     already shown closes them, so a second call in one test — or a page that
     reloaded while Customers was the active section — would leave Add Customer
     unreachable. Press it again, the way a person would. */
  if (!(await addChild.isVisible().catch(() => false))) {
    await parent.click();
    await expect(addChild).toBeVisible();
  }
}

/* The screen, settled: `showCustomers` plus the wait for the first pull, for the
   specs that read the directory rows.

   The pull is not part of reaching the screen, so a mint does not pay for it:
   `addCustomerQuote` uses `showCustomers`. Paid per mint, this wait is what ate
   two specs' 60 s budget — quote-color-guard mints five quotes, and five 20 s
   settles can never fit beside the test's own work. A timeout inside a poll has
   its own bound, so the run reported no failed assertion, only the clock. */
export async function openCustomers(page) {
  await showCustomers(page);
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const status = window.KM.sync.status();
          const snap = window.__kmlabsShop?.getView?.("customers");
          return !!(status.lastSyncAt && !status.error && snap && snap.rows);
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
}

/** Inventory is nested like the Calculator: `/inventory` (Stock) and `/inventory/history`. */
export async function expectInventorySection(page, view = "overview") {
  const history = view === "history";
  await expect(page.locator("body")).toHaveAttribute("data-tab", "inventory");
  await expect.poll(() => new URL(page.url()).pathname).toBe(history ? "/inventory/history" : "/inventory");
  await expect(page.locator("html")).toHaveAttribute("data-inventory-react", "1");
  await expect(page.locator(history ? "[data-inventory-history-panel]" : "[data-inventory-panel]")).toBeVisible();
}

/* Open a tab and wait until the figures on it came from the server.

   The peso figure cannot be the signal. A book with no costed quotes reads
   ₱0.00 and always will, so "wait for not ₱0.00" hangs on exactly the record
   the suite seeds in CI — it is a real figure, not a slow page. A completed
   pull is the fact that matters: the panel painted a record adopted from the
   server rather than the client's own starter state, whatever the money says. */
export async function openOrders(page) {
  await page.evaluate(() => window.KM.setTab("orders"));
  await expectOrdersSection(page);
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const status = window.KM.sync.status();
          const snap = window.__kmlabsShop?.getView?.("orders");
          return !!(status.lastSyncAt && !status.error && snap && snap.summary);
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
}

export async function openQuotation(page) {
  /* The shop can land on the public order form when its boot probe found no
     session, and `KM.setTab` then does nothing at all: the failure used to arrive
     as a hidden panel, which names neither. Say which surface is on screen, and
     wait as long as the other section helpers do for the shell to arrive. */
  await expect(
    page.locator("#appRoot"),
    "the shop did not open: the page is on the public order form",
  ).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.KM.setTab("quotation"));
  await expect(page.locator("#panel-quotation")).toBeVisible({ timeout: 20_000 });
}

/* Gives the draft that is already open its line; a quote with nothing on it is
   not saveable. Used after Customers → Add Customer, which opens a quote with the
   buyer already filled in — the only way a quote gets a buyer now.

   The line is colored too: Save and Update refuse a line whose part can take a
   color and has none (the color guard), and the seed's spool has one. The pick
   commits, so this waits for that write to land; a spec that holds the next
   write would otherwise catch the pick instead of the save it means to refuse.
   Returns false when the copy has no products, so a test skips rather than trying
   to save an empty quote. */
export async function addLineAndColor(page) {
  const added = await page.evaluate(() => {
    const products = window.KM.state().products;
    if (!products.length) return false;
    window.KM.quotation.addLine(products[0].id, 1);
    return (window.KM.quotation.current().lines || []).length > 0;
  });
  if (!added) return false;
  await colorTheLine(page);
  await expect
    .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), {
      timeout: 20_000,
      message: "the color pick's write never landed",
    })
    .toBe(false);
  return true;
}

/* The Customers menu's Add Customer form: a customer is created there and
   nowhere else. It starts a fresh quote with the buyer filled in and the id
   filed, so the caller lands in Quotation with a draft that only needs its line
   (`addLineAndColor`). Returns the id the form minted. */
export async function addCustomerQuote(page, { buyer, contact = "", address = "" }) {
  /* No pull wait: the mint writes locally, and the assertions after it are the
     checks. Its directory is not read here. */
  await showCustomers(page);
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "Add Customer", exact: true })
    .click();
  await expect(page.locator("[data-add-customer-panel]")).toBeVisible();
  await page.locator("#addCustomerBuyer").fill(buyer);
  if (contact) await page.locator("#addCustomerContact").fill(contact);
  if (address) await page.locator("#addCustomerAddress").fill(address);
  await page.getByRole("button", { name: "Add customer and start a quote" }).click();
  /* The form asks before replacing a draft that has unsaved work; a page that
     just loaded has none, but a spec may have left one open. */
  if (await page.locator("#confirmOverlay").isVisible()) {
    await page.locator("#confirmOk").click();
    await expect(page.locator("#confirmOverlay")).toBeHidden();
  }
  await expect(page.locator("body")).toHaveAttribute("data-tab", "quotation");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/quotation");
  /* The Buyer card names the row it is filed under; the id is read out of the
     draft, because the picker is a list of names rather than a value box. */
  await expect(page.locator("[data-customer-picked]")).toContainText(buyer);
  await expect
    .poll(() => page.evaluate(() => window.KM.quotation.current().customerId))
    .toMatch(/^c-[0-9a-f]{8}$/);
  return page.evaluate(() => window.KM.quotation.current().customerId);
}

/* Files the open draft under one row of the Buyer card's customer list. The list
   is a dropdown, so the search box is pressed first, the way a person opens it. */
export async function pickCustomerRow(page, key) {
  await page.locator("#qCustomerSearchReact").click();
  await page.locator(`[data-customer-pick="${key}"]`).click();
  await expect(page.locator("#qCustomerList")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().customerId)).toBe(key);
}

/* Opens the Buyer card's customer list (focus opens it) and returns it. */
export async function openCustomerList(page) {
  await page.locator("#qCustomerSearchReact").click();
  await expect(page.locator("#qCustomerList")).toBeVisible();
  return page.locator("#qCustomerList");
}

/* Picks a color for every empty part on the draft's line through the real
   Colors modal, the way a person does before the button will save. A line with
   nothing to color has no Colors fold, and a spool with no palette has nothing to
   pick, so both fall straight through. */
export async function colorTheLine(page) {
  const host = "#quotationReactHost";
  const toggle = page.locator(`${host} .line-colors-toggle`).first();
  if (!(await toggle.count())) return;
  const empty = page.locator(`${host} .line-color-pick.is-empty`);
  if (!(await empty.count())) {
    await toggle.click();
    /* The fold paints after the click; counting at once would see no pick. */
    await empty.first().waitFor({ state: "attached", timeout: 3_000 }).catch(() => {});
  }
  const overlay = page.locator("#lineColorOverlay");
  const enabledOptions = page.locator("#lineColorOpts .line-color-opt:not([disabled])");
  const done = page.locator("#lineColorDone");
  /* What each pass saw, so a modal left open says why instead of timing out on a
     later click that it happens to cover. */
  const trail = [];
  /* A pick whose material has no color to offer (no palette, or every color out
     of stock) is closed and left empty, the way the guard leaves it: it asks
     nothing of a part that cannot take a color. `skipped` is how many sit at the
     front of the empty picks, so the next pass opens the one after them. */
  let skipped = 0;
  /* A line has at most a few parts; the bound only stops a stuck loop. */
  for (let i = 0; i < 8 && (await empty.count()) > skipped; i++) {
    await empty.nth(skipped).click();
    /* The options are painted before the overlay is shown, so a visible overlay
       is the signal that they are there: reading them right after the click found
       none and left the modal open. */
    await expect(overlay, "the Colors modal opens when a pick is pressed").toBeVisible();
    const offered = await enabledOptions.count();
    trail.push(`pass ${i}: ${await empty.count()} empty, ${skipped} skipped, ${offered} pickable`);
    if (!offered) {
      await done.click();
      await expect(overlay).toBeHidden();
      skipped += 1;
      continue;
    }
    await enabledOptions.first().click();
    /* Choosing closes the modal; the Close button is only for one that stayed. */
    if (await overlay.isVisible()) await done.click();
    await expect(overlay).toBeHidden();
  }
  if (await overlay.isVisible()) {
    const toast = ((await page.locator("#toast").textContent().catch(() => "")) || "").trim();
    const line = await page.evaluate(() => {
      const l = (window.KM.quotation.current().lines || [])[0] || {};
      return { colors: l.colors || [], colorways: (l.colorways || []).length };
    });
    throw new Error(
      "colorTheLine left the Colors modal open. " + trail.join(" | ")
        + ` | still empty: ${await empty.count()} | toast: ${JSON.stringify(toast)}`
        + ` | line: ${JSON.stringify(line)}`,
    );
  }
}

/* A reload that waits for the shop to mount again.

   The wait is the point. A read taken between `reload()` and the script mounting
   sees the markup before any panel is painted, and a test that then asserts an
   empty table is asserting the gap, not the record. `KM` appearing is the same
   "it is running" signal the page fixture waits for on the first load. */
export async function reloadShop(page) {
  await page.reload();
  await page.waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, {
    timeout: 30_000,
  });
}

/* The stored quote for a buyer, read raw from the server rather than from the
   model. Buyer names carry a timestamp so a test can find the one record it just
   made in a copy that already holds quotes. */
export async function storedQuoteByBuyer(page, buyer) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return (state?.quotes || []).find((q) => q.buyer === buyer) || null;
}

/* Hold the next full-state write so it arrives at a moved revision: a rival
   write commits at the revision the page read, then the held write goes through
   and the page takes its own 409 path. The rival's status is returned rather
   than asserted in here — a throw inside a route handler is an unhandled route
   error, not a test failure. Release it when the conflict is over. */
export async function holdNextWrite(page, { holdMs = 0, rival = null, edit = null } = {}) {
  let committed = false;
  let status = 0;
  await page.route("**/api/state/write", async (route) => {
    if (committed) return route.continue();
    committed = true;
    /* `rival` is the request context the other write goes out on — a second
       device's, when the test has one, so its cookie and revision are its own. */
    const other = rival || page.request;
    const current = await other.get("/api/state").then((reply) => reply.json());
    const body = edit ? edit(current.state) : current.state;
    const wrote = await other.post("/api/state/write", {
      data: { ...body, baseRevision: current.revision },
    });
    status = wrote.status();
    /* A hold is for a test that has to move focus (or type) while the write
       is on the wire; without one the refusal lands as soon as it can. */
    if (holdMs) await page.waitForTimeout(holdMs);
    return route.continue();
  });
  return {
    status: () => status,
    release: () => page.unroute("**/api/state/write"),
  };
}
/* A copy with no two-part product (the CI seed holds one one-part product) gets
   one: the first one-part product with a palette, cloned with a second part. It
   is added through the state API with `baseRevision` and retried on a 409, the way
   the inventory spec seeds its order. A copy that already has a two-part product
   with a palette is left exactly as it is, so a real shop copy is never padded.

   A one-part line has no colour set at all (`colorwaySetsFor` synthesises one only
   from two or more parts), and a quote with no set has no print keys, no
   `set-date` node on the Production board and so no production chip on the
   Calendar. A spec that needs to schedule work therefore needs two parts.

   Returns that product's id, so the caller can quote the product it seeded rather
   than whichever one happens to be first. */
export async function ensureTwoPartProduct(page) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const reply = await page.request.get("/api/state");
    const { state, revision } = await reply.json();
    const withPalette = new Set(
      (state.inputs?.filaments || []).filter((f) => (f.colors || []).length).map((f) => f.id),
    );
    const colorable = (p) => (p.materialRequirements || []).filter((r) => withPalette.has(r.materialId));
    const products = state.products || [];
    const existing = products.find((p) => colorable(p).length === 2);
    if (existing) return existing.id;
    /* Any product with a palette will do: the clone writes its own two parts and
       two requirements below, so a suite that has already edited the catalogue
       (no product left with exactly one part) still gets its two-part product. */
    const template = products.find((p) => colorable(p).length >= 1);
    expect(
      template,
      "no product with a palette to build a two-part one from: " +
        JSON.stringify({
          filaments: (state.inputs?.filaments || []).map((f) => `${f.id}:${(f.colors || []).length}`),
          products: products.map((p) => `${p.id}:${(p.materialRequirements || []).length}`),
        }),
    ).toBeTruthy();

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
    return clone.id;
  }
  throw new Error("could not add the two-part product: the revision kept moving");
}

/* Setup for a seed whose spool has no colors. A spec that depends on a color
   palette existing (the quote color guard only fires for a part with something to
   pick) makes sure the spool has one through the app's own Add color dialog, and
   that both the server and this page hold it. A healthy copy is left alone.

   It used to also paper over a bug: a fresh page's first write replaced the stored
   library and the seed's PLA could read back with no colors. That is fixed (the
   conflict retry keeps rows it never read; docs/bugs/2026-12-06-filament-library-
   overwrite.md), and the specs pass without this on a healthy copy. */
export async function ensurePalette(page) {
  const hasColors = (inputs) => (inputs?.filaments || []).some((f) => (f.colors || []).length);
  await expect
    .poll(async () => {
      const reply = await page.request.get("/api/state");
      const { state } = await reply.json();
      const onPage = await page.evaluate(
        () => (window.KM.state().inputs.filaments || []).some((f) => (f.colors || []).length),
      );
      if (hasColors(state?.inputs) && onPage) return true;
      /* The server has it and the page does not: the page is about to pull it. */
      if (hasColors(state?.inputs)) return false;
      /* The Add color dialog, the way a person adds one. */
      const filId = state?.inputs?.filaments?.[0]?.id;
      await page.evaluate((id) => window.__kmlabsShop.materials.openColor(id, "", null), filId);
      await page.locator("#colorName").fill("E2e Black");
      await page.locator("#colorHex").fill("#111111");
      await page.locator("#colorSave").click();
      /* The write is debounced; polling again before it lands adds a second color. */
      await page.waitForTimeout(2500);
      return false;
    }, { timeout: 30_000, message: "the spool never kept a palette on the server" })
    .toBe(true);
}

/* A second browser context, unlocked on its own cookie: two devices on one book.
   Its own context is what makes it a device rather than another request from this
   page, and the unlock is the same header the page fixture uses. */
export async function openSecondDevice(browser, baseURL) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const unlock = await page.request.post("/api/session", {
    timeout: 60_000,
    headers: { "x-kmlabs-code": CODE, "content-type": "application/json" },
    data: { trust: false },
  });
  if (!unlock.ok()) {
    throw new Error(`could not unlock the second device with code "${CODE}" (HTTP ${unlock.status()})`);
  }
  return { context, page };
}

export { expect };
