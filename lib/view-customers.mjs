/* Display snapshot for the Customers section (All Customers). Descriptors only:
   the directory is a read of the quotes through `customerGroups`, so there is no
   stored customer record and no second copy of a name, contact or address to
   drift. The blob owns the writes (Add Customer starts a quote); this module
   never mutates. */

import { money } from "./dom.mjs";
import { quoteGrandTotal, quotePaymentSummary, customerGroups } from "./shop-model.mjs";

/* A saved stamp is an ISO datetime and a paper date is only the day; both read
   as the same "6 Dec 2026" here, so a column can name either. */
function formatQuoteDate(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
}

/* One customer row matches a search the way its own cells read: the name, the
   id when it has one, the numbers, the address and the handles. The book's
   grouping already dropped the test quote, so nothing here can surface one. */
function customerRowMatches(group, term) {
  if (!term) return true;
  var hay = [group.displayName, group.customerId, group.address]
    .concat(group.contacts)
    .concat(group.socials.map(function (s) { return s.platform + "\n" + s.handle; }))
    .join("\n")
    .toLowerCase();
  return hay.indexOf(term) >= 0;
}

function buildRows(groups, term) {
  return groups
    .filter(function (group) { return customerRowMatches(group, term); })
    .map(function (group) {
      var value = 0;
      var owed = 0;
      var latest = "";
      var activity = "";
      group.quotes.forEach(function (q) {
        value += quoteGrandTotal(q);
        /* What is still unpaid, from the one payment summary the preview and the
           Orders shortcuts read: a settled order adds nothing. */
        owed += quotePaymentSummary(q).balance;
        var day = String(q && q.date || "");
        if (day > latest) latest = day;
        var touched = String(q && q.savedAt || "");
        if (touched > activity) activity = touched;
      });
      var owedCents = Math.round(owed * 100);
      return {
        key: group.key,
        customerId: group.customerId,
        name: group.displayName || group.customerId || "\u2014",
        quoteCount: group.quotes.length,
        valueLabel: money(value),
        /* A settled customer shows a dash, not a zero: the column answers who
           owes something, so "nothing" has to be readable at a glance. */
        balanceLabel: owedCents > 0 ? money(owedCents / 100) : "\u2014",
        owed: owedCents > 0,
        lastQuoteLabel: latest ? formatQuoteDate(latest) : "\u2014",
        activityLabel: activity ? formatQuoteDate(activity) : "\u2014",
        contactLabel: group.contacts.length ? group.contacts.join(", ") : "\u2014",
        addressLabel: group.address || "\u2014",
        social: group.socials,
      };
    });
}

/**
 * Pure Customers panel snapshot (no DOM). One row per customer, from the one
 * grouping rule; no re-sort, because `customerGroups` already returns name order.
 */
export function customersView(state, ui) {
  var raw = String((ui && ui.custDirSearch) || "").trim();
  var term = raw.toLowerCase();
  var groups = customerGroups(
    (state && state.quotes) || [],
    state && state.customerNames,
    state && state.customerAliases,
  );
  var rows = buildRows(groups, term);
  var empty = rows.length ? null
    : raw ? { kind: "no-match", search: raw } : { kind: "none" };
  return {
    search: raw,
    count: rows.length,
    empty: empty,
    rows: rows,
  };
}
