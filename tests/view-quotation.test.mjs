import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { quoteDownPaymentDue } from "../lib/shop-model.mjs";
import { quotationView } from "../lib/view-quotation.mjs";
import { customersView } from "../lib/view-customers.mjs";
import { filterCustomerPicks } from "../lib/customer-search.mjs";

function sampleQuote(overrides) {
  return {
    id: "q1",
    number: "KM00001",
    buyer: "Ada Lovelace",
    date: "2026-12-04",
    deliveryDate: "2026-12-20",
    deliveryMode: "Courier",
    notes: "50% down",
    isTest: false,
    orderStatus: "Quote Sent",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    productionStatus: "Pending",
    statusDates: {},
    packing: 50,
    rushFee: 0,
    shipping: 100,
    showNumber: true,
    showProduction: false,
    showDiscount: false,
    showColors: false,
    showPrint: false,
    showSpecialRequest: true,
    showNotes: false,
    showPayments: true,
    contact: "0917",
    address: "Manila",
    socials: [{ platform: "Facebook", handle: "ada" }],
    specialRequests: [{ id: "sr1", amount: 25, note: "Rush pack" }],
    payments: [{ id: "pay1", amount: 100, date: "2026-12-01" }],
    downPaymentDue: 200,
    rateSetId: "rates-a",
    lines: [
      {
        id: "line-1",
        name: "Case",
        productId: "p1",
        qty: 2,
        unitPrice: 150,
        discountPct: 10,
        discountMode: "pct",
        discountScope: "piece",
        production: "PLA 20g · 30min",
      },
    ],
    ...overrides,
  };
}

function sampleState(quote) {
  return {
    current: quote || sampleQuote(),
    quotes: [sampleQuote()],
    rateSets: [
      { id: "rates-a", name: "Shop A" },
      { id: "rates-b", name: "Shop B" },
    ],
    inputs: {},
  };
}

