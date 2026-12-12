import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { quoteSentFrozen } from "../lib/shop-model.mjs";

/* §6 commercial freeze. Once the paper is out, the buyer-facing half stops
   moving: lines (product, qty, discount), colours, print text and its fee, the
   rate slot, and the buyer pick. Payments, production, delivery, packing / rush
   / shipping and special requests keep moving, because they are fulfillment, not
   the promise the buyer already holds. A completed order is locked harder. */

const SENT = { orderStatus: "Quote Sent", payStatus: "Pending", deliveryStatus: "Pending" };

test("a sent paper is frozen; Pending and completed are not", () => {
  assert.equal(quoteSentFrozen(SENT), true);
  assert.equal(quoteSentFrozen({ ...SENT, orderStatus: "Sent to buyer" }), true, "the old spelling freezes too");
  assert.equal(quoteSentFrozen({ ...SENT, orderStatus: "Pending" }), false);
  assert.equal(
    quoteSentFrozen({ orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered" }),
    false,
    "a completed order is locked harder, not merely frozen",
  );
  assert.equal(quoteSentFrozen(null), false);
  assert.equal(quoteSentFrozen({}), false);
});

test("money and the courier do not unfreeze the paper", () => {
  assert.equal(quoteSentFrozen({ ...SENT, payStatus: "Fully Paid" }), true);
  assert.equal(quoteSentFrozen({ ...SENT, payStatus: "DP paid" }), true);
  assert.equal(quoteSentFrozen({ ...SENT, deliveryStatus: "In transit" }), true);
  assert.equal(quoteSentFrozen({ ...SENT, deliveryStatus: "Booking" }), true);
  assert.equal(quoteSentFrozen({ ...SENT, productionStatus: "Done" }), true);
});

test("the blob stops every frozen writer and says why", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /function sentQuoteBlocksEdit\(\) \{\r?\n    var q = ensureCurrentQuote\(\);\r?\n    var existing = findRecord\(q && q\.id\);\r?\n    if \(!existing \|\| !quoteSentFrozen\(existing\)\) return false;/);
  assert.match(html, /confirmReopenSentQuote\(reopenSentQuoteToPending\)/);
  assert.match(html, /offerReopen: function \(\) \{ return offerReopenSentQuote\(\); \}/);
  assert.doesNotMatch(html, /toast\("Quote sent — set order status back to Pending to change lines"\)/);

  /* Line fields, product, colours, print text / fee / preset, rate slot, buyer. */
  assert.match(html, /function quotationSetLineField\(id, field, raw\) \{\r?\n    var q = ensureCurrentQuote\(\);\r?\n    if \(sentQuoteBlocksEdit\(\)\) return;/);
  assert.match(html, /function setLineProduct\(line, pid\) \{\r?\n    var q = ensureCurrentQuote\(\);\r?\n    if \(sentQuoteBlocksEdit\(\)\) return;/);
  for (const fn of ["applySetLineColor", "applyAddColorway", "applyRemoveColorway", "applySetColorwayQty", "applySetColorwayColor"]) {
    assert.match(
      html,
      new RegExp("function " + fn + "\\([^)]*\\) \\{\\r?\\n    if \\(sentQuoteBlocksEdit\\(\\)\\) return;"),
      fn + " must refuse a frozen quote",
    );
  }
  for (const fn of ["setPrintText", "setPrintFee", "setPrintPreset"]) {
    assert.match(
      html,
      new RegExp(fn + ": function \\([^)]*\\) \\{\\r?\\n        var q = ensureCurrentQuote\\(\\);\\r?\\n        if \\(completedOrderBlocksEdit\\(q\\) \\|\\| sentQuoteBlocksEdit\\(\\)\\)"),
      fn + " must refuse a frozen quote",
    );
  }
  assert.match(html, /setRateSet: function \(id\) \{\r?\n        var wanted = String\(id \|\| ""\);\r?\n        if \(!wanted\) return;\r?\n        if \(sentQuoteBlocksEdit\(\)\) return;/);
  assert.match(html, /pickCustomer: function \(key\) \{\r?\n        var q = ensureCurrentQuote\(\);\r?\n        if \(completedOrderBlocksEdit\(q\) \|\| sentQuoteBlocksEdit\(\)\)/);
  assert.match(html, /addLine: function \(\) \{\r?\n        var q = ensureCurrentQuote\(\);\r?\n        if \(sentQuoteBlocksEdit\(\)\) return;/);
  assert.match(html, /removeLine: function \(id\) \{\r?\n        var q = ensureCurrentQuote\(\);\r?\n        if \(sentQuoteBlocksEdit\(\)\) return;/);
  assert.match(html, /addSpecial: function \(\) \{\r?\n        var q = ensureCurrentQuote\(\);\r?\n        if \(sentQuoteBlocksEdit\(\)\) return;/);
  /* The money is the one write a closed order still takes: a completed record
     passes, a sent paper stays frozen, and the silent lock is asked because the
     guard toasts on any probe. */
  const addPayAt = html.indexOf("addPayment: function () {");
  assert.ok(addPayAt > 0, "addPayment is in the blob");
  assert.match(
    html.slice(addPayAt, addPayAt + 800),
    /if \(!completedOrderLocked\(q\) && sentQuoteBlocksEdit\(\)\)/,
  );
  assert.match(html, /key === "packing" \|\| key === "rushFee" \|\| key === "shipping"\) && sentQuoteBlocksEdit\(\)/);
  assert.match(html, /function markQuoteSentFromCopy\(\)/);
});

test("the blob asks before Quote Sent goes back to Pending", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /spec\.field === "orderStatus" && next === "Pending" && quoteSentFrozen\(q\)/);
  assert.match(html, /title: "Edit a sent quote\?"/);
  assert.match(html, /confirmLabel: "Reopen and edit"/);
  assert.match(html, /confirmReopenSentQuote\(reopenSentQuoteToPending\)/);
  /* The freeze reads the stored record, so the reopen writes Pending there too.
     Draft only = the dialog closes and every edit is still refused until Update. */
  const reopenAt = html.indexOf("function reopenSentQuoteToPending()");
  const reopen = html.slice(reopenAt, html.indexOf("function offerReopenSentQuote()", reopenAt));
  assert.match(reopen, /var rec = findRecord\(q\.id\);/);
  assert.match(reopen, /setQuoteTrackStatus\(q, "order", "Pending", todayISO\(\)\)/);
  assert.match(reopen, /setQuoteTrackStatus\(rec, "order", "Pending", todayISO\(\)\)/);
  /* Copy image can freeze the draft before Update files the record; a locked
     field must still offer the way back. */
  const offerAt = html.indexOf("function offerReopenSentQuote()");
  const offer = html.slice(offerAt, html.indexOf("function sentQuoteBlocksEdit()", offerAt));
  assert.match(offer, /if \(!quoteSentFrozen\(q\) && \(!existing \|\| !quoteSentFrozen\(existing\)\)\) return false;/);
});

test("a React-peel save keeps draft statuses instead of re-reading vanilla selects", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  /* Confirm callbacks update the draft; the hidden #qOrderStatus / #qDeliveryStatus
     selects lag until painted. Reading them on Save was how reopen Pending and
     Mark delivered were stomped back to the pre-confirm value under the peel. */
  const saveAt = html.indexOf("async function saveQuote(opts)");
  assert.ok(saveAt >= 0, "saveQuote is in the blob");
  const save = html.slice(saveAt, html.indexOf("async function saveQuote(opts)") + 3500);
  assert.match(save, /if \(!quotationReactPeelActive\(\)\) \{/);
  assert.match(save, /q\.orderStatus = qEls\.qOrderStatus\.value/);
  assert.match(save, /q\.deliveryStatus = qEls\.qDeliveryStatus\.value/);
  /* writeIt also paints vanilla so a mirror-based reader cannot revive the old value. */
  const writeItAt = html.indexOf("var writeIt = function () {");
  const writeIt = html.slice(writeItAt, html.indexOf("};", writeItAt));
  assert.match(writeIt, /paintQuoteEditorFields\(q\)/);
});

test("a status confirm stamps the live draft, not the copy it opened on", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  /* Mark delivered waits in a dialog, and a sync pull can replace the live draft
     with a fresh copy while that dialog is open. The old body stamped the object
     captured before the dialog, so the editor repainted from the live draft and
     the box fell back to Pending. */
  const writeItAt = html.indexOf("var writeIt = function () {");
  assert.ok(writeItAt >= 0, "quotationSetStatus has its confirm callback");
  const writeIt = html.slice(writeItAt, html.indexOf("};", writeItAt));
  assert.match(writeIt, /var live = ensureCurrentQuote\(\);/);
  assert.match(writeIt, /if \(live !== q && \(!live \|\| !q \|\| live\.id !== q\.id\)\) return;/);
  assert.match(writeIt, /q = live;/);
  /* The swap has to come before the stamp, or the stamp still hits the stale copy. */
  assert.ok(
    writeIt.indexOf("q = live;") < writeIt.indexOf("setQuoteTrackStatus(q,"),
    "the live draft is taken before the status is written",
  );
});

test("copy and download ask before Quote Sent, and Yes is the only stamp", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /function askQuoteSent\(\) \{/);
  assert.match(html, /title: "Set this quote to Quote Sent\?"/);
  assert.match(html, /confirmLabel: "Set Quote Sent"/);
  assert.match(html, /onConfirm: markQuoteSentFromCopy/);
  /* The question is the only way either hand-off reaches the stamp. */
  for (const fn of ["function copyQuoteImage()", "function downloadQuotePng()"]) {
    const at = html.indexOf(fn);
    assert.ok(at > 0, fn + " is in the blob");
    const body = html.slice(at, html.indexOf("\n  function ", at + 10));
    assert.match(body, /askQuoteSent\(\);/, fn + " asks first");
    assert.doesNotMatch(body, /markQuoteSentFromCopy\(\)/, fn + " never stamps on its own");
  }
  /* Already Quote Sent: nothing would change, so no question. */
  assert.match(html, /String\(q\.orderStatus \|\| ""\) === "Quote Sent"\) return;/);
  /* Yes runs Save's own path, not a second copy of it: the buyer, colors and
     print-text guards and the changed-buyer Overwrite question still stand. */
  const stampAt = html.indexOf("function markQuoteSentFromCopy()");
  const stamp = html.slice(stampAt, html.indexOf("function copyQuoteImage()", stampAt));
  assert.match(stamp, /saveQuoteFromButton\(null, true\)/);
  const saveFromAt = html.indexOf("function saveQuoteFromButton(trigger, markSent) {");
  assert.ok(saveFromAt > 0, "one Save path serves the button and the send confirm");
  /* Top level, beside saveQuote. Inside wireQuote the send confirm cannot see it:
     that shipped once and Yes threw "saveQuoteFromButton is not defined". */
  assert.ok(saveFromAt > html.indexOf("async function saveQuote(opts)"), "defined after saveQuote");
  assert.ok(saveFromAt < html.indexOf("function loadRecord(id)"), "and outside the button wiring");
  const saveFrom = html.slice(saveFromAt, saveFromAt + 1400);
  assert.match(saveFrom, /if \(!requireBuyer\(\)\) return;/);
  assert.match(saveFrom, /if \(!requireColors\(\)\) return;/);
  assert.match(saveFrom, /if \(!requirePrintTexts\(\)\) return;/);
  assert.match(saveFrom, /void saveQuote\(\{ markSent: mark \}\)/);
  assert.match(saveFrom, /void saveQuoteAsNew\(\{ markSent: mark \}\)/);
  assert.match(html, /saveQuoteFromButton\(this, false\)/, "the button runs the same path");
  /* saveQuote stamps the status in the same record write, after every field read. */
  const sentAt = html.indexOf("if (opts.markSent) {");
  assert.ok(sentAt > 0, "saveQuote stamps the status it files");
  const sent = html.slice(sentAt, sentAt + 400);
  assert.match(sent, /setQuoteTrackStatus\(q, "order", "Quote Sent", todayISO\(\)\)/);
  assert.match(sent, /qEls\.qOrderStatus\.value = q\.orderStatus/);
  assert.match(sent, /syncStatusDateFields\(q\)/);
});

test("the snapshot carries the freeze, and the panel disables only the paper's half", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /snap\.frozen = quoteSentFrozen\(q\);/);

  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /const frozen = !!snap\.frozen;/);
  assert.match(panel, /data-quote-frozen[\s\S]{0,400}?Quote sent — the paper is out\./);
  /* One press that always works, whatever is disabled: it asks the same dialog. */
  assert.match(panel, /data-quote-reopen[\s\S]{0,60}?offerReopen\(\)/);
  assert.match(panel, /offerReopen/);
  const locked = (panel.match(/snap\.completedLocked \|\| frozen/g) || []).length;
  assert.ok(locked >= 5, "the text and fee fields carry the freeze (" + locked + " found)");

  /* A press on a frozen button has to reach the blob, or the reopen dialog never
     opens: a disabled button fires nothing. The paper's buttons stay pressable
     while frozen and the guard answers with the dialog (pinned above); a completed
     order stays fully disabled. */
  for (const label of ["Remove line", "Remove special request"]) {
    const at = panel.indexOf('aria-label="' + label + '"');
    assert.ok(at > 0, label + " is in the panel");
    const before = panel.slice(at - 260, at);
    assert.match(before, /disabled=\{snap\.completedLocked\}/, label + " stays pressable while frozen");
    assert.doesNotMatch(before, /frozen/, label + " must not swallow the press");
  }
  /* The payments box is the one thing a closed order leaves writable: its rows
     answer to `moneyOpen`, its add button to `canAddPayment`. Remove sits on the
     completed lock as well; the test below pins that pair. */
  /* The add button is pressable whenever the ledger has room, so a frozen paper
     answers through the reopen dialog and a completed one through the blob. */
  assert.match(panel, /disabled=\{!snap\.canAddPayment\}\s*onClick=\{\(\) => q\?\.addPayment\(\)\}/);
  assert.match(panel, /const moneyOpen = !frozen \|\| !!snap\.completedLocked;/, "the money opens on a closed order");
  const addLine = panel.indexOf("Add line");
  assert.match(panel.slice(addLine - 260, addLine), /disabled=\{snap\.completedLocked\}/, "Add line answers through the guard");
  const addSpecial = panel.indexOf("Add special request");
  assert.match(panel.slice(addSpecial - 220, addSpecial), /disabled=\{snap\.completedLocked\}/, "Add special request too");
  /* The rate slot is money: a different slot rewrites unit prices. Picking one
     while frozen asks through setRateSet's guard. */
  assert.match(panel, /rateSets\.find\(\(r\) => r\.selected\)\?\.id \|\| ""\}[\s\S]{0,60}?disabled=\{snap\.completedLocked\}/);

  /* Fees, specials, and payments sit on the paper — locked with the freeze.
     Notes for the buyer stay open (completed lock only). */
  assert.match(panel, /disabled=\{!moneyOpen\}\s*\n\s*aria-label="Payment amount"/);
  assert.match(panel, /disabled=\{snap\.completedLocked \|\| frozen\}\s*\n\s*aria-label="Special request amount"/);
  assert.match(panel, /disabled=\{snap\.completedLocked \|\| frozen\}\s*\n\s*aria-label=\{key === "rushFee"/);
  const notesAt = panel.indexOf("value={snap.notes}");
  assert.ok(notesAt > 0, "buyer notes textarea is in the panel");
  const notes = panel.slice(notesAt - 120, notesAt + 80);
  assert.match(notes, /disabled=\{snap\.completedLocked\}/);
  assert.doesNotMatch(notes, /frozen/, "buyer notes stay editable while frozen");
});

