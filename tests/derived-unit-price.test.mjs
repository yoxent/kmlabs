import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  applyDerivedUnitPrices,
  deriveRates,
  derivedUnitPriceFrom,
  pieceCost,
  sellingPrice,
} from "../lib/shop-model.mjs";

/* An open order's unit price is the suggested selling price at that order's
   rate slot, and it is read-only. A completed order keeps the price that was
   agreed. Discount stays the way a buyer pays less. These tests cover the
   model; the client wiring is checked against the source below, because the
   page is one plain script. */

const PLA = { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 };

function product(extra) {
  return Object.assign({
    id: "p1",
    name: "Thing",
    parts: [{ id: "a", name: "Body", minutes: 30, materialId: "pla", grams: 20 }],
    batchQuantity: 1,
    successfulQuantity: 1,
    laborCost: 0,
    roundPrice: true,
  }, extra || {});
}

const low = deriveRates({ filaments: [PLA], targetMarkupPct: 25 }); // was 20% margin
const high = deriveRates({ filaments: [PLA], targetMarkupPct: 100 }); // was 50%

function suggested(p, rates) {
  return Math.round(sellingPrice(p, pieceCost(p, rates)) * 100) / 100;
}

test("selling price rounds to the nearest peso only when the product asks", () => {
  const totals = { priceAtMargin: 188.808888, totalLoss: false };
  assert.equal(sellingPrice({ roundPrice: true }, totals), 189);
  assert.equal(sellingPrice({ roundPrice: false }, totals), 188.808888);
  assert.ok(Number.isNaN(sellingPrice({ roundPrice: true }, { totalLoss: true, priceAtMargin: 10 })));
});

test("a draft line's price equals the suggested price at its slot", () => {
  const p = product();
  const line = { productId: "p1", unitPrice: 1 };
  assert.equal(derivedUnitPriceFrom(line, p, low), suggested(p, low));
  const quote = { lines: [line] };
  const moved = applyDerivedUnitPrices(quote, false, (l) => derivedUnitPriceFrom(l, p, low));
  assert.equal(moved, 1);
  assert.equal(quote.lines[0].unitPrice, suggested(p, low));
});

test("switching a slot moves the price", () => {
  const p = product();
  const quote = { lines: [{ productId: "p1", unitPrice: 0 }] };
  applyDerivedUnitPrices(quote, false, (l) => derivedUnitPriceFrom(l, p, low));
  const first = quote.lines[0].unitPrice;
  const moved = applyDerivedUnitPrices(quote, false, (l) => derivedUnitPriceFrom(l, p, high));
  assert.equal(moved, 1);
  assert.notEqual(quote.lines[0].unitPrice, first);
  assert.equal(quote.lines[0].unitPrice, suggested(p, high));
});

test("a locked order's price does not move when its slot's figures change", () => {
  const quote = { lines: [{ productId: "p1", unitPrice: 179 }] };
  const moved = applyDerivedUnitPrices(quote, true, () => 290);
  assert.equal(moved, 0);
  assert.equal(quote.lines[0].unitPrice, 179);
});

test("a line with no product keeps its typed price", () => {
  const quote = {
    lines: [
      { productId: "p1", unitPrice: 1 },
      { productId: "", unitPrice: 42 },
    ],
  };
  const p = product();
  const moved = applyDerivedUnitPrices(quote, false, (l) => derivedUnitPriceFrom(l, l.productId ? p : null, low));
  assert.equal(moved, 1);
  assert.equal(quote.lines[0].unitPrice, suggested(p, low));
  assert.equal(quote.lines[1].unitPrice, 42);
});

test("a deleted product keeps its typed price", () => {
  const line = { productId: "gone", unitPrice: 75 };
  assert.equal(derivedUnitPriceFrom(line, null, low), null);
  const quote = { lines: [line] };
  assert.equal(applyDerivedUnitPrices(quote, false, (l) => derivedUnitPriceFrom(l, null, low)), 0);
  assert.equal(quote.lines[0].unitPrice, 75);
});

