import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyStatusProgression, deriveRates } from "../lib/shop-model.mjs";
import { createUi } from "../lib/presentation-state.mjs";
import { ordersView } from "../lib/view-orders.mjs";

const PLA = { id: "pla", name: "PLA", pricePerKg: 1000, density: 1.24 };
const rates = deriveRates({ filaments: [PLA] });

function baseOpts(overrides) {
  return {
    findProduct: () => null,
    rates,
    todayYm: "2025-12",
    lineColorParts: () => [],
    ...overrides,
  };
}

function openQuote(id, buyer) {
  return {
    id,
    buyer: buyer || "Buyer",
    number: "KM00001",
    date: "2025-12-01",
    lines: [{ qty: 1, unitPrice: 100, productId: "", production: "" }],
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
  };
}

function completedQuote(id, buyer) {
  return {
    ...openQuote(id, buyer),
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    productionStatus: "Done",
  };
}

test("view-orders exports only ordersView", async () => {
  const src = await readFile(new URL("../lib/view-orders.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["ordersView"]);
});

test("view-orders documents intentional local helper copies", async () => {
  const src = await readFile(new URL("../lib/view-orders.mjs", import.meta.url), "utf8");
  assert.match(src, /keep aligned/i);
  assert.match(src, /function isCompleted\(/);
});

test("view-orders takes socials from quotation-social", async () => {
  const src = await readFile(new URL("../lib/view-orders.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/quotation-social\.mjs"/);
  assert.doesNotMatch(src, /SOCIAL_PLATFORMS/);
  assert.doesNotMatch(src, /function quoteSocialList\(/);
  assert.match(src, /quoteSocialList\(q, \{ blankWhenEmpty: false \}\)/);
});

test("empty book → empty.kind none and no rows", () => {
  const ui = createUi();
  const snap = ordersView({ quotes: [], current: null, inputs: { filaments: [PLA] } }, ui, baseOpts());
  assert.equal(snap.empty?.kind, "none");
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.summary.count, 0);
  assert.equal(snap.month, null);
  assert.equal(snap.mode, "quotes");
});

test("one open quote → one row, summary labels, empty null", () => {
  const ui = createUi();
  const q = openQuote("q1", "Ada");
  const snap = ordersView({ quotes: [q], current: null, inputs: { filaments: [PLA] } }, ui, baseOpts());
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.empty, null);
  assert.equal(snap.summary.count, 1);
  assert.equal(snap.summary.totalLabel, "₱100.00");
  assert.equal(snap.rows[0].buyer, "Ada");
  assert.equal(snap.rows[0].settled, false);
});

test("hide completed filters settled rows and counts hidden", () => {
  const ui = createUi();
  ui.custShowCompleted = false;
  const snap = ordersView(
    { quotes: [openQuote("q-open"), completedQuote("q-done", "Done buyer")], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].id, "q-open");
  assert.equal(snap.hiddenCompletedCount, 1);
});

test("search miss with only completed match → hidden-match empty state", () => {
  const ui = createUi();
  ui.custSearch = "done buyer";
  ui.custShowCompleted = false;
  const snap = ordersView(
    { quotes: [openQuote("q-open", "Other"), completedQuote("q-done", "Done buyer")], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.empty?.kind, "hidden-match");
  assert.equal(snap.empty?.hiddenMatch, 1);
  assert.equal(snap.empty?.cta, "show-completed");
});

test("month book with DP-paid stamps → options and selectedKey", () => {
  const ui = createUi();
  const line = { qty: 1, unitPrice: 50, productId: "", production: "" };
  const withDp = {
    id: "q-dp",
    buyer: "Month",
    lines: [line],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-11-15"),
  };
  ui.custDpMonthKey = "2025-11";
  const snap = ordersView(
    { quotes: [withDp], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts({ todayYm: "2025-12" }),
  );
  assert.ok(snap.month);
  assert.ok(snap.month.options.length > 0);
  assert.equal(snap.month.selectedKey, "2025-11");
  assert.equal(snap.month.count, 1);
});

function customerQuote(id, buyer, extra) {
  return { ...openQuote(id, buyer), ...extra };
}

test("the directory lists one row per customer and leaves the test quote out", () => {
  const ui = createUi();
  const snap = ordersView(
    {
      quotes: [
        customerQuote("q-name", "Ada Lovelace", { contact: "09171234567" }),
        customerQuote("q-id", "Ada L.", { customerId: "c-11111111" }),
        customerQuote("q-test", "Xent Testing", { isTest: true, number: "KT00001" }),
      ],
      current: null,
      inputs: { filaments: [PLA] },
    },
    ui,
    baseOpts(),
  );
  assert.equal(snap.mode, "quotes");
  assert.equal(snap.customers.rows.length, 2);
  assert.equal(snap.customers.empty, null);
  const byId = snap.customers.rows.find((r) => r.customerId === "c-11111111");
  assert.equal(byId.name, "Ada L.");
  assert.equal(byId.quoteCount, 1);
  assert.equal(byId.valueLabel, "\u20b1100.00");
  assert.equal(byId.lastQuoteLabel, "1 Dec 2025");
  const byName = snap.customers.rows.find((r) => r.customerId === "");
  assert.equal(byName.name, "Ada Lovelace");
  assert.equal(byName.contactLabel, "09171234567");
  assert.equal(byName.addressLabel, "\u2014");
  assert.ok(snap.customers.rows.every((r) => r.name !== "Xent Testing"));
  /* Read-only at the model too: a directory row carries no quote id, so the
     panel has nothing to hand Load or Delete. */
  assert.ok(snap.customers.rows.every((r) => !("id" in r)));
});

test("two quotes under one id are one directory row, and their value adds up", () => {
  const ui = createUi();
  const snap = ordersView(
    {
      quotes: [
        customerQuote("q1", "Kristelle", { customerId: "c-22222222" }),
        customerQuote("q2", "KRISTELLE SUMBILON", { customerId: "c-22222222", date: "2025-12-04" }),
      ],
      current: null,
      inputs: { filaments: [PLA] },
    },
    ui,
    baseOpts(),
  );
  assert.equal(snap.customers.rows.length, 1);
  assert.equal(snap.customers.rows[0].quoteCount, 2);
  assert.equal(snap.customers.rows[0].valueLabel, "\u20b1200.00");
  assert.equal(snap.customers.rows[0].lastQuoteLabel, "4 Dec 2025");
});

test("a blank buyer still gets its own row rather than merging", () => {
  const ui = createUi();
  const snap = ordersView(
    { quotes: [{ ...openQuote("q-blank"), buyer: "" }], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.customers.rows.length, 1);
  assert.equal(snap.customers.rows[0].name, "\u2014");
});

test("customer search reads the name, the number and a handle, and explains a miss", () => {
  const ui = createUi();
  const quotes = [
    customerQuote("q-ada", "Ada Lovelace", { contact: "09171234567" }),
    customerQuote("q-lance", "Lance", { socials: [{ platform: "Instagram", handle: "lance.makes" }] }),
  ];
  const state = { quotes, current: null, inputs: { filaments: [PLA] } };

  ui.custSearch = "ADA";
  assert.deepEqual(ordersView(state, ui, baseOpts()).customers.rows.map((r) => r.name), ["Ada Lovelace"]);

  ui.custSearch = "0917";
  assert.deepEqual(ordersView(state, ui, baseOpts()).customers.rows.map((r) => r.name), ["Ada Lovelace"]);

  ui.custSearch = "lance.makes";
  assert.deepEqual(ordersView(state, ui, baseOpts()).customers.rows.map((r) => r.name), ["Lance"]);

  ui.custSearch = "nobody";
  const miss = ordersView(state, ui, baseOpts());
  assert.equal(miss.customers.rows.length, 0);
  assert.equal(miss.customers.empty.kind, "no-match");
  assert.equal(miss.customers.empty.search, "nobody");
  assert.equal(miss.toolbar.search, "nobody");
  assert.equal("toolbar" in miss.customers, false);
});

test("an empty book has no customers to show", () => {
  const ui = createUi();
  const snap = ordersView({ quotes: [], current: null, inputs: { filaments: [PLA] } }, ui, baseOpts());
  assert.equal(snap.customers.rows.length, 0);
  assert.equal(snap.customers.empty.kind, "none");
});

test("the directory ignores Show completed, so a settled-only customer still has a row", () => {
  const ui = createUi();
  ui.custShowCompleted = false;
  const state = { quotes: [completedQuote("q-done", "Closed Customer")], current: null, inputs: { filaments: [PLA] } };
  const snap = ordersView(state, ui, baseOpts());

  /* The quote list is workflow and hides the settled order; the directory is a
     book of buyers, so the same book still names them. */
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.hiddenCompletedCount, 1);
  assert.equal(snap.customers.rows.length, 1);
  assert.equal(snap.customers.rows[0].name, "Closed Customer");
  assert.equal(snap.customers.rows[0].quoteCount, 1);
  assert.equal(snap.customers.rows[0].valueLabel, "\u20b1100.00");

  /* The filter is a quote-list control only: flipping it moves the quote row and
     leaves the directory exactly as it was. */
  ui.custShowCompleted = true;
  const shown = ordersView(state, ui, baseOpts());
  assert.equal(shown.rows.length, 1);
  assert.deepEqual(
    shown.customers.rows.map((r) => r.name),
    snap.customers.rows.map((r) => r.name),
  );
});

test("the snapshot reports the mode the shop picked", () => {
  const ui = createUi();
  const state = { quotes: [openQuote("q1", "Ada")], current: null, inputs: { filaments: [PLA] } };
  ui.custMode = "customers";
  assert.equal(ordersView(state, ui, baseOpts()).mode, "customers");
  ui.custMode = "nonsense";
  assert.equal(ordersView(state, ui, baseOpts()).mode, "quotes");
});

test("a directory row opens that buyer's quotes by its grouping key", () => {
  const ui = createUi();
  const quotes = [
    customerQuote("q-id-1", "Ada Lovelace", { customerId: "c-33333333", savedAt: "2025-12-01T00:00:00Z" }),
    customerQuote("q-id-2", "ADA LOVELACE", {
      customerId: "c-33333333",
      date: "2025-12-02",
      savedAt: "2025-12-02T00:00:00Z",
    }),
    /* No id: the same spelling groups under the name key and stays a second
       directory row until the shop files it, which is why the id filter must not
       pull this quote in. */
    customerQuote("q-name", "Ada Lovelace"),
    customerQuote("q-lance-1", "Lance"),
    customerQuote("q-lance-2", "  LANCE "),
  ];
  const state = { quotes, current: null, inputs: { filaments: [PLA] } };

  /* Filed row: the id key. */
  ui.custKey = "c-33333333";
  const byId = ordersView(state, ui, baseOpts());
  assert.deepEqual(byId.rows.map((r) => r.id), ["q-id-1", "q-id-2"]);
  assert.deepEqual(byId.customerFilter, { key: "c-33333333", name: "ADA LOVELACE", isName: false });
  /* The directory itself is not filtered by the row that opened it. */
  assert.equal(byId.customers.rows.length, 3);

  /* Name row: case and spacing reach one key, so one click shows both quotes. */
  ui.custKey = "name:lance";
  const byName = ordersView(state, ui, baseOpts());
  assert.deepEqual(byName.rows.map((r) => r.id).sort(), ["q-lance-1", "q-lance-2"]);
  assert.equal(byName.customerFilter.isName, true);
  assert.equal(byName.customerFilter.name, "LANCE");

  /* The search still narrows inside the filter, and the filter still explains
     the empty list rather than vanishing with it. */
  ui.custSearch = "nobody";
  const miss = ordersView(state, ui, baseOpts());
  assert.equal(miss.rows.length, 0);
  assert.equal(miss.customerFilter.key, "name:lance");
  ui.custSearch = "";

  /* A finished order under another customer, matching the same search, is not
     offered as this customer's way back: the offer counts only what the filter
     can show. */
  ui.custKey = "name:lance";
  ui.custSearch = "ada";
  const scoped = ordersView(
    {
      quotes: [customerQuote("q-lance-3", "Lance"), completedQuote("q-ada-done", "Ada Lovelace")],
      current: null,
      inputs: { filaments: [PLA] },
    },
    ui,
    baseOpts(),
  );
  assert.equal(scoped.rows.length, 0);
  assert.equal(scoped.empty.kind, "no-match");
  ui.custSearch = "";

  /* A stale key (its quote was deleted) filters nothing instead of emptying the
     book behind a filter nobody can see. */
  ui.custKey = "c-deadbeef";
  const stale = ordersView(state, ui, baseOpts());
  assert.equal(stale.customerFilter, null);
  assert.equal(stale.rows.length, 5);
});

test("view-orders takes its status tone from status-tone", async () => {
  const src = await readFile(new URL("../lib/view-orders.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/status-tone\.mjs"/);
  assert.doesNotMatch(src, /function statusTone\(/);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-orders.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
  assert.doesNotMatch(src, /\bgetElementById\b/);
});

test("a test quote never enters the Orders book totals", () => {
  const ui = createUi();
  const practice = {
    ...openQuote("q-practice", "Xent Testing"),
    number: "KT00001",
    isTest: true,
    lines: [{ qty: 1, unitPrice: 2079060, productId: "", production: "" }],
  };
  const snap = ordersView(
    { quotes: [openQuote("q-real", "Ada"), practice], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.summary.count, 1);
  assert.equal(snap.summary.totalLabel, "\u20b1100.00");
  assert.equal(snap.summary.costLabel, "\u20b10.00");
  assert.equal(snap.month.count, 1);
  assert.equal(snap.month.valueLabel, "\u20b1100.00");
  assert.equal(snap.month.profitLabel, "\u20b1100.00");
  const testRow = snap.rows.find((row) => row.id === "q-practice");
  assert.ok(testRow, "the practice quote is still listed as a row");
  assert.equal(testRow.isTest, true);
  assert.equal(testRow.totalLabel, "\u20b12,079,060.00");
});

/* The row is a view of the quotes under it, so the list it opens must be the same
   set: the directory never counted a test quote, and a list opened from a row
   claiming one quote cannot show two. */
test("a filtered list never shows a test quote the directory row did not count", () => {
  const ui = createUi();
  const quotes = [
    customerQuote("q-real", "Ada Lovelace", { customerId: "c-44444444" }),
    customerQuote("q-practice", "Ada Lovelace", {
      customerId: "c-44444444",
      isTest: true,
      number: "KT00001",
    }),
  ];
  const state = { quotes, current: null, inputs: { filaments: [PLA] } };

  ui.custKey = "c-44444444";
  const snap = ordersView(state, ui, baseOpts());
  assert.deepEqual(snap.rows.map((r) => r.id), ["q-real"]);
  assert.equal(snap.customerFilter.key, "c-44444444");
  assert.equal(snap.customers.rows[0].quoteCount, 1);

  /* The book's own list still lists it: the exclusion belongs to the filter. */
  ui.custKey = "";
  assert.deepEqual(ordersView(state, ui, baseOpts()).rows.map((r) => r.id).sort(), ["q-practice", "q-real"]);
});

/* A filtered list's empty state is a way back into that list, so its count is the
   customer's finished orders — another buyer's finished order cannot be revealed
   by pressing Show completed, and the old number proved it by emptying the table
   again. */
test("a filtered no-match counts only that customer's finished orders", () => {
  const ui = createUi();
  const quotes = [
    customerQuote("q-lance", "Lance", { customerId: "c-55555555" }),
    /* `extra` is spread last, so this id is the one the quote carries. */
    { ...completedQuote("q-lance-done", "Lance"), customerId: "c-55555555" },
    completedQuote("q-ada-done", "Ada Lovelace"),
    completedQuote("q-ada-done-2", "Ada Lovelace"),
  ];
  const state = { quotes, current: null, inputs: { filaments: [PLA] } };

  ui.custKey = "c-55555555";
  ui.custShowCompleted = false;
  ui.custSearch = "zzz";
  const miss = ordersView(state, ui, baseOpts());
  assert.equal(miss.rows.length, 0);
  assert.equal(miss.empty.kind, "no-match");
  assert.equal(miss.empty.hiddenCount, 1, "the one finished order under this customer");
  assert.equal(miss.hiddenCompletedCount, 1);

  /* The whole book still counts every finished order, as before the filter. */
  ui.custKey = "";
  assert.equal(ordersView(state, ui, baseOpts()).hiddenCompletedCount, 3);

  /* "Clear it to see all N" is a promise about what clearing the search shows,
     so N is the filtered list's size: the whole book's four would still leave
     three rows missing. Show completed keeps the promise branch off by keeping
     hiddenCount at zero. */
  ui.custKey = "c-55555555";
  ui.custShowCompleted = true;
  assert.equal(ordersView(state, ui, baseOpts()).empty.totalQuotes, 2, "this customer's open and finished rows");
  ui.custKey = "";
  assert.equal(ordersView(state, ui, baseOpts()).empty.totalQuotes, 4);
  ui.custShowCompleted = false;

  /* The other direction: a search that only finds a finished order under the
     filter's customer is a hidden match, and it counts that customer's alone. */
  ui.custKey = "name:ada lovelace";
  ui.custSearch = "ada";
  const hidden = ordersView(state, ui, baseOpts());
  assert.equal(hidden.rows.length, 0);
  assert.equal(hidden.empty.kind, "hidden-match");
  assert.equal(hidden.empty.hiddenMatch, 2);
});
