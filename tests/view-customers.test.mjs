import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createUi } from "../lib/presentation-state.mjs";
import { customersView } from "../lib/view-customers.mjs";

const PLA = { id: "pla", name: "PLA", pricePerKg: 1000, density: 1.24 };

function quote(id, buyer, extra) {
  return {
    id,
    buyer,
    number: "KM00001",
    date: "2025-12-01",
    lines: [{ qty: 1, unitPrice: 100, productId: "", production: "" }],
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    payments: [],
    ...extra,
  };
}

function state(quotes) {
  return { quotes, current: null, inputs: { filaments: [PLA] } };
}

test("the directory lists one row per customer and leaves the test quote out", () => {
  const ui = createUi();
  const snap = customersView(
    state([
      quote("q-name", "Ada Lovelace", { contact: "09171234567" }),
      quote("q-id", "Ada L.", { customerId: "c-11111111" }),
      quote("q-test", "Xent Testing", { isTest: true, number: "KT00001" }),
    ]),
    ui,
  );
  assert.equal(snap.rows.length, 2);
  assert.equal(snap.empty, null);
  const byId = snap.rows.find((r) => r.customerId === "c-11111111");
  assert.equal(byId.name, "Ada L.");
  assert.equal(byId.quoteCount, 1);
  assert.equal(byId.valueLabel, "\u20b1100.00");
  assert.equal(byId.lastQuoteLabel, "1 Dec 2025");
  const byName = snap.rows.find((r) => r.customerId === "");
  assert.equal(byName.name, "Ada Lovelace");
  assert.equal(byName.contactLabel, "09171234567", "the number as the record holds it");
  assert.equal(byName.addressLabel, "\u2014");
  assert.ok(snap.rows.every((r) => r.name !== "Xent Testing"));
  /* Read-only at the model too: a directory row carries no quote id, so the
     panel has nothing to hand Load or Delete. */
  assert.ok(snap.rows.every((r) => !("id" in r)));
});

/* The directory snapshot is served, so it carries what the record holds: a number
   written before the field's rule keeps its spaces. The panel groups it for the
   row, the way the bill does. */
test("the directory snapshot carries the stored contact as it was written", () => {
  const snap = customersView(
    state([quote("q-old", "Ada Lovelace", { contact: "0917 555 0123" })]),
    createUi(),
  );
  assert.equal(snap.rows[0].contactLabel, "0917 555 0123");
});

test("two quotes under one id are one directory row, and their value adds up", () => {
  const ui = createUi();
  const snap = customersView(
    state([
      quote("q1", "Kristelle", { customerId: "c-22222222" }),
      quote("q2", "KRISTELLE SUMBILON", { customerId: "c-22222222", date: "2025-12-04" }),
    ]),
    ui,
  );
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].quoteCount, 2);
  assert.equal(snap.rows[0].valueLabel, "\u20b1200.00");
  assert.equal(snap.rows[0].lastQuoteLabel, "4 Dec 2025");
});

test("a row says what is still owed and when the customer last changed", () => {
  const ui = createUi();
  const book = state([
    quote("q1", "Ada", { customerId: "c-33333333", savedAt: "2026-12-01T09:00:00.000Z" }),
    quote("q2", "Ada", {
      customerId: "c-33333333",
      savedAt: "2026-12-06T18:30:00.000Z",
      payments: [{ id: "p1", amount: 100, date: "2025-12-06" }],
    }),
  ]);
  const row = customersView(book, ui).rows[0];
  assert.equal(row.valueLabel, "\u20b1200.00", "value stays every quote");
  assert.equal(row.balanceLabel, "\u20b1100.00", "only the unpaid quote is owed");
  assert.equal(row.owed, true);
  assert.equal(row.lastQuoteLabel, "1 Dec 2025", "the paper date the list already showed");
  assert.equal(row.activityLabel, "6 Dec 2026", "the newest save, not the paper date");

  /* A settled customer is a dash, not a zero: the column answers who owes
     something. Paid-ness comes from the one payment rule, so a legacy quote
     with no `payments` key still reads from its status. */
  const legacy = quote("q9", "Paid", { customerId: "c-44444444", payStatus: "Fully Paid" });
  /* A quote that never carried a `payments` key is read from its status; one
     holding an empty list is read from the ledger, which is the model's rule. */
  delete legacy.payments;
  const settled = customersView(state([legacy]), createUi()).rows[0];
  assert.equal(settled.balanceLabel, "\u2014");
  assert.equal(settled.owed, false);
  assert.equal(settled.activityLabel, "\u2014", "no save stamp is not a date");
});

