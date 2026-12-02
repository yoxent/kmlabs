import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { esc, money, nf, pct, minutes, stamp, roundTo } from "../lib/dom.mjs";

test("the client script source reserves a module-imports marker (no inject placeholders)", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /\/\* %%MODULE_IMPORTS%% \*\//);
  assert.doesNotMatch(html, /\/\* %%DOM_HELPERS%% \*\//);
  assert.doesNotMatch(html, /\/\* %%SHOP_MODEL%% \*\//);
  assert.doesNotMatch(html, /^  function esc\(/m);
  assert.doesNotMatch(html, /^  function money\(/m);
  assert.doesNotMatch(html, /^  function stamp\(/m);
});

test("esc encodes the four HTML-sensitive characters", () => {
  assert.equal(esc('a&b<c>d"e'), "a&amp;b&lt;c&gt;d&quot;e");
  assert.equal(esc(null), "null");
  assert.equal(esc(12), "12");
});

test("roundTo and nf format numbers the shop already prints", () => {
  assert.equal(roundTo(1.005, 2), 1.01);
  assert.equal(nf(1234.5, 2), "1,234.50");
  assert.equal(nf(-12, 0), "-12");
  assert.equal(nf("x", 2), "0.00");
});

test("money and pct wrap nf", () => {
  assert.equal(money(12.5), "₱12.50");
  assert.equal(pct(12.5), "12.50%");
});

test("minutes uses min / h / d thresholds", () => {
  assert.equal(minutes(45), "45 min");
  assert.equal(minutes(90), "1 h 30 min");
  assert.equal(minutes(60), "1 h");
  assert.equal(minutes(24 * 60), "1 d");
  assert.equal(minutes(25 * 60), "1 d 1 h");
});

test("stamp returns HH:MM", () => {
  assert.match(stamp(), /^\d{2}:\d{2}$/);
});
