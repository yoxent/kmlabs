import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  SENT_BILL_VOID_REASON,
  invoiceNumberForQuote,
  liveInvoiceForQuote,
  sentBillPlan,
  nextInvoiceNumber,
  normalizeInvoices,
  normalizeVoidedInvoices,
  mergeInvoices,
  mergeVoidedInvoices,
  voidedInvoiceOf,
  duplicateLiveBill,
  invoiceFromQuote,
  quoteGrandTotal,
} from "../lib/shop-model.mjs";
import { normalizeQuote } from "../lib/quote-model.mjs";
import { quotationView } from "../lib/view-quotation.mjs";

function quote(over) {
  return {
    id: "q-1",
    number: "KM00001",
    buyer: "Ana Reyes",
    contact: "0917 000 0000",
    address: "Cebu",
    deliveryMode: "Pickup",
    lines: [
      { id: "l1", name: "Case", qty: 2, unitPrice: 500 },
      { id: "l2", name: "Stand", qty: 1, unitPrice: 250 },
    ],
    packing: 40,
    shipping: 60,
    payments: [{ id: "p1", amount: 300, date: "2026-12-01" }],
    ...over,
  };
}

test("a bill is frozen when it is issued", () => {
  const q = quote();
  const bill = invoiceFromQuote(q, {
    id: "inv-1",
    number: "INV00001",
    quoteNumber: "KM00001",
    issuedAt: "2026-12-10",
    titles: ["Case", "Stand"],
  });
  assert.equal(bill.number, "INV00001");
  assert.equal(bill.buyer, "Ana Reyes");
  assert.deepEqual(bill.lines.map((l) => [l.title, l.qty, l.amount]), [
    ["Case", 2, 1000],
    ["Stand", 1, 250],
  ]);
  assert.equal(bill.goods, 1250);
  assert.equal(bill.total, 1350);
  assert.equal(bill.paid, 300);
  assert.deepEqual(bill.fees.map((f) => [f.label, f.amount]), [
    ["Packing", 40],
    ["Shipping", 60],
  ]);

  /* The bill is a value: changing the quote afterwards cannot move it. */
  q.lines[0].qty = 9;
  q.packing = 400;
  assert.deepEqual(bill.lines.map((l) => l.qty), [2, 1]);
  assert.equal(bill.total, 1350);
});

test("a line with no catalog title still prints", () => {
  const bill = invoiceFromQuote({ id: "q-2", lines: [{ id: "l", qty: 1, unitPrice: 10 }] }, {
    id: "inv-2",
    number: "INV00002",
    issuedAt: "2026-12-10",
  });
  assert.equal(bill.lines[0].title, "Item");
});

test("invoice numbers run upward from the bills held", () => {
  assert.equal(nextInvoiceNumber([]), "INV00001");
  assert.equal(nextInvoiceNumber([{ number: "INV00007" }, { number: "INV00002" }]), "INV00008");
  /* A quote number and a damaged one carry no series, so neither advances it. */
  assert.equal(nextInvoiceNumber([{ number: "KM00042" }]), "INV00001");
  assert.equal(nextInvoiceNumber([{ number: "rubbish" }]), "INV00001");
});

test("normalizeInvoices rebuilds the shape and drops rubbish", () => {
  const list = normalizeInvoices([
    null,
    { id: "", number: "INV00001" },
    {
      id: "inv-1",
      number: "INV00001",
      issuedAt: "not a day",
      buyer: "  Ana  ",
      lines: [{ title: "", qty: 0, amount: 5 }, { title: "Case", qty: 0, amount: "12.345" }],
      goods: "12.345",
      total: 1350.005,
      paid: undefined,
    },
    { id: "inv-1", number: "INV00009" },
  ]);
  assert.equal(list.length, 1);
  const one = list[0];
  assert.equal(one.id, "inv-1");
  assert.equal(one.buyer, "Ana");
  assert.equal(one.issuedAt, "");
  assert.deepEqual(one.lines, [{ title: "Case", qty: 1, amount: 12.35 }]);
  assert.equal(one.goods, 12.35);
  assert.equal(one.total, 1350.01);
  assert.equal(one.paid, 0);
});

