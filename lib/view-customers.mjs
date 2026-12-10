/* Display snapshot for the Customers section (All Customers). Descriptors only:
   the directory is a read of the quotes through `customerGroups`, so there is no
   stored customer record and no second copy of a name, contact or address to
   drift. The blob owns the writes (Add Customer starts a quote); this module
   never mutates. */

import { money } from "./dom.mjs";
import { customerSearchTerm, customerTextMatches } from "./customer-search.mjs";
import {
  quoteGrandTotal,
  quotePaymentSummary,
  customerGroups,
  customerSearchText,
} from "./shop-model.mjs";

/* A saved stamp is an ISO datetime and a paper date is only the day; both read
   as the same "6 Dec 2026" here, so a column can name either. */
function formatQuoteDate(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
}

/* One customer row matches a search the way its own cells read. The haystack is
   `customerSearchText` and the term is `customerTextMatches`, both shared with
   the Buyer card's pick list, so a number, an old number, a handle or a quote
   number finds the customer on either screen with one rule rather than two. The
   book's grouping already dropped the test quote, so nothing here can surface
   one. */
function customerRowMatches(group, term) {
  return customerTextMatches(customerSearchText(group), term);
}

/* The directory's order, as a column and a direction. Empty — the default, and
   anything this module does not recognise — is the grouping's name order. */
function parseSort(raw) {
  var text = String(raw == null ? "" : raw).trim();
  var cut = text.lastIndexOf("-");
  if (cut < 0) return { key: "", dir: "" };
  var key = text.slice(0, cut);
  var dir = text.slice(cut + 1);
  if ((key !== "balance" && key !== "activity") || (dir !== "asc" && dir !== "desc")) {
    return { key: "", dir: "" };
  }
  return { key: key, dir: dir };
}

/* Rows ordered by what is still owed or by the last time the customer moved.
   A zero balance is a real value and sorts where zero belongs. A customer whose
   quotes were never saved has no activity date at all, and a dash is not a date,
   so those rows sit last whichever way the column is read. Ties keep the name
   order `customerGroups` returned: the sort is stable, so returning 0 is the
   tie-break rather than a second name rule. */
function sortRows(rows, sort) {
  if (!sort.key) return rows;
  var sign = sort.dir === "asc" ? 1 : -1;
  return rows.slice().sort(function (a, b) {
    if (sort.key === "balance") return (a.owedCents - b.owedCents) * sign;
    if (!a.activityAt || !b.activityAt) {
      if (!a.activityAt && !b.activityAt) return 0;
      return a.activityAt ? -1 : 1;
    }
    return String(a.activityAt).localeCompare(String(b.activityAt)) * sign;
  });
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
           owes something, so "nothing" has to be readable at a glance. The raw
           cents ride beside it because a label cannot be sorted. */
        balanceLabel: owedCents > 0 ? money(owedCents / 100) : "\u2014",
        owed: owedCents > 0,
        owedCents: owedCents,
        lastQuoteLabel: latest ? formatQuoteDate(latest) : "\u2014",
        activityLabel: activity ? formatQuoteDate(activity) : "\u2014",
        /* The stamp itself, for the same reason: the label drops the time and a
           sort needs it. Never saved is empty, which sorts last. */
        activityAt: activity,
        /* What the records hold, joined for a merged customer. This view is
           served: it does not import the field's rule, and the bill groups the
           number where the shop reads it. */
        contactLabel: group.contacts.length
          ? group.contacts.map(function (c) { return String(c || "").trim(); }).filter(Boolean).join(", ") || "\u2014"
          : "\u2014",
        addressLabel: group.address || "\u2014",
        social: group.socials,
        /* The rows joined into this one — a filed name, or a merged customer —
           so the panel can name a join and offer to undo it. The grouping
           resolves them, so this is a read of that answer, not a second rule. */
        joins: group.joins || [],
      };
    });
}

/**
 * Pure Customers panel snapshot (no DOM). One row per customer, from the one
 * grouping rule; `sort` names the order the rows are already in, so the panel
 * can say which column is active without re-deriving the rule.
 */
export function customersView(state, ui) {
  var typed = String((ui && ui.custDirSearch) || "");
  /* The term is not read here: `customerSearchTerm` owns trimmed, lowercased,
     empty-means-every-row for both screens. `typed` is only what the empty
     state prints back, so it stays exactly as it was typed. */
  var term = customerSearchTerm(typed);
  var sort = parseSort(ui && ui.custDirSort);
  var groups = customerGroups(
    (state && state.quotes) || [],
    state && state.customerNames,
    state && state.customerAliases,
  );
  var rows = sortRows(buildRows(groups, term), sort);
  var empty = rows.length ? null
    : term ? { kind: "no-match", search: typed } : { kind: "none" };
  return {
    search: typed,
    sort: sort,
    count: rows.length,
    empty: empty,
    rows: rows,
  };
}
