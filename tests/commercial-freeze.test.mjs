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
  assert.match(html, /toast\("Quote sent — set order status back to Pending to change lines"\)/);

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
});

test("the blob asks before Quote Sent goes back to Pending", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /spec\.field === "orderStatus" && next === "Pending" && quoteSentFrozen\(q\)/);
  assert.match(html, /title: "Buyers may hold the old paper"/);
  assert.match(html, /confirmLabel: "Reopen order"/);
  /* The status write lives in the confirm's callback, so Cancel writes nothing. */
  const gate = html.indexOf('title: "Buyers may hold the old paper"');
  const block = html.slice(gate, html.indexOf("return;", gate));
  assert.match(block, /onConfirm: writeIt/);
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
  const writeIt = html.slice(writeItAt, writeItAt + 800);
  assert.match(writeIt, /paintQuoteEditorFields\(q\)/);
});

test("the snapshot carries the freeze, and the panel disables only the paper's half", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /snap\.frozen = quoteSentFrozen\(q\);/);

  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /const frozen = !!snap\.frozen;/);
  assert.match(panel, /data-quote-frozen[\s\S]{0,120}?Quote sent — reopen order status to Pending to change lines\./);
  const locked = (panel.match(/snap\.completedLocked \|\| frozen/g) || []).length;
  assert.ok(locked >= 15, "every frozen control carries the freeze (" + locked + " found)");
  /* The rate slot is money: a different slot rewrites unit prices. */
  assert.match(panel, /rateSets\.find\(\(r\) => r\.selected\)\?\.id \|\| ""\}[\s\S]{0,60}?disabled=\{frozen\}/);

  /* Fulfillment stays open: payment rows, special requests. */
  const payment = panel.slice(
    panel.indexOf('aria-label="Payment amount"') - 700,
    panel.indexOf('aria-label="Payment amount"') + 400,
  );
  assert.match(payment, /disabled=\{snap\.completedLocked\}/);
  assert.doesNotMatch(payment, /frozen/, "payments are not part of the freeze");
  const special = panel.slice(panel.indexOf('aria-label="Special request amount"') - 200, panel.indexOf('aria-label="Special request amount"'));
  assert.doesNotMatch(special, /frozen/, "special requests are not part of the freeze");
});
