/* Ads are bought by the week and paid on the week's first day, so the money is
   accounted to the month of `start` — a week can straddle a month end and still
   bill once. These pin the rule and the merge, which are the two things a page
   and the server have to agree on; the card is only a view of them. */

import test from "node:test";
import assert from "node:assert/strict";

import {
  adWeekMonth,
  adWeeksNewestFirst,
  adsByMonth,
  adsMonthTotal,
  adsSharePct,
  mergeAdWeeks,
  newAdWeek,
  normalizeAdWeeks,
  removeAdWeek,
  upsertAdWeek,
} from "../lib/domain-ads.mjs";
import { quoteSalesByDpMonth } from "../lib/shop-model.mjs";

test("a week keeps its range and refuses one that ends before it starts", () => {
  const weeks = normalizeAdWeeks([
    { id: "a", start: "2026-11-30", end: "2026-12-06", amount: 1200 },
    { id: "b", start: "2026-12-07", end: "2026-12-01", amount: 500 },
    { id: "c", start: "2026-02-31", end: "2026-03-01", amount: 500 },
    { id: "d", start: "2026-12-14", amount: 0.5 },
  ]);
  assert.deepEqual(weeks.map((w) => w.id), ["a", "d"]);
  assert.equal(weeks[0].end, "2026-12-06");
  /* A missing end is the day it was paid, not a guess at seven days. */
  assert.equal(weeks[1].end, "2026-12-14");
});

test("an amount is never negative and two rows never share an id", () => {
  const weeks = normalizeAdWeeks([
    { id: "a", start: "2026-12-01", end: "2026-12-07", amount: -40 },
    { id: "a", start: "2026-12-08", end: "2026-12-14", amount: 900 },
    { start: "2026-12-15", end: "2026-12-21", amount: 300 },
  ]);
  assert.deepEqual(weeks.map((w) => w.id), ["a", "a-2", "ad3"]);
  assert.equal(weeks[0].amount, 0);
  assert.equal(weeks[2].amount, 300);
});

test("a week that straddles a month end is billed to the month it started in", () => {
  const week = { id: "a", start: "2026-11-30", end: "2026-12-06", amount: 1200 };
  assert.equal(adWeekMonth(week), "2026-11");
  const months = adsByMonth([
    week,
    { id: "b", start: "2026-12-07", end: "2026-12-13", amount: 800 },
    { id: "c", start: "2026-12-14", end: "2026-12-20", amount: 200 },
  ]);
  assert.deepEqual(months.map((m) => m.month), ["2026-12", "2026-11"]);
  assert.equal(months[0].total, 1000);
  assert.equal(months[0].weeks.length, 2);
  assert.equal(months[1].total, 1200);
  assert.equal(adsMonthTotal([week], "2026-11"), 1200);
  assert.equal(adsMonthTotal([week], "2026-12"), 0);
});

test("weeks read newest first", () => {
  const weeks = adWeeksNewestFirst([
    { id: "old", start: "2026-11-02", end: "2026-11-08", amount: 1 },
    { id: "new", start: "2026-12-07", end: "2026-12-13", amount: 1 },
    { id: "mid", start: "2026-11-30", end: "2026-12-06", amount: 1 },
  ]);
  assert.deepEqual(weeks.map((w) => w.id), ["new", "mid", "old"]);
});

test("the merge keeps a week only one side holds and takes the corrected copy", () => {
  const stored = [
    { id: "a", start: "2026-12-07", end: "2026-12-13", amount: 800 },
    { id: "b", start: "2026-12-14", end: "2026-12-20", amount: 200 },
  ];
  /* A page built before the key existed sends none: the store survives. */
  assert.deepEqual(mergeAdWeeks(stored, undefined).map((w) => w.id), ["a", "b"]);
  /* A stale page that never read `b` cannot delete it, and its older `a` does not
     overwrite the corrected amount this write carries. */
  const merged = mergeAdWeeks(stored, [
    { id: "a", start: "2026-12-07", end: "2026-12-13", amount: 950 },
    { id: "c", start: "2026-12-21", end: "2026-12-27", amount: 500 },
  ]);
  assert.deepEqual(merged.map((w) => w.id), ["a", "b", "c"]);
  assert.equal(merged.find((w) => w.id === "a").amount, 950);
});

test("adding and removing a week works on the stored list", () => {
  const start = [{ id: "a", start: "2026-12-07", end: "2026-12-13", amount: 800 }];
  const added = upsertAdWeek(start, { id: "b", start: "2026-12-14", end: "2026-12-20", amount: 300 });
  assert.deepEqual(added.map((w) => w.id), ["a", "b"]);
  const changed = upsertAdWeek(added, { id: "b", start: "2026-12-14", end: "2026-12-20", amount: 350 });
  assert.equal(changed.length, 2);
  assert.equal(changed.find((w) => w.id === "b").amount, 350);
  /* A refused week leaves the list as it was. */
  assert.equal(upsertAdWeek(added, { id: "c", start: "nope" }).length, 2);
  assert.deepEqual(removeAdWeek(added, "a").map((w) => w.id), ["b"]);
});

test("ads as a share of the month's sales, to one decimal", () => {
  assert.equal(adsSharePct(3600, 180000), 2);
  /* One decimal, rounded rather than truncated: 1000/3000 is 33.333… */
  assert.equal(adsSharePct(1000, 3000), 33.3);
  assert.equal(adsSharePct(1000, 300), 333.3);
  assert.equal(adsSharePct(0, 5000), 0);
  /* No sales is not 0% — that would read as "the ads cost nothing". The card
     says "no sales yet" for this month instead of printing the 0. */
  assert.equal(adsSharePct(500, 0), 0);
  assert.equal(adsSharePct(500, -10), 0);
  assert.equal(adsSharePct("", 1000), 0);
  assert.equal(adsSharePct("abc", "xyz"), 0);
});

test("a month's sales are the money whose first payment landed then", () => {
  const quote = (id, price, qty, dpDay, extra) => ({
    id,
    lines: [{ qty, unitPrice: price }],
    ...(dpDay ? { statusDates: { payment: { "DP paid": dpDay } } } : {}),
    ...extra,
  });
  const sales = quoteSalesByDpMonth([
    quote("q1", 1000, 1, "2026-11-03"),
    quote("q2", 500, 2, "2026-11-20"),
    quote("q3", 9999, 1, "2026-12-01"),
    /* A practice quote is never money, even with a payment date. */
    quote("q4", 5000, 1, "2026-11-05", { isTest: true }),
    /* No payment milestone: it belongs to no month rather than an invented one. */
    quote("q5", 700, 1, ""),
  ]);
  assert.equal(sales["2026-11"], 2000);
  assert.equal(sales["2026-12"], 9999);
  assert.equal(Object.keys(sales).length, 2);
});

test("a new week starts today and runs seven days", () => {
  const week = newAdWeek("2026-12-08");
  assert.equal(week.start, "2026-12-08");
  assert.equal(week.end, "2026-12-14");
  assert.equal(week.amount, 0);
  /* Across a month end the next month is still not touched until the shop ends it. */
  const straddle = newAdWeek("2026-11-28");
  assert.equal(straddle.end, "2026-12-04");
  assert.equal(adWeekMonth(straddle), "2026-11");
});