/* A completed order's payments box opens so a short ledger can be settled in it,
   and the server refuses any drop in the paid total (`quotePaymentsSettle`). A
   Remove there would come back on the reply and the button would look broken, so
   it is disabled; Add stays open, because money is the one write a closed order
   accepts. */
test("a completed order settles money in its payments box and cannot remove a row", async () => {
  const panel = await readFile(
    new URL("../components/shop/quotation-panel.tsx", import.meta.url),
    "utf8",
  );
  const removeAt = panel.indexOf('aria-label="Remove payment"');
  assert.ok(removeAt > 0, "the Remove payment button is where it was");
  const button = panel.slice(panel.lastIndexOf("<Button", removeAt), removeAt);
  assert.match(
    button,
    /disabled=\{!moneyOpen \|\| snap\.completedLocked\}/,
    "a closed order cannot remove a payment row",
  );
  assert.match(
    panel,
    /disabled=\{!snap\.canAddPayment\}/,
    "and Add follows the ledger, so money can still land",
  );
  /* The un-peeled list applies the same rule through the stored record. */
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(
    html,
    /aria-label=\\"Remove payment\\"" \+ \(locked \? " disabled" : ""\)/,
    "the vanilla list disables its Remove button on a locked record",
  );
});

/* eddyb is the admin, so a closed order opens for it: the guard returns false for
   that role, Save updates the record instead
   of offering the copy. The server makes the same decision from the session role,
   so the page and the store cannot drift, and a page that claims the role without
   that session is refused by the merge. */
