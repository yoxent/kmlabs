import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { quoteDownPaymentDue } from "../lib/shop-model.mjs";
import { quotationView } from "../lib/view-quotation.mjs";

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
    folds: { quote: true, buyer: true, client: true, special: false, fee: true },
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

test("buyer hint and fee summary copy match vanilla wording", () => {
  const emptyBuyer = quotationView(
    sampleState(sampleQuote({ buyer: "" })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(emptyBuyer.buyerHint, true);
  assert.match(emptyBuyer.feeSummary, /fees? · ₱/);
  const noFees = quotationView(
    sampleState(sampleQuote({ packing: 0, rushFee: 0, shipping: 0 })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(noFees.feeSummary, "None");
  assert.match(emptyBuyer.footNote, /preview is exactly what the image contains/i);
});

test("buyer suggestions are the saved book, trimmed, de-duped, and never a test quote", () => {
  const snap = quotationView(
    {
      current: sampleQuote({ buyer: "" }),
      quotes: [
        sampleQuote({ id: "a", buyer: " Kristelle Sumbilon ", contact: " 0917 111 " }),
        sampleQuote({ id: "b", buyer: "kristelle sumbilon", contact: "" }),
        sampleQuote({ id: "c", buyer: "Lance Cruz", contact: "0999" }),
        sampleQuote({ id: "t", buyer: "Xent Testing", contact: "0888", isTest: true }),
      ],
      rateSets: [],
      inputs: {},
    },
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.deepEqual(snap.buyerSuggestions, ["Kristelle Sumbilon", "Lance Cruz"]);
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

test("the snapshot carries the picked customer and the picker's options", () => {
  const opts = { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false };
  const state = {
    current: sampleQuote({ buyer: "Lance Cruz", customerId: "c-00000001" }),
    quotes: [
      sampleQuote({ id: "a", buyer: "Lance Cruz", customerId: "c-00000001", savedAt: "2026-12-05" }),
      sampleQuote({ id: "b", buyer: "Ada Lovelace", customerId: "c-00000002", savedAt: "2026-12-04" }),
      sampleQuote({ id: "c", buyer: "No id yet" }),
    ],
    rateSets: [],
    inputs: {},
  };
  const snap = quotationView(state, opts);
  assert.equal(snap.customerId, "c-00000001");
  assert.deepEqual(snap.customerOptions, [
    { id: "c-00000002", name: "Ada Lovelace" },
    { id: "c-00000001", name: "Lance Cruz" },
  ]);

  // a pick made in this draft has no saved quote behind it yet, but the select
  // still has to show the value it holds — under the name typed above it, not a
  // generic label that would hide who the quote is filed to
  const fresh = quotationView(
    { ...state, current: sampleQuote({ buyer: "  Mellie Cruz  ", customerId: "c-00000009" }) },
    opts,
  );
  assert.equal(fresh.customerId, "c-00000009");
  assert.equal(fresh.customerOptions[0].id, "c-00000009");
  assert.equal(fresh.customerOptions[0].name, "Mellie Cruz");

  // with no name typed there is nothing to show but the generic label
  const nameless = quotationView(
    { ...state, current: sampleQuote({ buyer: "   ", customerId: "c-00000009" }) },
    opts,
  );
  assert.equal(nameless.customerOptions[0].name, "New customer");

  // once the quote is saved, the book's name wins over whatever the box holds
  const saved = quotationView(
    { ...state, current: sampleQuote({ buyer: "Mellie", customerId: "c-00000001" }) },
    opts,
  );
  assert.equal(saved.customerOptions.find((o) => o.id === "c-00000001").name, "Lance Cruz");
});

test("an id-less quote preselects nothing in the picker", () => {
  const snap = quotationView(
    sampleState(sampleQuote({ buyer: "Ada Lovelace", customerId: "" })),
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.equal(snap.customerId, "");
  assert.deepEqual(snap.customerOptions, []);
});