test("a total-loss batch gets no derived price", () => {
  const lossy = product({ batchQuantity: 4, successfulQuantity: 0 });
  const line = { productId: "p1", unitPrice: 80 };
  assert.equal(pieceCost(lossy, low).totalLoss, true);
  assert.equal(derivedUnitPriceFrom(line, lossy, low), null);
  const quote = { lines: [line] };
  assert.equal(applyDerivedUnitPrices(quote, false, (l) => derivedUnitPriceFrom(l, lossy, low)), 0);
  assert.equal(quote.lines[0].unitPrice, 80);
});

test("an unchanged derived price is not counted as a move", () => {
  const p = product();
  const price = suggested(p, low);
  const quote = { lines: [{ productId: "p1", unitPrice: price }] };
  assert.equal(applyDerivedUnitPrices(quote, false, () => price), 0);
});

test("a price without peso rounding is kept to the centavo", () => {
  const p = product({ roundPrice: false });
  const rates = deriveRates({ filaments: [PLA], targetMarkupPct: 29.87012987012987 }); // was 23% margin
  const raw = sellingPrice(p, pieceCost(p, rates));
  const price = derivedUnitPriceFrom({ productId: "p1" }, p, rates);
  assert.equal(price, Math.round(raw * 100) / 100);
  assert.equal(price, 25.97);
});

const html = await readFile("webapp/index.html", "utf8");
const record = await readFile("lib/record.ts", "utf8");
const ordersView = await readFile("lib/view-orders.mjs", "utf8");

function fnBody(source, signature) {
  const start = source.indexOf("function " + signature);
  assert.ok(start > 0, "missing function " + signature);
  const next = source.indexOf("\n  function ", start + 10);
  return source.slice(start, next > 0 ? next : start + 800);
}

test("a locked order's hint is the agreed price, not the suggestion", () => {
  const hint = fnBody(html, "unitPriceHint(line, quote)");
  assert.ok(hint.indexOf("quoteIsLocked") < hint.indexOf("Suggested price at "), "the lock is decided before the suggestion");
  assert.match(hint, /Agreed price/);
  assert.match(hint, /After the discount/, "a discount is named when the box is no longer the suggested price");
  assert.ok(hint.indexOf("unitPriceIsDiscounted") < hint.indexOf("Suggested price at "), "the discount is decided before the plain suggestion");
});

/* The completed rule reads the stored paid word in both copies. A short ledger
   does not reopen a closed order: the order stays closed as its record says, and
   the payments box is the one field left writable, so the money can be settled. */
test("the completed rule reads the stored paid word, in both live copies", () => {
  const client = fnBody(html, "isCompleted(q)");
  const locked = fnBody(html, "quoteIsLocked(q)");
  const orders = fnBody(ordersView, "isCompleted(q)");
  for (const [name, body] of [["isCompleted", client], ["view-orders", orders]]) {
    assert.match(body, /q\.payStatus === "Fully Paid" \|\| q\.payStatus === "Paid"/, name + " reads the stored word");
    assert.match(body, /orderStatus === "Quote Sent"/, name + " keeps the sent order");
    assert.match(body, /orderStatus === "Sent to buyer"/, name + " keeps the old name");
    assert.match(body, /deliveryStatus === "Delivered"/, name + " keeps the delivery");
    assert.equal(body.includes("effectivePayStatus"), false, name + " must not derive the word");
  }
  assert.match(locked, /isCompleted\(q\)/, "quoteIsLocked is one rule, not a second copy");
  assert.ok(!client.includes("productionStatus"), "production being done is not part of the lock");
  /* The third copy in `lib/record.ts` ran on no route; it stays cut. */
  assert.doesNotMatch(record, /function isCompleted/, "record.ts holds no dead copy");
});

/* The money rule must not travel. Stock, an import file and the calendar ask
   whether the work is closed, not whether the balance is settled: a delivered
   order has left the schedule, and a file must not overwrite it. */
