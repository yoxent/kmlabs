/* The shop's advertising spend, bought by the week.

   An ad runs for a week (a range), costs one amount, and is paid on the week's
   first day — so the month it is accounted to is the month of `start`, not the
   month most of its days fall in. That is the shop's own rule: "the payment of
   the ads is the first day, so it will be accounted to that month". Nothing here
   divides a week across months.

   Ads are an overhead, not a rate: no product cost, rate set or quote reads
   them. `adsByMonth` is what a month's report reads, and it is derived from the
   stored weeks every time, so correcting a week's amount changes that month's
   total with no second record to keep in step.

   A stored week keeps both ends so the shop can see what the money bought; only
   `start` and `amount` move a month's total. */

export const AD_WEEK_LIMIT = 260;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/* A real calendar day, so "2026-02-31" is refused rather than rolled forward. */
function isIsoDay(value) {
  var text = String(value || "");
  var hit = ISO_DAY.exec(text);
  if (!hit) return false;
  var y = Number(hit[1]);
  var m = Number(hit[2]);
  var d = Number(hit[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  var probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

function dayNumber(iso) {
  var hit = ISO_DAY.exec(String(iso || ""));
  if (!hit) return NaN;
  return Date.UTC(Number(hit[1]), Number(hit[2]) - 1, Number(hit[3]));
}

function nonNeg(value) {
  var n = Number(value);
  return isFinite(n) && n > 0 ? n : 0;
}

export function adWeekId(raw, index) {
  var id = String((raw && raw.id) || "");
  return id || "ad" + (index + 1);
}

export function normalizeAdWeek(raw, index) {
  if (!raw || typeof raw !== "object") return null;
  var start = String(raw.start || "");
  if (!isIsoDay(start)) return null;
  var end = String(raw.end || "");
  /* A range that does not end after it starts is not a week the shop bought;
     it reads as one day when nothing was typed, and is refused when the end is
     before the start. */
  if (!isIsoDay(end)) end = start;
  if (dayNumber(end) < dayNumber(start)) return null;
  return {
    id: adWeekId(raw, index),
    start: start,
    end: end,
    amount: nonNeg(raw.amount),
  };
}

export function normalizeAdWeeks(raw) {
  if (!Array.isArray(raw)) return [];
  var seen = {};
  var out = [];
  raw.forEach(function (item, index) {
    var week = normalizeAdWeek(item, index);
    if (!week) return;
    /* A missing or repeated id would let two rows be edited as one. */
    if (seen[week.id]) week.id = week.id + "-" + (out.length + 1);
    seen[week.id] = true;
    out.push(week);
  });
  return out.slice(0, AD_WEEK_LIMIT);
}

/* A page that has never heard of the key sends none and keeps what is stored. A
   list this write sends wins for the ids both hold, so an amount corrected here
   is not overwritten by a page that read it before the correction. Entries only
   this write knew are added; entries only the store knew are kept, so a stale
   page cannot delete a week it never read. */
export function mergeAdWeeks(stored, incoming) {
  if (!Array.isArray(incoming)) return normalizeAdWeeks(stored);
  var merged = normalizeAdWeeks(stored);
  var byId = {};
  merged.forEach(function (week) { byId[week.id] = true; });
  normalizeAdWeeks(incoming).forEach(function (week) {
    if (!byId[week.id]) merged.push(week);
    else {
      for (var i = 0; i < merged.length; i += 1) {
        if (merged[i].id === week.id) { merged[i] = week; break; }
      }
    }
  });
  return merged.slice(0, AD_WEEK_LIMIT);
}

/* The month a week is accounted to: the month its payment day falls in. */
export function adWeekMonth(week) {
  var start = String((week && week.start) || "");
  return isIsoDay(start) ? start.slice(0, 7) : "";
}

/* Weeks newest first, because a shop reads the money it just spent first. */
export function adWeeksNewestFirst(weeks) {
  return normalizeAdWeeks(weeks).slice().sort(function (a, b) {
    if (a.start !== b.start) return a.start < b.start ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
}

/* Months in the same order, each carrying the weeks it was billed. */
export function adsByMonth(weeks) {
  var buckets = {};
  adWeeksNewestFirst(weeks).forEach(function (week) {
    var month = adWeekMonth(week);
    if (!month) return;
    if (!buckets[month]) buckets[month] = { month: month, total: 0, weeks: [] };
    buckets[month].total += week.amount;
    buckets[month].weeks.push(week);
  });
  return Object.keys(buckets).sort().reverse().map(function (month) {
    var bucket = buckets[month];
    return { month: month, total: bucket.total, weeks: bucket.weeks };
  });
}

/* Ads as a share of that month's sales, in percent to one decimal.

   No sales means no share to state: the ratio would be infinite, and a card that
   printed "∞%" or "0%" would both be wrong — 0% reads as "ads cost nothing". The
   caller shows "no sales yet" for that month instead, which is why this returns 0
   rather than null: 0 is never rendered as a percentage on its own. */
export function adsSharePct(adsTotal, salesTotal) {
  var ads = nonNeg(adsTotal);
  var sales = nonNeg(salesTotal);
  if (!(sales > 0)) return 0;
  return Math.round((ads / sales) * 1000) / 10;
}

export function adsMonthTotal(weeks, month) {
  var hit = adsByMonth(weeks).filter(function (b) { return b.month === month; })[0];
  return hit ? hit.total : 0;
}

/* The stored list a write should carry after one week is added or changed. */
export function upsertAdWeek(weeks, week) {
  var next = normalizeAdWeeks(weeks);
  var clean = normalizeAdWeek(week, next.length);
  if (!clean) return next;
  for (var i = 0; i < next.length; i += 1) {
    if (next[i].id === clean.id) { next[i] = clean; return next; }
  }
  next.push(clean);
  return next;
}

export function removeAdWeek(weeks, id) {
  var wanted = String(id || "");
  return normalizeAdWeeks(weeks).filter(function (week) { return week.id !== wanted; });
}

/* A new week starts the day it is added and runs seven days, so the common case
   is one press; the shop edits either end afterwards. */
export function newAdWeek(today) {
  var day = isIsoDay(today) ? today : "";
  if (!day) return null;
  var end = new Date(dayNumber(day) + 6 * 24 * 60 * 60 * 1000);
  return {
    id: "",
    start: day,
    end: end.toISOString().slice(0, 10),
    amount: 0,
  };
}