test("a filed buyer's closed orders sit under the customer's own row", () => {
  const closed = quote("q-closed", "Juan Cruz", {
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
  });
  const book = state([closed, quote("q-open", "Juan Cruz", { customerId: "c-55555555" })]);
  assert.equal(customersView(book, createUi()).rows.length, 2, "two rows before it is filed");

  const filed = { ...book, customerAliases: { "name:juan cruz": "c-55555555" } };
  const snap = customersView(filed, createUi());
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].customerId, "c-55555555");
  assert.equal(snap.rows[0].quoteCount, 2);
});

test("the directory sorts by what is owed and by when the customer last moved", () => {
  const ui = createUi();
  const money = (n) => [{ qty: 1, unitPrice: 700, productId: "", production: "" }];
  const paid = (id, amount) => [{ id, amount, date: "2026-12-01" }];
  const book = state([
    quote("q-ana", "Ana", {
      customerId: "c-00000001",
      savedAt: "2026-12-01T09:00:00.000Z",
      lines: money(700),
      payments: paid("p1", 300),
    }),
    quote("q-bea", "Bea", {
      customerId: "c-00000002",
      savedAt: "2026-12-03T09:00:00.000Z",
      lines: money(700),
      payments: paid("p2", 100),
    }),
    /* Settled: a real zero, so it sorts where zero belongs. */
    quote("q-cleo", "Cleo", {
      customerId: "c-00000003",
      savedAt: "2026-12-02T09:00:00.000Z",
      lines: money(700),
      payments: paid("p3", 700),
    }),
    /* Ties Ana's balance, and has never been saved, so it is the row with no
       date at all. */
    quote("q-dee", "Dee", {
      customerId: "c-00000004",
      lines: money(700),
      payments: paid("p4", 300),
    }),
  ]);
  const names = () => customersView(book, ui).rows.map((row) => row.name);

  /* Until a column is chosen the grouping's name order stands. */
  assert.deepEqual(names(), ["Ana", "Bea", "Cleo", "Dee"]);
  assert.deepEqual(customersView(book, ui).sort, { key: "", dir: "" });
  assert.deepEqual(
    customersView(book, ui).rows.map((row) => row.owedCents),
    [40000, 60000, 0, 40000],
    "the sort keys are cents and a save stamp, not the labels",
  );

  ui.custDirSort = "balance-desc";
  assert.deepEqual(names(), ["Bea", "Ana", "Dee", "Cleo"], "biggest debt first, ties by name");
  assert.deepEqual(customersView(book, ui).sort, { key: "balance", dir: "desc" });

  ui.custDirSort = "balance-asc";
  assert.deepEqual(names(), ["Cleo", "Ana", "Dee", "Bea"]);

  ui.custDirSort = "activity-desc";
  assert.deepEqual(names(), ["Bea", "Cleo", "Ana", "Dee"], "newest save first, the never-saved row last");

  ui.custDirSort = "activity-asc";
  assert.deepEqual(names(), ["Ana", "Cleo", "Bea", "Dee"], "oldest first, and the row with no date still last");

  /* A column the view does not know is name order, not a crash and not silence. */
  ui.custDirSort = "value-desc";
  assert.deepEqual(names(), ["Ana", "Bea", "Cleo", "Dee"]);
  assert.deepEqual(customersView(book, ui).sort, { key: "", dir: "" });

  /* Search narrows first; the chosen order still applies to what is left. */
  ui.custDirSort = "balance-desc";
  ui.custDirSearch = "be";
  assert.deepEqual(names(), ["Bea"]);
});

test("a row names the joins it holds, so one can be undone", () => {
  const closed = quote("q-closed", "Juan Cruz", {
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
  });
  const book = state([closed, quote("q-open", "Juan", { customerId: "c-55555555" })]);
  const filed = { ...book, customerAliases: { "name:juan cruz": "c-55555555" } };
  const row = customersView(filed, createUi()).rows[0];
  assert.deepEqual(row.joins, [
    { key: "name:juan cruz", kind: "name", name: "Juan Cruz", quotes: 1 },
  ]);

  /* A row that absorbed nothing carries an empty list, not a missing one: the
     panel renders it without a guard of its own. */
  const plain = customersView(book, createUi()).rows.find((r) => r.customerId);
  assert.deepEqual(plain.joins, []);
});

