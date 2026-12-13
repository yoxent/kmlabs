import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyStatusProgression, deriveRates } from "../lib/shop-model.mjs";
import { createUi } from "../lib/presentation-state.mjs";
import { ordersView } from "../lib/view-orders.mjs";
import { customersView } from "../lib/view-customers.mjs";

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

/* The hide reads the stored paid word, so a delivered order whose ledger fell
   short is still closed: Show completed is what finds it, and its payments box is
   where the ledger is settled. */
test("a delivered order with a short ledger is closed by its stored word", () => {
  const short = {
    ...completedQuote("q-short", "Short buyer"),
    lines: [{ qty: 2, unitPrice: 500, productId: "", production: "" }],
    payments: [{ id: "p1", amount: 500, date: "2025-12-01" }],
  };
  const world = { quotes: [short], current: null, inputs: { filaments: [PLA] } };
  const ui = createUi();
  ui.custShowCompleted = false;
  const hidden = ordersView(world, ui, baseOpts());
  assert.deepEqual(hidden.rows.map((r) => r.id), []);
  assert.equal(hidden.hiddenCompletedCount, 1);
  ui.custShowCompleted = true;
  const shown = ordersView(world, ui, baseOpts());
  assert.equal(shown.rows[0].settled, true, "and it wears the settled seal");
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

test("a filed buyer's closed order opens with the customer it was filed under", () => {
  const ui = createUi();
  const filedState = {
    quotes: [completedQuote("q-closed", "Lance"), openQuote("q-open", "Lance")],
    current: null,
    inputs: { filaments: [PLA] },
    customerAliases: { "name:lance": "c-66666666" },
  };
  filedState.quotes[1].customerId = "c-66666666";

  /* One directory row now, so the only filter key a click can set is the id. */
  assert.equal(customersView(filedState, ui).rows.length, 1);
  ui.custKey = "c-66666666";
  ui.custShowCompleted = true;
  const snap = ordersView(filedState, ui, baseOpts());
  assert.equal(snap.customerFilter.key, "c-66666666");
  assert.deepEqual(snap.rows.map((r) => r.id).sort(), ["q-closed", "q-open"]);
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
  assert.equal(customersView(state, ui).rows[0].quoteCount, 1);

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

/* The Orders list says a quote was billed without opening Invoices, and a void
   takes the mark back. Both the row and the Quotation editor read
   `invoiceNumberForQuote`, so the two surfaces cannot disagree. */
test("an orders row carries the live INV number, and loses it on a void", () => {
  const ui = createUi();
  const state = {
    quotes: [openQuote("q-billed", "Ada")],
    current: null,
    inputs: { filaments: [PLA] },
    invoices: [{ id: "inv-1", number: "INV00007", quoteId: "q-billed" }],
    voidedInvoices: [],
  };
  assert.equal(ordersView(state, ui, baseOpts()).rows[0].invoiceNumber, "INV00007");
  assert.equal(
    ordersView({ ...state, voidedInvoices: [{ id: "inv-1", at: "2026-12-10" }] }, ui, baseOpts())
      .rows[0].invoiceNumber,
    "",
    "a voided bill does not mark the row as billed",
  );
  assert.equal(ordersView({ ...state, invoices: [] }, ui, baseOpts()).rows[0].invoiceNumber, "");
});

/* A delivered record whose stored paid word is not Fully Paid is not completed,
   so it shows as an open order with no ✓ and wears the chip, or finished work
   reads as still to do. A stored Fully Paid closes the row, short ledger or not. */
test("a delivered row without the paid word says delivered", () => {
  const ui = createUi();
  ui.custShowCompleted = true;
  const state = { quotes: [], current: null, inputs: { filaments: [PLA] } };
  const dp = { ...completedQuote("q-dp", "Ada"), payStatus: "DP paid" };
  const dpRow = ordersView({ ...state, quotes: [dp] }, ui, baseOpts()).rows[0];
  assert.equal(dpRow.settled, false, "the stored word is not the paid one, so the row is open");
  assert.equal(dpRow.deliveredOpen, true, "and it says delivered");
  const short = {
    ...completedQuote("q-short", "Ada"),
    payments: [{ id: "p1", amount: 10, date: "2025-12-01" }],
  };
  const shortRow = ordersView({ ...state, quotes: [short] }, ui, baseOpts()).rows[0];
  assert.equal(shortRow.settled, true, "the stored word closes the row, though the ledger is short");
  assert.equal(shortRow.deliveredOpen, false, "a completed row wears the seal, not a chip");
  const open = ordersView({ ...state, quotes: [openQuote("q-open", "Ada")] }, ui, baseOpts()).rows[0];
  assert.equal(open.deliveredOpen, false, "an undelivered row is not marked");
});

test("the Orders panel paints the delivered mark", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /row\.deliveredOpen/);
  assert.match(panel, /data-order-delivered/);
  /* The tags are one unbreakable run inside a wrapping row: Test and Delivered
     never split, and the pair drops under the name only when the cell cannot
     hold it beside the name. */
  assert.match(panel, /flex flex-wrap items-baseline gap-x-1\.5 gap-y-1/);
  assert.match(panel, /inline-flex items-center gap-1 whitespace-nowrap/);
  /* The column's width is what makes the run work: with every cell free to
     shrink, a short name's tag dropped to the next line anyway. It is stated
     once, on the column, not again on each body cell. */
  assert.match(panel, /className: "min-w-\[11\.5rem\] text-left"/);
  assert.equal(
    panel.split("min-w-[11.5rem]").length - 1,
    1,
    "the Buyer width is stated once",
  );
  /* Amber, not the Delivery column's green: a second green word reads as a
     second status. */
  assert.match(panel, /bg-amber-500\/15 text-amber-800 dark:text-amber-400/);
  assert.doesNotMatch(panel, /bg-emerald-500\/15 px-1\.5/, "the tag no longer copies the status green");
});

test("a closed row reads the stored paid word, an open row the ledger's", () => {
  /* An open row shows the ledger's word, so a stored Fully Paid over a short
     ledger cannot claim money the ledger lacks. A closed row shows the stored
     word, the copy its lock and its paper read, so the row cannot say DP paid
     beside a record that is finished and locked. */
  const ui = createUi();
  ui.custShowCompleted = true;
  const state = { current: null, inputs: { filaments: [PLA] } };
  const pay = (snap) => snap.rows[0].statuses.find((s) => s.track === "payment").label;

  const q = openQuote("q1", "Ada");
  q.payStatus = "Fully Paid";
  q.payments = [{ id: "p1", amount: 60, date: "2025-12-01" }];
  assert.equal(
    pay(ordersView({ ...state, quotes: [q] }, ui, baseOpts())),
    "DP paid",
    "a short ledger is not Fully Paid on an open row",
  );

  q.payments = q.payments.concat([{ id: "p2", amount: 40, date: "2025-12-02" }]);
  assert.equal(
    pay(ordersView({ ...state, quotes: [q] }, ui, baseOpts())),
    "Fully Paid",
    "a covered paper says Fully Paid",
  );

  const closed = {
    ...completedQuote("q-closed", "Ada"),
    payStatus: "Paid",
    payments: [{ id: "p3", amount: 60, date: "2025-12-01" }],
  };
  const closedSnap = ordersView({ ...state, quotes: [closed] }, ui, baseOpts());
  assert.equal(closedSnap.rows[0].settled, true, "the stored word closes the row");
  assert.equal(
    pay(closedSnap),
    "Fully Paid",
    "a closed row keeps its stored word, however short the ledger",
  );
});

/* The no-peel table paints the same four pills from its own quote records, so
   its payment cell is the one that could drift: it used to print the stored word,
   which reads Fully Paid on an open order whose ledger is short while the panel
   reads DP paid. It takes the word from the snapshot painted just before it. */
test("the no-peel Orders table paints its payment pill from the snapshot", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("function renderOrders()");
  assert.ok(start > 0, "the blob still paints the Orders table");
  const end = html.indexOf("\n  function ", start + 20);
  const body = html.slice(start, end > start ? end : undefined);
  assert.match(body, /shopViews\.orders/, "the table reads the snapshot it just built");
  assert.match(body, /payWords\[q\.id\]/, "and takes each row's payment word from it");
  assert.match(body, /customerStatusPill\(q, "payment", payWord, "st-pay", "pay"\)/);
  assert.doesNotMatch(
    body,
    /customerStatusPill\(q, "payment", q\.payStatus/,
    "the stored word no longer paints the pill on its own",
  );
});

/* A 1280 window holds 985px of panel for a table that needed 1067: the Delivery
   date is the column that went, and it waits for `2xl`. The cells keep their 10px
   and the Buyer column its 11.5rem, so the fit is not bought by packing them. */
test("the Orders table fits a 1280 window: the delivery date waits for 2xl", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /key: "deliveryDate",[\s\S]{0,160}className: "hidden 2xl:table-cell"/);
  assert.match(panel, /hidden px-2\.5 py-2 2xl:table-cell">\{row\.deliveryDateLabel\}/);
  /* A border's 1px on each side is 2px the columns' minimum cannot spare, so the
     frame must be a ring: read the scroll box's own class list. */
  const tableAt = panel.indexOf('<table className="w-full min-w-[44rem]');
  assert.ok(tableAt > 0, "the panel paints the table");
  /* Found by its class, not by the class list's first word: the box also carries
     `min-w-0`, so the flex column cannot size to the table's 44rem minimum. */
  const frame = [
    ...panel.slice(0, tableAt).matchAll(/<div className="([^"]*overflow-x-auto[^"]*)"/g),
  ].pop();
  assert.ok(frame, "the table sits in a scroll box");
  const frameClass = frame[1].split(/\s+/);
  assert.ok(
    frameClass.includes("ring-1") && frameClass.includes("ring-border"),
    "a ring draws the frame and costs no width",
  );
  assert.ok(!frameClass.includes("border"), "and no border takes the table's width");
  /* A body cell must go when its header goes. The Quote date cell waited for `lg`
     while its header waited for `xl`, so a 1024 window showed the date under no
     heading and pushed every value one column off its header. */
  assert.match(panel, /hidden px-2\.5 py-2 xl:table-cell">\{row\.quoteDateLabel\}/);
});

test("the Orders panel paints the billed number under the quote number", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /data-order-billed=\{row\.invoiceNumber\}/);
  assert.match(panel, /Billed \{row\.invoiceNumber\}/);
});