test("view-quotation exports only quotationView", async () => {
  const src = await readFile(new URL("../lib/view-quotation.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["quotationView"]);
});

test("view-quotation takes socials and platforms from quotation-social", async () => {
  const src = await readFile(new URL("../lib/view-quotation.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/quotation-social\.mjs"/);
  assert.doesNotMatch(src, /var SOCIAL_PLATFORMS/);
  assert.doesNotMatch(src, /function socialList\(/);
  assert.match(src, /socials: quoteSocialList\(q\)/);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-quotation.mjs", import.meta.url), "utf8");
  const code = src.replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\bdocument\b/);
  assert.doesNotMatch(code, /\bwindow\b/);
  assert.doesNotMatch(code, /\binnerHTML\b/);
});

test("snapshot carries toolbar, buyer, and preview flags", () => {
  const snap = quotationView(sampleState(), {
    saveLabel: "Update quote",
    folds: { quote: true, buyer: true, client: true, special: false, fee: true, fulfillment: true },
    lineOpen: { "line-1": true },
    completedLocked: false,
  });
  assert.equal(snap.saveLabel, "Update quote");
  assert.equal(snap.numberLabel, "KM00001");
  assert.equal(snap.buyer, "Ada Lovelace");
  assert.equal(snap.deliveryMode, "Courier");
  assert.equal(snap.previewFlags.showNumber, true);
  assert.equal(snap.previewFlags.showPayments, true);
  assert.equal(snap.previewFlags.showProduction, false);
  assert.equal(snap.socialsComplete, true);
  assert.equal(snap.folds.fee, true);
  assert.equal(snap.folds.special, false);
  assert.equal(snap.folds.fulfillment, true);
});

test("a draft Quote no. matches the next free series code, not KM00001", () => {
  const state = {
    current: sampleQuote({ id: "draft-new", number: "", isDraft: true, buyer: "New" }),
    quotes: [sampleQuote({ id: "a", number: "KM00001" }), sampleQuote({ id: "b", number: "KM00019" })],
    rateSets: [],
    inputs: {},
  };
  const snap = quotationView(state, { saveLabel: "Save quote", folds: {}, lineOpen: {} });
  assert.equal(snap.numberLabel, "KM00002");
  assert.equal(snap.folds.fulfillment, false);
});

test("a blank social row reports the list as incomplete", () => {
  const snap = quotationView(
    sampleState(sampleQuote({ socials: [{ platform: "Facebook", handle: "" }] })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(snap.socialsComplete, false);
});

test("lines and grand total use shop-model totals", () => {
  const snap = quotationView(sampleState(), {
    saveLabel: "Save quote",
    folds: {},
    lineOpen: {},
    completedLocked: false,
  });
  assert.equal(snap.lines.length, 1);
  assert.equal(snap.lines[0].name, "Case");
  assert.equal(snap.lines[0].qty, 2);
  assert.match(snap.grandLabel, /^₱/);
  assert.match(snap.lineCountLabel, /1 line/);
  /* The vanilla Notes card head shows this sub-line. The React header row
     replaced `.card-h`, so without a snapshot field the copy silently vanished. */
  assert.equal(snap.notesSubLabel, "Terms, lead time, down payment");
  assert.match(snap.feeSummary, /₱/);
});

test("completed lock and rate slot options", () => {
  const snap = quotationView(sampleState(), {
    saveLabel: "Duplicate quote",
    folds: {},
    lineOpen: {},
    completedLocked: true,
  });
  assert.equal(snap.completedLocked, true);
  assert.equal(snap.rateSets.length, 2);
  assert.equal(snap.rateSets.find((r) => r.id === "rates-a").selected, true);
});

test("a folded Fulfillment card summarises the milestones that left Pending", () => {
  const snap = quotationView(
    sampleState(
      sampleQuote({
        deliveryStatus: "Booking",
        productionStatus: "Done",
        /* Paid at the down payment. The word is the record's, because the mirror
           that takes the money writes it; the fold reads that word. */
        payStatus: "DP paid",
        payments: [{ id: "pay1", amount: 200, date: "2026-12-01" }],
      }),
    ),
    { saveLabel: "Save quote", folds: { fulfillment: false }, lineOpen: {}, completedLocked: false },
  );
  /* Folded, the header line carries the status: the four milestones in the
     order the card lists them, minus any that is still Pending. */
  assert.equal(snap.fulfillmentSummary, "Quote Sent · DP paid · Booking · Done");
  const blank = quotationView(
    sampleState(sampleQuote({ orderStatus: "Pending", payments: [] })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(blank.fulfillmentSummary, "");
});

test("payments and specials appear as descriptors", () => {
  const snap = quotationView(sampleState(), {
    saveLabel: "Save quote",
    folds: {},
    lineOpen: {},
    completedLocked: false,
  });
  assert.equal(snap.payments.length, 1);
  assert.equal(snap.payments[0].amount, 100);
  assert.equal(snap.specials.length, 1);
  assert.equal(snap.specials[0].note, "Rush pack");
  assert.equal(snap.downPaymentDue, "200");
});

test("down payment due shows half of goods pesos when unset", () => {
  const quote = sampleQuote({ downPaymentDue: "" });
  delete quote.downPaymentDue;
  const snap = quotationView(sampleState(quote), {
    saveLabel: "Save quote",
    folds: {},
    lineOpen: {},
    completedLocked: false,
  });
  assert.equal(snap.downPaymentDue, String(quoteDownPaymentDue(quote)));
  assert.notEqual(snap.downPaymentDue, "");
  assert.notEqual(snap.downPaymentDue, "50%");
});

test("fee summary and foot note copy match vanilla wording", () => {
  const emptyBuyer = quotationView(
    sampleState(sampleQuote({ buyer: "" })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.match(emptyBuyer.feeSummary, /fees? · ₱/);
  const noFees = quotationView(
    sampleState(sampleQuote({ packing: 0, rushFee: 0, shipping: 0 })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(noFees.feeSummary, "None");
  assert.match(emptyBuyer.footNote, /preview is exactly what the image contains/i);
});

test("contact suggestions narrow to the buyer typed, else list every saved number", () => {
  const state = {
    current: sampleQuote({ buyer: "kristelle sumbilon" }),
    quotes: [
      sampleQuote({ id: "a", buyer: "Kristelle Sumbilon", contact: "0917 111" }),
      sampleQuote({ id: "b", buyer: "Kristelle Sumbilon", contact: "0917 111" }),
      sampleQuote({ id: "c", buyer: "Lance Cruz", contact: "0999" }),
    ],
    rateSets: [],
    inputs: {},
  };
  const scoped = quotationView(state, { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false });
  /* As stored: this view is served, so it reads no digit rule. The two quotes
     hold the same value and offer it once. */
  assert.deepEqual(scoped.contactSuggestions, ["0917 111"]);

  const all = quotationView(
    { ...state, current: sampleQuote({ buyer: "" }) },
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.deepEqual(all.contactSuggestions, ["0917 111", "0999"]);
});

test("the start of a buyer name is enough to offer its numbers, a middle fragment is not", () => {
  const opts = { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false };
  const state = {
    quotes: [
      sampleQuote({ id: "a", buyer: "Kristelle Sumbilon", contact: "0917 111" }),
      sampleQuote({ id: "c", buyer: "Lance Cruz", contact: "0999" }),
    ],
    rateSets: [],
    inputs: {},
  };

  const partial = quotationView(
    { ...state, current: sampleQuote({ buyer: "Kri" }) },
    opts,
  );
  assert.deepEqual(partial.contactSuggestions, ["0917 111"]);

  // only the start of the name matches; a run from the middle does not
  const middle = quotationView(
    { ...state, current: sampleQuote({ buyer: "tell" }) },
    opts,
  );
  assert.deepEqual(middle.contactSuggestions, []);
});

test("the buyer picker lists the directory and marks the quote's row", () => {
  const opts = { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false };
  const base = {
    quotes: [
      sampleQuote({
        id: "a",
        buyer: "Lance Cruz",
        customerId: "c-00000001",
        savedAt: "2026-12-05",
        contact: "0917 111",
        address: "1 Lance St",
      }),
      sampleQuote({ id: "b", buyer: "Ada Lovelace", customerId: "c-00000002", savedAt: "2026-12-04" }),
      sampleQuote({ id: "c", buyer: "Mellie", savedAt: "2026-12-03" }),
    ],
    rateSets: [],
    inputs: {},
  };

  const filed = quotationView(
    { ...base, current: sampleQuote({ buyer: "Ada Lovelace", customerId: "c-00000002" }) },
    opts,
  );
  /* One row per directory entry, by name: filed customers by id, the buyer the
     shop has not filed yet by name. */
  assert.deepEqual(filed.customerPicks.map((p) => p.key), ["c-00000002", "c-00000001", "name:mellie"]);
  assert.equal(filed.customerPick, "c-00000002");
  assert.equal(filed.customerPicks[2].isName, true);
  /* The row also carries what the customer has now: the same newest values a
     pick would load, which the card offers when its own field differs. */
  assert.equal(filed.customerPicks[1].contact, "0917 111");
  assert.equal(filed.customerPicks[1].address, "1 Lance St");

  /* A draft that Add Customer opened holds an id no record names yet, and it has
     to show as the current row rather than leave the card blank. */
  const fresh = quotationView(
    { ...base, current: sampleQuote({ buyer: "New Person", customerId: "c-00000009" }) },
    opts,
  );
  assert.equal(fresh.customerPick, "c-00000009");
  const freshRow = fresh.customerPicks.find((p) => p.key === "c-00000009");
  assert.equal(freshRow.name, "New Person");
  /* Nothing is stored for that id yet, so there is no current value to offer. */
  assert.equal(freshRow.contact, "");
  assert.equal(freshRow.address, "");

  /* Nothing picked reads as nothing, not as a name-only row. */
  const empty = quotationView({ ...base, current: sampleQuote({ buyer: "", customerId: "" }) }, opts);
  assert.equal(empty.customerPick, "");
});

test("the buyer picker and the directory answer one search with one rule", () => {
  const opts = { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false };
  const state = {
    quotes: [
      sampleQuote({
        id: "a",
        buyer: "Lance Cruz",
        customerId: "c-00000001",
        savedAt: "2026-12-05",
        contact: "0917 111",
        address: "1 Lance St",
        socials: [{ platform: "Instagram", handle: "lance.makes" }],
        number: "KM00011",
      }),
      /* The same customer's older quote carries the number it used before. The
         directory has always searched every number a customer has had; a rule
         of its own made the picker read only the newest one. */
      sampleQuote({
        id: "a-old",
        buyer: "Lance Cruz",
        customerId: "c-00000001",
        savedAt: "2026-12-01",
        contact: "0916 222",
        address: "",
        socials: [],
        /* An older quote's number is still a number this customer answers to. */
        number: "KM00012",
      }),
      /* Blank details on purpose: the shared fixture carries a number, an
         address and a handle, and a row that holds them would match a search
         meant for the other customer. */
      sampleQuote({
        id: "b",
        buyer: "Ada Lovelace",
        customerId: "c-00000002",
        savedAt: "2026-12-04",
        contact: "",
        address: "",
        socials: [],
        number: "KM00022",
      }),
    ],
    rateSets: [],
    inputs: {},
  };
  const picks = quotationView(
    { ...state, current: sampleQuote({ buyer: "", customerId: "" }) },
    opts,
  ).customerPicks;
  const pickKeys = (term) => filterCustomerPicks(picks, term).map((p) => p.key);
  const rowKeys = (term) =>
    customersView(state, { custDirSearch: term }).rows.map((row) => row.key);

  /* The pin is the agreement itself: each term has to find the same customers
     on both screens, so a second rule cannot creep back into one of them. */
  for (const term of [
    "lance",
    "0917",
    "0916 222",
    "lance st",
    "lance.makes",
    "Instagram lance.makes",
    "instagram",
    "c-00000002",
    "km00011",
    "km00012",
    "KM00022",
    "zzz",
  ]) {
    assert.deepEqual(pickKeys(term), rowKeys(term), `"${term}" finds one set of customers`);
  }

  /* Named cases, so two rules that agree by finding nothing cannot pass. */
  assert.deepEqual(pickKeys("0916 222"), ["c-00000001"]);
  assert.deepEqual(pickKeys("Instagram lance.makes"), ["c-00000001"]);
  assert.deepEqual(pickKeys("c-00000002"), ["c-00000002"]);
  assert.deepEqual(pickKeys("km00022"), ["c-00000002"], "a quote number finds its customer");
  assert.deepEqual(pickKeys("KM00012"), ["c-00000001"], "an older quote's number finds it too");
  assert.deepEqual(pickKeys("zzz"), []);
  /* The list opens as the whole directory: no term hides nothing. */
  assert.equal(filterCustomerPicks(picks, "   ").length, picks.length);
  /* The row carries the handles a pick loads, not only the text it searches. */
  assert.deepEqual(picks.find((p) => p.key === "c-00000001").socials, [
    { platform: "Instagram", handle: "lance.makes" },
  ]);
});

test("an id-less quote picks its buyer's name row, not a customer", () => {
  const snap = quotationView(
    sampleState(sampleQuote({ buyer: "Ada Lovelace", customerId: "" })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(snap.customerPick, "name:ada lovelace");
});

/* One source for what still needs work: the strip on this screen and the Orders
   badge's hover/focus list both come from `quoteIssues`, so they cannot name
   different work, and neither view words its own sentences. */
test("the quotation strip and the Orders badge list the same issue sentences", async () => {
  const { ordersView } = await import("../lib/view-orders.mjs");
  const { createUi } = await import("../lib/presentation-state.mjs");
  const { deriveRates } = await import("../lib/shop-model.mjs");
  const parts = () => [];
  const quote = {
    id: "q1",
    number: "KM00001",
    buyer: "Ana",
    date: "2026-12-01",
    deliveryDate: "",
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    lines: [{ id: "l1", qty: 0, unitPrice: 100, name: "Case", colorways: [] }],
  };
  const strip = quotationView(
    { current: quote, quotes: [quote], inputs: {} },
    { saveLabel: "Save", lineColorParts: parts },
  );
  const orders = ordersView(
    { quotes: [quote], current: null, inputs: { filaments: [] } },
    createUi(),
    {
      findProduct: () => null,
      rates: deriveRates({ filaments: [] }),
      todayYm: "2026-12",
      lineColorParts: parts,
    },
  );
  assert.ok(strip.issues.length > 0, "the strip has sentences to show");
  assert.deepEqual(orders.rows[0].issueTexts, strip.issues, "both surfaces list the same sentences");
  assert.equal(orders.rows[0].issueCount, strip.issues.length, "and the badge counts them");

  /* The surfaces themselves: the strip on the panel, the list on hover and focus. */
  const quotationPanel = await readFile(
    new URL("../components/shop/quotation-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(quotationPanel, /data-quote-issues/);
  assert.match(quotationPanel, /\{snap\.issues\.map\(/, "the strip paints every sentence");
  const ordersPanel = await readFile(
    new URL("../components/shop/orders-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(ordersPanel, /data-order-issues=\{texts\.join\(ISSUE_SEPARATOR\)\}/);
  assert.match(ordersPanel, /onMouseEnter=\{\(\) => setOpen\(true\)\}/, "the badge lists them on hover");
  assert.match(ordersPanel, /onFocus=\{\(\) => setOpen\(true\)\}/, "and on focus");
});