test("mergeInvoices adds a bill and never rewrites one", () => {
  const stored = normalizeInvoices([
    { id: "inv-1", number: "INV00001", total: 100, lines: [{ title: "Case", qty: 1, amount: 100 }] },
  ]);
  const incoming = [
    { id: "inv-1", number: "INV00001", total: 999, lines: [{ title: "Case", qty: 1, amount: 999 }] },
    { id: "inv-2", number: "INV00002", total: 50, lines: [{ title: "Stand", qty: 1, amount: 50 }] },
  ];
  const merged = mergeInvoices(stored, incoming);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((i) => i.id === "inv-1").total, 100, "the issued bill stands");
  assert.equal(merged.find((i) => i.id === "inv-2").total, 50);
});

test("two devices that minted the same number do not share it", () => {
  const stored = normalizeInvoices([
    { id: "inv-1", number: "INV00001", total: 10 },
    { id: "inv-2", number: "INV00002", total: 20 },
  ]);
  const merged = mergeInvoices(stored, [{ id: "inv-9", number: "INV00002", total: 30 }]);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((i) => i.id === "inv-9").number, "INV00003");
  assert.equal(new Set(merged.map((i) => i.number)).size, 3);
});

test("a page that sends no key keeps the stored bills", () => {
  const stored = normalizeInvoices([{ id: "inv-1", number: "INV00001", total: 10 }]);
  assert.deepEqual(mergeInvoices(stored, undefined), stored);
});

/* Issue invoice has to say what it did. A press that paints nothing reads as a dead
   button (the owner reported exactly that), and a note left saying "issued" after a
   refused save was rolled back names a bill no row carries. The e2e spec checks the
   note in a real page; this pins the two halves that make it honest: the panel shows
   the model's note, and the model ties it to a bill the list holds. */