/* The fallback table has to mark what the panel marks: the same 184px Buyer
   column, the tags as one nowrap run, and the Delivered chip on an order that is
   out but not paid up. Without the chip, finished work read as still to do there. */
test("the no-peel Orders table marks a delivered order whose ledger is short", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /table\.cust \.buyer\{[^}]*min-width:11\.5rem\}/, "the Buyer column is the panel's 184px");
  assert.match(html, /table\.cust \.buyer-tags\{[^}]*white-space:nowrap/, "the tags never split");
  assert.match(html, /table\.cust \.buyer-run\{[^}]*flex-wrap:wrap/, "and they drop under a long name together");

  const start = html.indexOf("var deliveredOpen");
  assert.ok(start > 0, "the buyer cell asks whether the row is delivered but unpaid");
  const cell = html.slice(start, start + 900);
  assert.match(cell, /q\.deliveryStatus === "Delivered" && !custIsCompleted\(q\)/, "out, and not closed");
  assert.match(cell, /data-order-delivered=\\"1\\"/, "the chip carries the panel's attribute");
  assert.match(cell, /Delivered<\/span>/, "and says the word");
});

/* The table needs 978px on one line; a 1024 window holds 727 of panel. Below
   `xl` the four status words drop under the buyer name, inside that cell, so
   every pill reads there and no column is hidden for it. */