test("stock, import and the calendar keep the closed-work reader", async () => {
  const { readFile } = await import("node:fs/promises");
  const model = await readFile(new URL("../lib/shop-model.mjs", import.meta.url), "utf8");
  const closed = fnBody(model, "quoteIsCompleted(q)");
  assert.match(closed, /payStatus === "Fully Paid"/, "the stored word, for closed work");
  assert.equal(closed.includes("effectivePayStatus"), false, "the derived word stays out of it");

  const imports = fnBody(html, "importBlockers(incomingState)");
  assert.match(imports, /state\.quotes\.filter\(quoteIsCompleted\)/, "an import protects a short-ledger delivered order");
  assert.equal(imports.includes("completedRecords()"), false, "not the editor's rule");

  const chip = fnBody(html, "calendarEventButton(q, kind, iso, text, title)");
  assert.match(chip, /q\.deliveryStatus === "Delivered" \|\| isCompleted\(q\)/, "a delivered chip is not draggable");
  const start = fnBody(html, "calDragStart(btn, ev)");
  assert.match(start, /q\.deliveryStatus === "Delivered" \|\| isCompleted\(q\)\) return;/, "and a drag cannot start on one");
  const run = fnBody(html, "moveProductionRun(quoteId, fromIso, toIso)");
  assert.match(run, /Delivered order /, "a delivered run says why it cannot move");
});