test("a blank buyer still gets its own row rather than merging", () => {
  const ui = createUi();
  const snap = customersView(state([{ ...quote("q-blank", ""), buyer: "" }]), ui);
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].name, "\u2014");
});

test("customer search reads the name, the number and a handle, and explains a miss", () => {
  const ui = createUi();
  const book = state([
    quote("q-ada", "Ada Lovelace", { contact: "09171234567", number: "KM00456" }),
    quote("q-lance", "Lance", {
      socials: [{ platform: "Instagram", handle: "lance.makes" }],
      /* A number in the older stored spelling: the shop searches the number it
         reads on the paper, not the one the record happens to hold. */
      number: "77",
    }),
  ]);

  ui.custDirSearch = "ADA";
  assert.deepEqual(customersView(book, ui).rows.map((r) => r.name), ["Ada Lovelace"]);

  /* The term is trimmed and folded by the one rule the picker uses too, not by
     the view: spaces around it and a mixed case still find the row. */
  ui.custDirSearch = "  Ada  ";
  assert.deepEqual(customersView(book, ui).rows.map((r) => r.name), ["Ada Lovelace"]);

  ui.custDirSearch = "0917";
  assert.deepEqual(customersView(book, ui).rows.map((r) => r.name), ["Ada Lovelace"]);

  ui.custDirSearch = "lance.makes";
  assert.deepEqual(customersView(book, ui).rows.map((r) => r.name), ["Lance"]);

  /* A quote number is the reference the shop quotes to a buyer, so it finds the
     customer it belongs to — stored as it is, or in the migrated spelling. */
  ui.custDirSearch = "KM00456";
  assert.deepEqual(customersView(book, ui).rows.map((r) => r.name), ["Ada Lovelace"]);
  ui.custDirSearch = "km00077";
  assert.deepEqual(customersView(book, ui).rows.map((r) => r.name), ["Lance"]);

  ui.custDirSearch = "nobody";
  const miss = customersView(book, ui);
  assert.equal(miss.rows.length, 0);
  assert.equal(miss.empty.kind, "no-match");
  assert.equal(miss.empty.search, "nobody");
  /* The directory's search is its own: the Orders quote list keeps `custSearch`. */
  assert.equal(miss.search, "nobody");
  assert.equal(ui.custSearch, "");

  /* Spaces alone are no search at all, so the whole directory shows. */
  ui.custDirSearch = "   ";
  assert.equal(customersView(book, ui).rows.length, 2);
});

test("an empty book has no customers to show", () => {
  const ui = createUi();
  const snap = customersView(state([]), ui);
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.empty.kind, "none");
});

test("the directory ignores Show completed, so a settled-only customer still has a row", () => {
  const ui = createUi();
  ui.custShowCompleted = false;
  const book = state([
    quote("q-done", "Closed Customer", {
      orderStatus: "Quote Sent",
      payStatus: "Fully Paid",
      deliveryStatus: "Delivered",
      productionStatus: "Done",
    }),
  ]);
  const snap = customersView(book, ui);
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].name, "Closed Customer");
  assert.equal(snap.rows[0].quoteCount, 1);
  assert.equal(snap.rows[0].valueLabel, "\u20b1100.00");

  /* A quote-list control cannot move the directory. */
  ui.custShowCompleted = true;
  assert.deepEqual(
    customersView(book, ui).rows.map((r) => r.name),
    snap.rows.map((r) => r.name),
  );
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
});

test("the Customers section keeps the one grouping rule in shop-model", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/shop-model\.mjs"/);
  assert.match(src, /customerGroups/);
  /* The directory must not price or group on its own: a second rule is drift. */
  assert.doesNotMatch(src, /function customerKeyOf/);
  assert.doesNotMatch(src, /normalizeBuyerName/);
});

/* The directory row reads a contact number the way the bill does. The served view
   keeps the stored digits (it cannot import the field's rule), so the panel groups
   each number it paints: a customer with two filed numbers groups both. */
test("the directory groups a contact number the way the bill does", async () => {
  const panel = await readFile(
    new URL("../components/shop/customers-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /import \{ contactGrouped \} from "@\/lib\/contact-digits\.mjs";/);
  assert.match(panel, /contactGrouped\(part\)/, "each number is grouped on its own");
  assert.match(panel, /\{contactCell\(row\.contactLabel\)\}/, "the row paints the grouped cell");
});