test("the Orders panel stacks the status words under the buyer name below xl", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /const STATUS_UNDER_NAME = "hidden md:flex xl:hidden"/);

  /* The stack carries its own tag, so the pin reads it by name and not by the
     shape of the JSX above it. */
  const at = panel.indexOf("data-order-status-stack");
  assert.ok(at > 0, "the buyer cell carries the stack");
  const stack = panel.slice(Math.max(0, at - 300), at + 700);
  assert.match(stack, /row\.statuses\.map/, "all four words, not a summary");
  assert.match(stack, /<StatusPill/, "painted by the one pill component");
  /* Four pills in a 253px cell: 265 at the full padding, so the fourth wrapped
     alone onto a second line. The compact pill keeps the word and the size. */
  assert.match(stack, /<StatusPill[^>]*\bcompact\b/, "the stack’s pills take the tighter padding");
  assert.match(panel, /compact \? "px-1" : "px-2"/, "and the wide table keeps the roomy one");

  for (const key of ["order", "pay", "delivery", "production"]) {
    assert.match(
      panel,
      new RegExp('key: "' + key + '"[\\s\\S]{0,90}hidden xl:table-cell'),
      key + " owns a column only from xl",
    );
  }
  assert.match(panel, /label: "Quote date", className: "hidden xl:table-cell"/, "the date waits for xl");
  assert.doesNotMatch(panel, /col-social[^"]*lg:table-cell/, "the social icons wait for xl too");
});

/* The directory row hands the Orders list one key. A quote the shop filed by name
   keeps its own key and reaches the customer through `state.customerAliases`.
   The blob compared the raw key, so a filed customer's row matched no quote,
   `customerFilterKey` read the pick as stale and the fallback table painted the
   whole book. `bookCustomerKey` in shop-model owns that key, and the served views
   read the same export, so the blob holds no second copy that can drift. */
test("the fallback table resolves a filed customer before it filters", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /resolvedCustomerKey/, "the blob keeps no helper of its own");
  assert.doesNotMatch(
    html,
    /aliasCustomerKey\(customerKeyOf/,
    "and no site builds the key by hand",
  );
  assert.equal(
    (html.match(/bookCustomerKey\(q, state\.customerAliases\)/g) || []).length,
    4,
    "the pick's check, the row test, the hidden count and the empty-state count",
  );
  assert.doesNotMatch(html, /customerKeyOf\(q\) === /, "no raw key compare is left in the blob");
});