test("a completed order's status controls refuse to write, and open orders still save", () => {
  /* A completed order is locked. Both controls must check the lock before
     touching the draft, and put the screen back to the stored value. A guard
     placed after the mutation would leave an unsaved edit on screen. */
  const body = fnBody(html, "completedOrderBlocksEdit(q)");
  const quiet = fnBody(html, "completedOrderLocked(q)");
  assert.match(quiet, /isCompleted\(existing\)/, "the lock is the three-status rule on the stored record");
  assert.equal(quiet.includes("toast"), false, "the quiet check never speaks");
  assert.match(body, /completedOrderLocked\(q\)/, "the guard asks the quiet check first");
  assert.match(body, /cannot be changed/, "and only then says so");

  /* The paint path takes the quiet check: a repaint must not report a refusal the
     shop never asked for. */
  for (const paint of ["renderPayments(q, opts)", "syncPaymentLedger(q)"]) {
    const paintBody = fnBody(html, paint);
    assert.match(paintBody, /completedOrderLocked\(q\)/, paint + " takes the quiet lock");
    assert.equal(paintBody.includes("completedOrderBlocksEdit"), false, paint + " must not toast");
  }
  const ask = fnBody(html, "askQuoteSent()");
  assert.match(ask, /completedOrderBlocksEdit\(q\)/, "a press still answers");
  /* Save answers with the same rule, so the button and the dropdowns cannot
     disagree about a closed order. */
  const saveAt = html.indexOf("async function saveQuote(opts)");
  assert.ok(saveAt > 0, "saveQuote exists");
  const save = html.slice(saveAt, saveAt + 1500);
  assert.match(save, /if \(editorClosedLocked\(\)\) \{/, "the save takes the editor's lock, record and role");
  assert.match(body, /cannot be changed/, "and it says so");
  for (const removed of ["statusDates =", "orderStatus =", "unitPrice", "savedAt ="]) {
    assert.equal(body.includes(removed), false, "the block must not write " + removed);
  }

  /* Both handlers consult it, and both put the field back. */
  const handlers = html.slice(
    html.indexOf('["qOrderStatus", "orderStatus", "order"'),
    html.indexOf("/* Totals and the line's own labels follow the quantity"),
  );
  assert.equal((handlers.match(/completedOrderBlocksEdit\(q\)/g) || []).length, 2,
    "the dropdown and the date box both refuse");
  assert.equal((handlers.match(/renderQuoteEditor\(\)/g) || []).length, 2,
    "and both restore what is stored");
  assert.equal(handlers.includes("saveStatusesToDeliveredRecord"), false,
    "the write-through is gone");
});

test("a completed order's colour-set date refuses to move, for both roles", () => {
  /* The date box on a colour set is a schedule write, and a completed order's
     schedule is left as it was painted there. The refusal is role-blind on
     purpose: the admin may correct the paper, not move production. */
  const body = fnBody(html, "setProductionSetDate(quoteId, printKeys, value)");
  const guard = body.indexOf("refuseClosedOrderWrite(q)");
  assert.ok(guard > 0, "the completed record is refused");
  assert.ok(
    guard < body.indexOf("clearProductionSetSchedule"),
    "the refusal comes before an empty day clears a colour set",
  );
  assert.ok(
    guard < body.indexOf("upsertProductionSetSchedule"),
    "and before a date is written",
  );
  assert.ok(guard < body.indexOf("commit()"), "nothing is committed on a closed order");
  assert.equal(body.includes("closedOrderEditable"), false, "no role reopens the schedule");
  assert.equal(body.includes("cannot be changed"), false, "and keeps no copy of the words");
});

/* Four older schedule writers sat behind the board with no completion guard: a
   closed order's booked day could still move (`setProductionDate`), its minutes
   could be rewritten (`setProductionMinutes`), and a row could be added
   (`addProductionDate`) or dropped (`removeProductionDate`). All four call one
   refusal now, before they read a value or write one, for every role. */
test("the four board schedule writers refuse a completed order, for both roles", () => {
  /* Each row: the writer, the line that would write, and the first read it must
     come before. */
  const writers = [
    ["setProductionDate(quoteId, entryId, value)", "entry.date =", "productionDateRefusal("],
    ["setProductionMinutes(quoteId, entryId, value)", "q.production[i].minutes =", "Array.isArray(q.production)"],
    ["removeProductionDate(quoteId, entryId)", "q.production = q.production.filter", "Array.isArray(q.production)"],
    ["addProductionDate(quoteId)", "q.production.push", "q.deliveryDate"],
  ];
  for (const [signature, write, read] of writers) {
    const body = fnBody(html, signature);
    const guard = body.indexOf("refuseClosedOrderWrite(q)");
    assert.ok(guard > 0, signature + " refuses the completed record");
    assert.ok(guard < body.indexOf(read), signature + " refuses before it reads " + read);
    assert.ok(guard < body.indexOf(write), signature + " refuses before " + write);
    assert.ok(
      guard < body.indexOf("commit()"),
      signature + " commits nothing on a closed order",
    );
    assert.equal(body.includes("closedOrderEditable"), false,
      signature + " has no role that reopens the record");
    assert.equal(body.includes("cannot be changed"), false,
      signature + " keeps no copy of the words");
  }

  /* The refusal is one helper, so the words and the test cannot drift between
     five writers. The editor's own guard keeps its copy, because it answers to
     the role and this one does not. */
  const helper = fnBody(html, "refuseClosedOrderWrite(q)");
  assert.match(helper, /quoteIsCompleted\(q\)/, "the helper asks the closed rule");
  assert.match(helper, /cannot be changed/, "and says why");
  assert.equal(helper.includes("closedOrderEditable"), false, "no role reopens it");
  assert.equal(helper.includes("commit()"), false, "the helper writes nothing");

  /* The minutes box keeps whatever was typed unless the board repaints, so the
     refusal paints the stored figure back before it returns. */
  const minutes = fnBody(html, "setProductionMinutes(quoteId, entryId, value)");
  assert.match(
    minutes,
    /if \(refuseClosedOrderWrite\(q\)\) \{ renderProduction\(\); return; \}/,
    "the minutes refusal puts the stored figure back",
  );
});

/* The blob's own production table is the no-peel surface. It painted the old day
   row, its remove button and each colour set's day enabled on a closed order, so
   a press went to a writer that refused and the row still looked alive. They are
   painted shut now, with the reason the React view carries, for every role. */
test("the blob's production table paints its dates shut on a completed order", () => {
  const dates = fnBody(html, "productionDatesHtml(q)");
  assert.match(dates, /var closed = quoteIsCompleted\(q\)/, "the old row asks the record");
  assert.match(
    dates,
    /var shutAttr = shutControl\(closed, CLOSED_DAY_WORDS\)/,
    "the reason is the closed order's, not a missing delivery date",
  );
  /* The attribute sits in each control's own markup, so it cannot land on a
     different element. */
  assert.match(
    dates,
    /aria-label=\\"Legacy production date\\"" \+ shutAttr/,
    "the old day is shut",
  );
  assert.match(
    dates,
    /aria-label=\\"Remove legacy production date\\"" \+ shutAttr/,
    "and its remove button is shut",
  );
  assert.equal(dates.includes("closedOrderEditable"), false, "no role reopens the row");

  const setDate = fnBody(html, "productionSetDateInput(q, printKeys)");
  assert.match(
    setDate,
    /var closed = quoteIsCompleted\(q\)/,
    "the colour-set day asks the record too",
  );
  assert.match(
    setDate,
    /\+ shutControl\(closed, CLOSED_DAY_WORDS\)/,
    "and is shut for the same reason",
  );
  /* One reason at a time: a stale closed box must not carry the stale hint as
     well, or the first title wins and a closed order reads as a warning. */
  assert.match(setDate, /\(stale && !closed \?/, "the stale hint gives way to the closed reason");
  assert.equal(
    setDate.includes("closedOrderEditable"),
    false,
    "no role reopens the colour-set day",
  );

  /* One sentence, one builder: the shut controls cannot drift apart, and the helper
     is what turns a reason into the attribute. */
  assert.equal(
    (html.match(/the schedule stays as issued/g) || []).length,
    1,
    "the schedule's reason is written once",
  );
  const shut = fnBody(html, "shutControl(shut, why)");
  assert.match(shut, /return shut \? " disabled title=/, "the helper builds the attribute");
  assert.match(shut, /esc\(why\)/, "and takes the reason it is given");
});

/* The last two controls the blob's table left live on a closed order: the status
   select, and both print boxes (the per-colour-set box and the By Color run box,
   which is one tick over many owners). The writers refuse already; the paint now
   says so, for every role, as the React board does. */
test("the blob's production table shuts its status and print boxes on a completed order", () => {
  const status = fnBody(html, "productionStatusSelect(q, scope)");
  assert.match(status, /quoteIsCompleted\(q\)/, "the status select asks the record");
  assert.match(
    status,
    /shutControl\(quoteIsCompleted\(q\), CLOSED_PRESS_WORDS\)/,
    "and is drawn shut with the reason",
  );
  assert.match(status, /\+ shut \+ ">"/, "the attribute reaches the select's own tag");
  assert.equal(status.includes("closedOrderEditable"), false, "no role reopens the select");

  const color = fnBody(html, "productionColorHtml(q, line)");
  assert.match(color, /quoteIsCompleted\(q\)/, "the colour set's box asks the record");
  assert.match(
    color,
    /shutControl\(quoteIsCompleted\(q\), CLOSED_PRESS_WORDS\)/,
    "and is drawn shut with the same words",
  );
  assert.equal(color.includes("closedOrderEditable"), false, "no role reopens the box");

  /* One box over many owners: it stays live while one owner is still open. */
  const run = fnBody(html, "productionRunShut(owners)");
  assert.match(run, /quoteIsCompleted\(owner\.quote\)/, "the run box asks each owner");
  assert.match(run, /owners\.every\(/, "and shuts only when every owner is closed");
  assert.equal(run.includes("closedOrderEditable"), false, "no role reopens the run box");
  assert.ok(
    html.includes("+ shutControl(productionRunShut(owners), CLOSED_PRESS_WORDS)"),
    "and the run box's markup carries that answer",
  );
  assert.equal(
    (html.match(/Completed orders cannot be changed/g) || []).length,
    1,
    "the press words are written once",
  );
});

test("the client prices a line from its slot after the slot is applied", () => {
  const body = fnBody(html, "applyRateSetToQuote(setId)");
  const slotAt = body.indexOf("q.rateSetId = set.id");
  const syncAt = body.indexOf("syncDerivedLinePrices");
  assert.ok(slotAt > 0, "choosing a slot names it on the quote on screen");
  assert.ok(syncAt > slotAt, "the preview price follows the slot that was just chosen");
  assert.equal(body.includes("save()"), false, "the preview is not written");
  assert.equal(body.includes("commit()"), false, "the preview is not committed");
  assert.equal(body.includes("renderOrders()"), false, "the Orders totals stay as they are");
});

test("Update quote is what records the previewed slot", () => {
  const save = fnBody(html, "saveQuote(opts)");
  const commitAt = save.indexOf("commitPreviewedRate");
  const captureAt = save.indexOf("captureMissingLineCosts");
  assert.ok(commitAt > 0 && captureAt > commitAt, "the slot is recorded before the snapshot is filled");
  const commit = fnBody(html, "commitPreviewedRate(q)");
  assert.match(commit, /recostQuoteAtSet/, "recording the slot recalculates the cost");
  assert.match(commit, /nextId === prevId/, "the same slot is not recosted again");
});

test("the unit price field is read-only when the price is derived, and the write is refused", () => {
  assert.match(html, /Suggested price at /);
  const labelAt = html.indexOf(">Unit price");
  assert.ok(labelAt > 0, "the unit price field is still labelled Unit price");
  const field = html.slice(labelAt, labelAt + 1100);
  assert.match(field, /readonly/, "a derived price is read-only, not a disabled input");
  assert.match(field, /sect-tip-box/, "the price note is a tooltip, not a line under the field");
  assert.equal(field.includes("unit-price-hint"), false);
  const writeAt = html.indexOf('else if (f === "unitPrice")');
  assert.ok(writeAt > 0, "the unit price writer is still there");
  const writer = html.slice(writeAt, writeAt + 500);
  const guard = writer.indexOf("lineUnitPriceReadOnly");
  const assign = writer.indexOf("line.unitPrice =");
  assert.ok(guard > 0 && assign > guard, "a derived line refuses a stale write");
});

test("a catalog line is read-only before a slot is chosen", () => {
  const body = fnBody(html, "lineUnitPriceReadOnly(line, quote)");
  assert.match(body, /quoteIsLocked\(quote\)/, "a completed order stays read-only");
  assert.match(body, /derivedUnitPrice\(line, quote\) !== null/, "a priced line stays read-only");
  assert.match(body, /productForQuoteLine\(line, quote\)/, "a catalog line is read-only even with no slot");
  assert.match(body, /totalLoss/, "a total-loss batch stays editable");
  assert.equal(body.includes("line.unitPrice ="), false, "read-only does not write a new price");
});

test("opening a quote that names no slot does not write its price", () => {
  /* A quote with no slot keeps the price that was typed. Deriving from the
     toolbar would preview a rate nobody picked, and writing it would change
     the Customers totals before Update quote. */
  const price = fnBody(html, "derivedUnitPrice(line, quote)");
  assert.match(price, /if \(!id\) return null/);
  const body = fnBody(html, "renderQuoteLines()");
  assert.equal(body.slice(0, 500).includes("save()"), false, "redrawing the lines does not save the order");
  assert.equal(body.slice(0, 500).includes("commit()"), false, "redrawing the lines does not commit the order");
});

test("the quote line's product list is a search box", () => {
  const body = fnBody(html, "renderQuoteLines()");
  assert.match(body, /data-product-search/);
  assert.equal(body.includes("data-lf=\"productId\""), false, "the item field is no longer a native select");
  const rows = fnBody(html, "productPickRows(query)");
  assert.match(rows, /productsByName\(state\.products\)/);
  assert.match(rows, /productNameMatches\(p\.name, query\)/);
  assert.equal(rows.includes("Custom item"), false, "the list is only the catalog");
});

test("the client does not declare its own sellingPrice", () => {
  /* The model is injected into the same strict script. A second declaration
     would fail the whole page at parse time. */
  assert.equal(html.includes("function sellingPrice("), false);
});
