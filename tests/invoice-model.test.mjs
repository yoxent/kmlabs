import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  invoiceNumberForQuote,
  nextInvoiceNumber,
  normalizeInvoices,
  normalizeVoidedInvoices,
  mergeInvoices,
  mergeVoidedInvoices,
  voidedInvoiceOf,
  duplicateLiveBill,
  invoiceFromQuote,
} from "../lib/shop-model.mjs";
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
   note in a real page; this pins the two halves that make it honest. */
test("the panel says what Issue did, and only over a row that exists", async () => {
  const panel = await readFile(
    new URL("../components/shop/invoices-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /Invoice \$\{result\.number\} issued\./, "the success note names the bill");
  assert.match(panel, /kind: "bad", text: result\.message/, "a refusal shows the bridge's message");
  assert.match(
    panel,
    /rows\.some\(\(row\) => row\.number === notice\.number\)/,
    "the note is tied to a row, so a rolled-back issue stops claiming it",
  );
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
   note still said it landed. Both are only ever added, so a union is enough. */
test("the conflict retry carries this page's bills and voids", async () => {
  const sync = await readFile(new URL("../lib/sync.mjs", import.meta.url), "utf8");
  assert.match(sync, /var mineInvoices = \(stateHost\.state\.invoices \|\| \[\]\)\.slice\(\);/);
  assert.match(sync, /var mineVoids = \(stateHost\.state\.voidedInvoices \|\| \[\]\)\.slice\(\);/);
  assert.match(
    sync,
    /stateHost\.state\.invoices = mergeInvoices\(stateHost\.state\.invoices, mineInvoices\);/,
    "the bill is re-added after the adopt",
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
  assert.match(panel, /const replaceOffer = shownNotice\?\.replace;/, "the offer is bound once, for the press");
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
  /* The note replaces itself, so a second press cannot offer a bill it just wrote. */
  assert.match(panel, /text: `Invoice \$\{result\.number\} issued\.`/);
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
