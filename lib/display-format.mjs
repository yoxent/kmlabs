/* Display formatting shared by the shop client and the view models.

   Moved out of webapp/index.html unchanged: same bodies, same rounding, same
   strings. Nothing here reads state or the DOM; the only dependency is dom.mjs,
   which already owns the number formatters these build on.

   `cents`/`displayedLines` exist so a shown breakdown adds up to the shown
   total: each line is rounded to cents, then the total is presented as the sum
   of those rounded lines. The unrounded figures still drive every price. */
import { money, minutes, nf, roundTo } from "./dom.mjs";

export function moneyOrDash(n) {
  return isFinite(Number(n)) ? money(n) : "—";
}

export function cents(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function displayedLines(values) {
  var out = values.map(cents);
  var sum = cents(out.reduce(function (a, v) { return a + v; }, 0));
  return { lines: out, sum: sum };
}

export function gramsLoose(n) {
  var r = roundTo(n, 2);
  var d = Math.abs(r - Math.round(r)) < 1e-9 ? 0 : 2;
  return nf(r, d) + " g";
}

/* Quote lines keep a short duration against its unit: 21g, 88min.
   Hour and day forms keep their spaces. */
export function quoteGrams(n) {
  return gramsLoose(n).replace(/ g$/, "g");
}

export function quoteMinutes(n) {
  var text = minutes(n);
  if (text.indexOf(" h") >= 0 || text.indexOf(" d") >= 0) return text;
  return text.replace(/ min$/, "min");
}

export function tightUnits(text) {
  return String(text || "").replace(/(\d[\d,]*(?:\.\d+)?)\s+(g|min)\b/gi, function (full, num, unit, offset, str) {
    if (String(unit).toLowerCase() === "min" && /\b[hd]\s+$/i.test(str.slice(0, offset))) return full;
    return num + unit;
  });
}

/* Hours, with one decimal only when the value is not whole. */
export function hoursShort(mins) {
  var h = (Number(mins) || 0) / 60;
  return nf(h, Math.abs(h - Math.round(h)) < 1e-9 ? 0 : 1);
}