test("the admin role may open a closed order, and Save updates it", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(
    html,
    /function closedOrderEditable\(\) \{\r?\n\s+return shopAccessRole === "eddyb";/,
    "one helper names the exception",
  );
  assert.match(
    html,
    /function completedOrderLocked\(q\) \{[\s\S]{0,160}?return !closedOrderEditable\(\);/,
    "the edit guard answers it",
  );
  assert.match(
    html,
    /function quoteIsLocked\(q\) \{\r?\n\s+return isCompleted\(q\);/,
    "the agreed price stays locked for every role",
  );
  /* Save must write, not duplicate: the button used to turn into Duplicate quote. */
  assert.match(html, /if \(editorClosedLocked\(\)\) return "Duplicate quote";/);
  assert.match(html, /if \(editorClosedLocked\(\)\) \{ void duplicateCompletedQuote\(\); return; \}/);
  assert.match(html, /completedLocked: editorClosedLocked\(\),/);
  assert.match(html, /closedOrderAdmin: loadedRecordIsCompleted\(\) && closedOrderEditable\(\),/);
  /* Save must reach the write: `saveQuoteFromButton` allows the admin, so the
     deeper guard in `saveQuote` answers the same lock. Judged by the record alone
     it refused that save and snapped the draft back to the stored one. */
  const saveAt = html.indexOf("async function saveQuote(opts)");
  assert.ok(saveAt > 0, "the save is still there");
  const save = html.slice(saveAt, saveAt + 1200);
  assert.match(save, /if \(editorClosedLocked\(\)\) \{/, "the save answers the editor's lock");
  assert.equal(save.includes("isCompleted(existing)"), false, "and holds no closed-order guard of its own");

  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /data-quote-admin-closed/, "the panel says the order is closed");

  /* The server half: the role comes from the session row, and the merge is the one
     place that acts on it. A payload field would be a claim any client can send. */
  const route = await readFile(new URL("../app/api/state/write/route.ts", import.meta.url), "utf8");
  assert.match(route, /const role = await readSessionRole\(request\);/);
  assert.match(route, /writeState\(checked\.state, expected, role \?\? ""\)/);
  const state = await readFile(new URL("../lib/state.ts", import.meta.url), "utf8");
  assert.match(state, /allowClosed: role === "eddyb"/);
  const model = await readFile(new URL("../lib/shop-model.mjs", import.meta.url), "utf8");
  assert.match(model, /var allowClosed = !!\(opts && opts\.allowClosed\);/, "the merge owns the exception");
  assert.match(
    model,
    /if \(allowClosed\) \{\r?\n\s+if \(!incomingById\.has\(prior\.id\)\) incomingById\.set\(prior\.id, prior\);\r?\n\s+return;/,
    "and a closed record left out still stays",
  );
});

/* The four status dropdowns are the other way a record's word moves. A completed
   order is refused before the draft is touched, in the one function both the
   vanilla selects and the React bridge call. */
/* The agreed price is the one thing the exception must not open. `quoteIsLocked`
   feeds `syncDerivedLinePrices`, so a role inside it would derive every unit
   price from the slot on the next paint, and Update quote would write them down
   as if the buyer had agreed. The admin types a price instead: the box opens, the
   promise is not rewritten. */
test("the admin types a closed order's price, and the page never derives one", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");

  /* One price rule, and it asks the record only. */
  const price = html.slice(
    html.indexOf("function quoteIsLocked(q)"),
    html.indexOf("function productForQuoteLine("),
  );
  assert.match(price, /return isCompleted\(q\);/, "the price lock is the record");
  assert.equal(price.includes("closedOrderEditable"), false, "the role stays out of it");

  /* The paint that follows a load derives prices only for an open order. */
  const sync = html.slice(
    html.indexOf("function syncDerivedLinePrices(quote)"),
    html.indexOf("function quotePriceSlotLabel("),
  );
  assert.match(
    sync,
    /applyDerivedUnitPrices\(quote, quoteIsLocked\(quote\),/,
    "the lock is passed, not the role",
  );
  assert.equal(sync.includes("closedOrderEditable"), false, "opening a closed order moves no price");

  /* The box: open for the admin, shut by the lock for everyone else, and the
     derived-price branch below cannot shut the admin's box again. */
  const box = html.slice(
    html.indexOf("function lineUnitPriceReadOnly(line, quote)"),
    html.indexOf("function rateIsDirty()"),
  );
  const open = box.indexOf("if (quoteIsLocked(quote) && closedOrderEditable()) return false;");
  const shut = box.indexOf("if (quoteIsLocked(quote)) return true;");
  assert.ok(open > 0, "the admin's box opens on a closed order");
  assert.ok(shut > open, "and the lock still shuts it for the other role");

  /* The hint follows the same lock, so the figure still reads as the agreed one. */
  const hint = html.slice(
    html.indexOf("function unitPriceHint(line, quote)"),
    html.indexOf("function syncShownUnitPrice("),
  );
  assert.match(hint, /var locked = quoteIsLocked\(quote\);/, "the hint asks the price lock");
  assert.match(hint, /Agreed price/, "so a closed order still reads Agreed price");

  /* A typed price is the only one that moves: the guard answers the admin's box
     with false, so the input writes the line and Update quote records it. */
  const writerAt = html.indexOf('else if (f === "unitPrice")');
  assert.ok(writerAt > 0, "the unit price writer is still there");
  const writer = html.slice(writerAt, writerAt + 500);
  assert.match(writer, /line\.unitPrice = Math\.max\(0, num\(el\.value, 0\)\);/, "the typed price lands on the line");
});

/* The buyer-swap question was the other guard that read the record alone. It
   skipped a closed order, which was harmless while Save refused one; the admin's
   Save now writes that record, so a new name on screen would go in with no
   question. A closed order asks it for the admin and stays skipped for kmlabs. */
test("the admin's buyer change on a closed order still asks the Overwrite question", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const swap = html.slice(
    html.indexOf("function buyerSwapOnSavedQuote()"),
    html.indexOf("function loadedRecordIsCompleted()"),
  );
  assert.ok(swap.length > 0, "the buyer-swap guard is still there");
  assert.match(
    swap,
    /if \(!existing \|\| \(isCompleted\(existing\) && !closedOrderEditable\(\)\)\) return null;/,
    "a closed order asks the Overwrite question for the admin, and stays skipped for the other role",
  );
  /* The question stands between the button and the write. */
  const button = html.slice(
    html.indexOf("function saveQuoteFromButton("),
    html.indexOf("function loadRecord("),
  );
  assert.match(button, /var swap = buyerSwapOnSavedQuote\(\);/, "Update quote asks it first");
  assert.match(button, /void saveQuote\(\{ markSent: mark \}\)/, "and Overwrite writes the record");
});

test("a completed order's status dropdowns are refused, payment included", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("function quotationSetStatus(kind, value) {");
  assert.ok(start > 0, "quotationSetStatus is in the blob");
  const writeAt = html.indexOf("setQuoteTrackStatus(q,", start);
  assert.ok(writeAt > start, "it writes through the track wrapper");
  const head = html.slice(start, writeAt);
  assert.match(head, /if \(completedOrderBlocksEdit\(q\)\) \{/, "a closed order is refused first");
  assert.match(head, /return;/, "and the refusal returns before any write");

  /* The vanilla selects refuse in their own handler too, before the draft moves. */
  const loopAt = html.indexOf('qEls[pair[0]].addEventListener("change"');
  assert.ok(loopAt > 0, "the vanilla select handler is in the blob");
  const loop = html.slice(loopAt, html.indexOf("setQuoteTrackStatus(q, pair[2]", loopAt));
  assert.match(loop, /completedOrderBlocksEdit\(q\)/, "the vanilla dropdown refuses a closed order");
});