test("the panel says what Issue did, and only over a row that exists", async () => {
  const panel = await readFile(
    new URL("../components/shop/invoices-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /import \{ invoiceIssueNote \} from "@\/lib\/shop-model\.mjs";/);
  assert.match(
    panel,
    /invoiceIssueNote\(notice, rows\)/,
    "the note is the model's answer about the rows, so a rolled-back or adopted issue says the truth",
  );
  assert.match(panel, /kind: "bad", text: result\.message/, "a refusal shows the bridge's message");
  assert.match(panel, /data-issue-note=\{shownNotice\.kind\}/, "the note carries its kind for the spec");
});

/* Two devices can bill one quote at the same moment. The union would keep both
   bills, and the buyer would hold two papers for one order, so the write that
   would do it is refused and the losing page adopts the bill that landed. */
test("a second live bill for one quote is caught, and a void frees the quote", () => {
  const stored = [{ id: "i1", number: "INV00001", quoteId: "q-1", issuedAt: "2026-12-10" }];
  const second = { id: "i2", number: "INV00002", quoteId: "q-1", issuedAt: "2026-12-10" };
  assert.equal(duplicateLiveBill(stored, [...stored, second], []), "q-1", "a twin was allowed");
  /* The bill the other page already holds is not a twin of itself. */
  assert.equal(duplicateLiveBill(stored, stored, []), "");
  /* A void frees the quote, so the replacement a void invites is not refused. */
  assert.equal(
    duplicateLiveBill(stored, [...stored, second], [{ id: "i1", at: "2026-12-10" }]),
    "",
  );
  /* A book that has no quote behind the bill cannot collide with anything. */
  assert.equal(duplicateLiveBill([], [{ id: "i9", quoteId: "" }], []), "");
  /* Two different quotes are two bills, not a twin. */
  assert.equal(
    duplicateLiveBill(stored, [...stored, { id: "i3", quoteId: "q-2" }], []),
    "",
  );
});

/* A 409 retry re-reads the server and re-adds this page's own records. Bills and
   voids were not in that list, so a press that lost the race vanished while its
   note still said it landed. Both are only ever added, so a union is enough —
   but a bill for a quote the reply already bills live is a twin the server would
   refuse again, so that one is dropped instead (the page adopts the stored bill;
   `tests/invoices-409.test.mjs` drives that race). */
test("the conflict retry carries this page's bills and voids", async () => {
  const sync = await readFile(new URL("../lib/sync.mjs", import.meta.url), "utf8");
  assert.match(sync, /var mineInvoices = \(stateHost\.state\.invoices \|\| \[\]\)\.slice\(\);/);
  assert.match(sync, /var mineVoids = \(stateHost\.state\.voidedInvoices \|\| \[\]\)\.slice\(\);/);
  assert.match(
    sync,
    /stateHost\.state\.invoices = mergeInvoices\(/,
    "the bill is re-added after the adopt",
  );
  assert.match(
    sync,
    /var twins = twinInvoiceIds\(\s*stateHost\.state\.invoices,\s*mineInvoices,\s*stateHost\.state\.voidedInvoices,?\s*\);/,
    "the twin is named before the merge",
  );
  assert.match(
    sync,
    /mineInvoices\.filter\(function \(inv\) \{ return twins\.indexOf\(inv\.id\) < 0; \}\)/,
    "the twin is dropped from the retry",
  );
  assert.match(
    sync,
    /stateHost\.state\.voidedInvoices = mergeVoidedInvoices\(stateHost\.state\.voidedInvoices, mineVoids\);/,
    "the void is re-added after the adopt",
  );
});

/* A bill issued on another device takes its quote out of the candidate list. The
   picked id then names nothing: the select paints its placeholder while the button
   stays live and the press fails. The pick has to be revalidated against the list
   and cleared, not trusted until click time. */
test("a pick the candidate list no longer offers is not a pick", async () => {
  const panel = await readFile(
    new URL("../components/shop/invoices-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    panel,
    /const offeredPick = candidates\.some\(\(candidate\) => candidate\.id === pick\) \? pick : "";/,
    "the picked id is revalidated against the list",
  );
  assert.match(panel, /value=\{offeredPick\}/, "the select shows what the list offers");
  assert.match(panel, /disabled=\{!offeredPick\}/, "Issue invoice is disabled, not left live");
  assert.match(panel, /setPick\(""\);/, "the stale pick is cleared so it cannot come back");
});

/* A void is a list of its own, never an edit to the bill. These pin the rules the
   server and the page share: the shape, the union that only grows, and the two
   readers that decide whether a quote is still billed. */
test("a voided bill is a shape, not a rewritten record", () => {
  const list = normalizeVoidedInvoices([
    null,
    { id: "", at: "2026-12-10" },
    { id: "inv-1", at: "2026-12-10", reason: "  buyer cancelled  " },
    { id: "inv-1", at: "2026-12-11", reason: "pricing mistake" },
    { id: "inv-2", at: "not a day" },
  ]);
  assert.deepEqual(list, [
    { id: "inv-1", at: "2026-12-10", reason: "buyer cancelled" },
    { id: "inv-2", at: "", reason: "" },
  ]);
  assert.equal(voidedInvoiceOf(list, "inv-1").at, "2026-12-10");
  assert.equal(voidedInvoiceOf(list, "inv-1").reason, "buyer cancelled");
  assert.equal(voidedInvoiceOf(list, "inv-9"), null);
  assert.equal(voidedInvoiceOf(undefined, "inv-1"), null);
  /* A reason is a short word from the shop, not a paragraph. */
  const long = normalizeVoidedInvoices([{ id: "inv-3", reason: "x".repeat(200) }]);
  assert.equal(long[0].reason.length, 80);
  /* Both readers share that cap, so a raw entry cannot reach a screen long. */
  assert.equal(voidedInvoiceOf([{ id: "inv-3", reason: "x".repeat(200) }], "inv-3").reason.length, 80);
});

/* The day a void carries is the day of the send, and the page writes it. The
   reader keeps a day and drops a clock time, so the writer must pass one: a void
   with no day prints a bare "VOID" and cannot be sorted by when it happened. */
test("a send's void carries the day of the send", async () => {
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const at = blob.indexOf("function writeVoidFor(id, reason)");
  assert.ok(at > 0, "the void writer is where it was");
  /* The body to its own closing brace, so a longer comment inside cannot move the
     window past the line under test. */
  const body = blob.slice(at, blob.indexOf("\n  }", at));
  assert.match(body, /at: todayISO\(\)/, "the void carries today's day, not a clock time");
  /* The rule behind that: a day is kept, a timestamp is dropped. */
  assert.equal(normalizeVoidedInvoices([{ id: "inv-1", at: "2026-12-10" }])[0].at, "2026-12-10");
  assert.equal(
    normalizeVoidedInvoices([{ id: "inv-1", at: "2026-12-10T10:20:30Z" }])[0].at,
    "",
    "the reader keeps a day only, which is why the writer passes one",
  );
});

test("the void list only grows, and the stored entry wins", () => {
  const stored = normalizeVoidedInvoices([
    { id: "inv-1", at: "2026-12-10", reason: "pricing mistake" },
  ]);
  const merged = mergeVoidedInvoices(stored, [
    { id: "inv-1", at: "2026-12-20", reason: "buyer cancelled" },
    { id: "inv-2", at: "2026-12-11", reason: "buyer cancelled" },
  ]);
  assert.deepEqual(merged, [
    { id: "inv-1", at: "2026-12-10", reason: "pricing mistake" },
    { id: "inv-2", at: "2026-12-11", reason: "buyer cancelled" },
  ]);
  /* A page that sends no key keeps what is stored; nothing can un-void. */
  assert.deepEqual(mergeVoidedInvoices(stored, undefined), stored);
  assert.deepEqual(mergeVoidedInvoices(stored, []), stored);
});

test("a voided bill no longer bills its quote", () => {
  const invoices = [
    { id: "inv-1", number: "INV00001", quoteId: "q-1" },
    { id: "inv-2", number: "INV00002", quoteId: "q-1" },
  ];
  assert.equal(invoiceNumberForQuote(invoices, "q-1"), "INV00001");
  assert.equal(
    invoiceNumberForQuote(invoices, "q-1", [{ id: "inv-1", at: "2026-12-10" }]),
    "INV00002",
    "the live replacement answers once the first bill is void",
  );
  assert.equal(
    invoiceNumberForQuote([invoices[0]], "q-1", [{ id: "inv-1", at: "2026-12-10" }]),
    "",
    "a quote whose only bill is void reads as unbilled",
  );
});

/* A billed quote says so where the shop works it, not only in Invoices: the open
   quote's snapshot carries the number, and the Quotation panel paints it beside
   the quote number. */
test("a saved quote carries the INV number it was billed as", () => {
  const invoices = [{ id: "inv-1", number: "INV00003", quoteId: "q-1" }];
  assert.equal(invoiceNumberForQuote(invoices, "q-1"), "INV00003");
  assert.equal(invoiceNumberForQuote(invoices, "q-2"), "", "an unbilled quote has no number");
  assert.equal(invoiceNumberForQuote(undefined, "q-1"), "");
  assert.equal(invoiceNumberForQuote(invoices, ""), "");

  const billed = quotationView(
    {
      current: { id: "q-1", buyer: "Ana", lines: [] },
      quotes: [{ id: "q-1", buyer: "Ana", lines: [] }],
      invoices,
    },
    {},
  );
  assert.equal(billed.invoiceNumber, "INV00003");
  const draft = quotationView({ current: { id: "q-9", lines: [] }, quotes: [], invoices }, {});
  assert.equal(draft.invoiceNumber, "");
});

test("the Quotation panel paints the billed number", async () => {
  const panel = await readFile(
    new URL("../components/shop/quotation-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /data-invoice-billed=\{snap\.invoiceNumber\}/);
  assert.match(panel, /Billed \{snap\.invoiceNumber\}/);
});

/* Both whitelists must name the key, or the first save after a bill is issued
   drops it: `normalizeState` rebuilds the client state, and `writeState` is the
   only writer of the row. */
test("the write path and the client state both name invoices", async () => {
  const state = await readFile(new URL("../lib/state.ts", import.meta.url), "utf8");
  assert.match(state, /merged\.invoices = mergeInvoices\(/);
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(blob, /var invoices = normalizeInvoices\(raw\.invoices\)/);
  assert.match(blob, /invoices: invoices/);
  assert.match(state, /merged\.voidedInvoices = mergeVoidedInvoices\(/);
  assert.match(blob, /var voidedInvoices = normalizeVoidedInvoices\(raw\.voidedInvoices\)/);
  assert.match(blob, /voidedInvoices: voidedInvoices/);
});

/* Void is behind the row menu, not a bare button on the row, and it asks first in
   the shop's shared dialog. A voided row is muted with a badge, and the bill it
   opens says VOID so a printout cannot pass as a live bill. */
test("the panel puts Void behind the row menu and marks the bill", async () => {
  const panel = await readFile(
    new URL("../components/shop/invoices-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /RowActionsMenu/);
  assert.match(panel, /label: "Void"/);
  assert.match(panel, /"data-void-invoice": row\.id/);
  assert.match(panel, /title: "Void this bill\?"/);
  assert.match(panel, /confirmLabel: "Void bill"/);
  assert.match(panel, /shop\.openConfirm\?\.\(\{/, "the question goes through the shared dialog");
  assert.match(panel, /data-void-badge=\{row\.voided \? row\.number : undefined\}/);
  assert.match(panel, /className=\{row\.voided \? "line-through" : undefined\}/);
  /* The printed page, not just the screen, says VOID and the day it happened. */
  assert.match(panel, /<p class="void">VOID\$\{row\.voidedAtLabel/);
  assert.match(panel, /row\.voidReason \? " · " \+ escapeHtml\(row\.voidReason\) : ""/);
  assert.match(panel, /\$\{voidLine\}/);
  /* The reason is asked for in the same dialog and shown on the row. */
  assert.match(panel, /inputLabel: "Reason \(optional\)"/);
  assert.match(panel, /data-void-reason=\{row\.voidReason\}/);
  /* A voided row has no action, but the kebab's slot stays: without it its Open
     button slid one kebab-width right and stopped lining up with the rows above.
     Measured on the page: both Open buttons ended at 1181px, and hiding the slot
     moved the voided one to 1217px. */
  assert.match(panel, /\{actions\.length \? \(/);
  assert.match(panel, /<span aria-hidden="true" className="size-8" \/>/);
});

/* A void is where the replacement usually comes from, so its note offers one
   press instead of sending the shop back to the picker. The quote may have moved
   since the bill was frozen, and a replacement is frozen from the quote as it is
   now: a different total is asked about, with both figures. */
test("a void's note offers the replacement, and asks when the quote has moved", async () => {
  const panel = await readFile(
    new URL("../components/shop/invoices-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /data-issue-replacement=\{replaceOffer\.quoteId\}/);
  assert.match(
    panel,
    /const replaceOffer = shownNotice \? notice\?\.replace : undefined;/,
    "the offer is bound once, for the press",
  );
  assert.match(panel, /title: "Issue the replacement\?"/);
  assert.match(panel, /confirmLabel: "Issue replacement"/);
  assert.match(
    panel,
    /candidate\.totalCents === offer\.totalCents/,
    "a total that did not move costs one press, not a question",
  );
  assert.match(
    panel,
    /candidate\.label\.lastIndexOf\(" · "\)/,
    "the label is read for the wording the question shows",
  );
  /* The note replaces itself, so a second press cannot offer a bill it just wrote,
     and it carries the id and quote the model needs to name the settled bill. */
  assert.match(panel, /number: result\.number, id: result\.id, quoteId \}/);
});

/* Wording is not a comparison key. A change to `money()` — a different symbol, a
   different grouping — would make two equal totals differ as strings, and the
   moved-total question would either vanish or appear on every void. Both sides
   carry the same number in cents instead. */
test("the picker and the bill compare totals in cents, not in words", async () => {
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(blob, /totalCents: totalCents,/, "the bill's row carries its total in cents");
  assert.match(
    blob,
    /totalCents: Math\.round\(\(Number\(quoteGrandTotal\(q\)\) \|\| 0\) \* 100\)/,
    "a candidate carries the same total in cents",
  );
});

/* The offer needs the quote, and the bill is what knows it; the bridge names it
   on a successful void, and an empty one for a bill that never had a quote. */
test("the void bridge answers with the quote the bill froze", async () => {
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(blob, /return \{ ok: true, quoteId: bill\.quoteId \|\| "" \};/);
});

/* The browser walk owns its seed. It must not read the catalogue, a spool or
   stock: the old seed built the quote from a real product and had to put a
   colour back in stock. A plain saved quote needs none of that — the bill copies
   the line's own name and amount, and the freeze step doubles its unit price.
   These two facts are what make the plain record enough. */
test("the invoices walk seeds a plain quote, so no product or stock is needed", async () => {
  const spec = await readFile(new URL("../e2e/invoices.spec.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(spec, /buildPublicOrder/, "the seed no longer builds from the catalogue");
  assert.doesNotMatch(spec, /findProduct|takeProduct/, "no product or colour lookup is left");
  assert.match(spec, /function plainQuote\(/, "the walk writes a plain saved quote");
  assert.match(spec, /reply\.status\(\) === 409/, "a moved revision is still retried");
  assert.match(spec, /baseRevision: revision/);

  const seeded = normalizeQuote(
    {
      id: "q-seeded",
      number: "",
      buyer: "E Invoice Seed",
      lines: [{ id: "l-1", productId: "", name: "E2E Invoice Part", qty: 2, unitPrice: 500 }],
    },
    (prefix) => prefix + "-1",
  );
  assert.equal(quoteGrandTotal(seeded), 1000, "two pieces at ₱500 is ₱1,000");
  const bill = invoiceFromQuote(seeded, { id: "i-1", number: "INV00001", issuedAt: "2026-12-10" });
  assert.equal(bill.total, 1000, "the bill freezes the quote's own total");
  assert.deepEqual(
    bill.lines.map((l) => [l.title, l.qty, l.amount]),
    [["E2E Invoice Part", 2, 1000]],
    "a line with no product behind it still prints its own name",
  );
  seeded.lines[0].unitPrice = 1000;
  assert.equal(quoteGrandTotal(seeded), 2000, "doubling the price moves the total, so the freeze is provable");
});

/* A quote that goes out is what the buyer pays against, so the send makes its
   bill. A bill already live for that quote was frozen from an older paper, and an
   issued bill never changes, so the send voids it and issues the next number.
   These pins hold the rule the Order status dropdown and the copy's Yes share. */
test("the move to Quote Sent bills the quote, and replaces the bill an older paper left", () => {
  const sent = quote({ orderStatus: "Quote Sent" });
  assert.deepEqual(sentBillPlan(sent, [], []), {
    action: "issue",
    reason: "no-bill",
    voidId: "",
    voidNumber: "",
  });
  const live = [{ id: "i1", number: "INV00004", quoteId: "q-1", total: 1350 }];
  assert.deepEqual(sentBillPlan(sent, live, []), {
    action: "replace",
    reason: "live-bill",
    voidId: "i1",
    voidNumber: "INV00004",
  });
  /* A voided bill is history, so the quote is billable again. */
  assert.equal(sentBillPlan(sent, live, [{ id: "i1", at: "2026-12-10" }]).action, "issue");
  /* The void does not ask what was paid: the money lives on the quote, so the
     replacement freezes it again and the new bill carries it. */
  const paid = invoiceFromQuote(sent, { id: "i1", number: "INV00004" });
  assert.equal(paid.paid, 300, "the bill freezes the payments on the quote");
});

/* The void moves no cash: the money lives on the quote, so the replacement
   freezes what the quote holds when it is issued, while the voided bill keeps the
   figure it froze. A bill is not linked back to later payments. */
test("a replacement freezes the paid figure the quote has when it is issued", () => {
  const q = quote({ orderStatus: "Quote Sent" });
  const first = invoiceFromQuote(q, {
    id: "i1",
    number: "INV00001",
    quoteNumber: "KM00001",
    issuedAt: "2026-12-01",
  });
  assert.equal(first.paid, 300, "the first bill freezes the payment on the quote");
  q.payments = q.payments.concat([{ id: "p2", amount: 150, date: "2026-12-02" }]);
  const second = invoiceFromQuote(q, {
    id: "i2",
    number: "INV00002",
    quoteNumber: "KM00001",
    issuedAt: "2026-12-02",
  });
  assert.equal(second.paid, 450, "the replacement freezes the money the quote holds now");
  assert.equal(first.paid, 300, "and the voided bill keeps the figure it froze");
  q.payments.push({ id: "p3", amount: 50, date: "2026-12-03" });
  assert.equal(second.paid, 450, "a payment after the issue leaves both bills alone");
});

test("a send writes no bill for a test quote, an empty quote, or an unsent one", () => {
  const sent = quote({ orderStatus: "Quote Sent" });
  assert.deepEqual(sentBillPlan(quote({ orderStatus: "Quote Sent", isTest: true }), [], []), {
    action: "skip",
    reason: "test-quote",
    voidId: "",
    voidNumber: "",
  });
  assert.equal(sentBillPlan(quote({ orderStatus: "Pending" }), [], []).reason, "not-sent");
  assert.equal(
    sentBillPlan(quote({ orderStatus: "Quote Sent", lines: [] }), [], []).reason,
    "no-lines",
    "a quote with nothing on it bills nothing",
  );
  assert.equal(
    sentBillPlan({ orderStatus: "Quote Sent", lines: sent.lines }, [], []).reason,
    "no-quote",
    "a bill needs the record's id",
  );
});

test("the live bill lookup answers with the number and nothing to edit", () => {
  const live = [{ id: "i1", number: "INV00004", quoteId: "q-1", buyer: "Ana" }];
  assert.deepEqual(liveInvoiceForQuote(live, "q-1", []), {
    id: "i1",
    number: "INV00004",
    quoteId: "q-1",
  });
  assert.equal(liveInvoiceForQuote(live, "q-1", [{ id: "i1", at: "2026-12-10" }]), null);
  assert.equal(liveInvoiceForQuote(live, "", []), null);
  assert.equal(invoiceNumberForQuote(live, "q-1", []), "INV00004");
});

/* The page hangs the rule on the two moments a paper goes out: the Order status
   dropdown, and the copy's Yes. The save that follows a dropdown bill writes no
   second bill, or the bill just issued would be voided for the same paper. */
test("both send paths bill, and the next Update quote does not bill again", async () => {
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(
    blob,
    /var sending = spec\.field === "orderStatus" && was !== String\(q\.orderStatus \|\| ""\);/,
    "the dropdown asks the rule after the status lands, so an alias cannot skip the bill",
  );
  /* The send files the paper first: a record left Pending froze nothing after a
     reload, so the editor changed lines a live bill had frozen and Update quote
     saved them with no new bill. The bill is written from the filed record. */
  const sendAt = blob.indexOf('var sending = spec.field === "orderStatus"');
  const send = blob.slice(sendAt, sendAt + 420);
  assert.match(send, /if \(sending\) q = fileSentQuote\(q\);/, "the send files the record");
  assert.match(send, /commit\(\);[\s\S]{0,120}?if \(sending\) \{[\s\S]{0,80}?billSentQuote\(q\)/, "the file lands before the bill");
  assert.match(
    blob,
    /function fileSentQuote\(q\) \{[\s\S]{0,700}?state\.quotes\[index\] = filed;/,
    "the filed record replaces the stored one",
  );
  assert.match(blob, /filed\.isDraft = false;/, "the filed record is a record, not a draft");
  /* A copy: `state.quotes[index]` must not be the live draft object, or a later
     keystroke would edit the record with no save. */
  assert.match(
    blob,
    /var filed = normalizeQuote\(JSON\.parse\(JSON\.stringify\(q\)\), uid\);/,
    "the record is a copy of the draft, not the draft itself",
  );
  /* The void and the bill are written into the state, so the write must follow
     them: without it a replacement leaves the void unsaved while the bill lands. */
  assert.match(
    blob,
    /function billSentQuote\(q\) \{[\s\S]{0,900}?var record = writeBillFor\(q\);[\s\S]{0,80}?commit\(\);/,
    "the bill and its void are committed",
  );
  assert.match(blob, /var bill = billSentQuote\(q\);/, "the dropdown hands the filed paper to the rule");
  assert.match(
    blob,
    /if \(opts\.markSent \|\| !isUpdate\) \{/,
    "the copy's Yes and a first save bill; a later Update quote does not",
  );
  assert.match(blob, /writeVoidFor\(plan\.voidId, SENT_BILL_VOID_REASON\)/, "the old bill is voided first");
  assert.match(
    blob,
    /"Invoice " \+ plan\.voidNumber \+ " voided \(" \+ SENT_BILL_VOID_REASON \+ "\)\. Invoice "/,
    "the toast names both bills",
  );
  assert.equal(SENT_BILL_VOID_REASON, "Invoice update");
  /* A paper that is already Quote Sent is the same paper: a copy asks nothing, so
     the send act never starts and no bill can be voided for it. */
  assert.match(blob, /if \(String\(q\.orderStatus \|\| ""\) === "Quote Sent"\) return;/);
  /* A draft with no record bills nothing: a bill needs the record it froze. */
  assert.match(
    blob,
    /function billSentQuote\(q\) \{[\s\S]{0,80}?if \(!q \|\| !findRecord\(q\.id\)\) return null;/,
    "the draft-only press writes no bill",
  );
});

/* A save paints the editor and the Orders row before its bill is written, and
   `Billed INV…` comes from the invoice list at paint time. Without a second paint
   after the bill the mark waited for the next paint or a reload; the owner saw a
   send land with no mark on the paper that was on screen. */
test("the save repaints the editor and Orders after it bills", async () => {
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const at = blob.indexOf("if (opts.markSent || !isUpdate) {");
  assert.ok(at > 0, "the send branch of saveQuote is where it was");
  const send = blob.slice(at, at + 500);
  assert.match(send, /var sentBill = billSentQuote\(final\);/, "the save bills what it filed");
  const billAt = send.indexOf("billSentQuote(final)");
  const quoteAt = send.indexOf("buildQuotationShopView()");
  const ordersAt = send.indexOf("renderOrders()");
  assert.ok(quoteAt > billAt, "the editor is painted after the bill, not before it");
  assert.ok(ordersAt > billAt, "and the Orders row too");
});