/* The buyer's name starts at its cell's left edge, so its header does too, in both
   Orders tables. The shared sheet would right-align the header. */
test("the Buyer header sits over the name it labels", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    panel,
    /key: "buyer",[\s\S]{0,80}?className: "[^"]*text-left"/,
    "the header cell says left",
  );
  assert.match(
    panel,
    /<td className="px-2\.5 py-2 text-left">/,
    "and the cell under it says left too",
  );
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(
    html,
    /<th class="col-buyer">/,
    "the fallback table names the same header",
  );
  assert.match(
    html,
    /table\.cust th\.col-buyer,table\.cust td\.buyer\{text-align:left\}/,
    "and one rule holds both of its cells to the name's edge",
  );
});

/* The no-peel Orders table keeps every column, so at 1280 it is wider than the
   window and scrolls sideways inside its own `.cust-scroll`. The React panel
   hides a column instead and keeps sorting through its select; this table sorts
   from its headers alone, so a hidden column would lose its only sort. */
test("the no-peel Orders table keeps every column and scrolls sideways", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(
    html,
    /<div class="cust-scroll">\s*<table class="cust" id="custTable">/,
    "the fallback table sits in its own scroller",
  );
  assert.match(html, /\.cust-scroll\{overflow-x:auto/, "and that scroller scrolls sideways");
  const at = html.indexOf('<table class="cust" id="custTable">');
  const head = html.slice(at, html.indexOf("</thead>", at));
  for (const key of ["number", "buyer", "date", "deliveryDate", "items", "total"]) {
    assert.match(head, new RegExp('data-cust-sort="' + key + '"'), "the " + key + " column stays");
  }
  assert.doesNotMatch(head, /class="[^"]*\bhidden\b/, "no header hides at a breakpoint");
});

/* A hidden header takes its sort button with it, so one select built from
   SORT_COLUMNS keeps every column sortable. It must last as long as the last
   hidden column: the Delivery date. */
test("the narrow Orders panel can still sort by the hidden status columns", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  const at = panel.indexOf("data-orders-sort");
  assert.ok(at > 0, "the toolbar carries the control");
  /* From the tag back a little, so the wrapper's own class list is inside the
     slice: the class sits before the data attribute. */
  const control = panel.slice(Math.max(0, at - 200), at + 1400);
  /* The select reads its width from the column it stands in for, so the two
     cannot drift apart. */
  const gate = /key: "deliveryDate"[\s\S]{0,160}?className: "hidden (\w+):table-cell"/.exec(panel);
  assert.ok(gate, "the Delivery date column is gated");
  assert.match(
    control,
    new RegExp("\\b" + gate[1] + ":hidden"),
    "the select leaves when the Delivery date returns",
  );
  assert.match(control, /SORT_COLUMNS\.map/, "every sortable column, the four statuses included");
  assert.match(control, /aria-label="Sort orders by"/);
  assert.match(control, /nextCustSort\(/, "a new column takes its own default direction");
  assert.match(control, /Sort descending/, "and the arrow flips the direction");
  for (const key of ["order", "pay", "delivery", "production"]) {
    assert.match(
      panel,
      new RegExp('key: "' + key + '"'),
      key + " is in the list the select paints",
    );
  }
});

/* The select sets one direction; the arrow must reverse the direction that is
   now in force. These two pins fail if the arrow sends a fixed key, drops its
   press, or flips nothing: a dead arrow leaves the narrow row with one order. */
test("the narrow Sort arrow reverses the direction the select set", async () => {
  const panel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    panel,
    /* `\r?\n`: the panel is saved with either ending, and the rule is the two
       lines, not how the editor wrote the break between them. */
    /function otherSortDir\(dir: string\): "asc" \| "desc" \{\r?\n  return dir === "asc" \? "desc" : "asc";/,
    "the flip is a real inversion",
  );
  assert.match(
    panel,
    /nextCustSort\(snap\.toolbar\.sortKey, snap\.toolbar\.sortDir, e\.target\.value\)/,
    "the select starts from the direction in force",
  );
  const arrowAt = panel.search(/aria-label=\{\r?\n\s+snap\.toolbar\.sortDir/);
  assert.ok(arrowAt > 0, "the arrow reads the sort direction in force");
  const arrow = panel.slice(arrowAt);
  assert.match(
    arrow,
    /onClick=\{\(\) =>\s*orders\?\.setSort\(\s*`\$\{snap\.toolbar\.sortKey\}-\$\{otherSortDir\(snap\.toolbar\.sortDir\)\}`/,
    "the arrow keeps the current column and inverts its current direction",
  );
  assert.match(
    arrow,
    /sortDir === "desc" \? "Sort ascending" : "Sort descending"/,
    "and says the direction the next press gives",
  );
});
