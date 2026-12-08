/* How the term in a customer search box reads the row it is filtering.

   The haystack is not built here. Each pick carries `text` from
   `customerSearchText` in the served `shop-model.mjs`, the same function All
   Customers filters with, because the question is one question: a shop looking
   up a number or a handle should not get a different answer from the screen it
   happens to be on. This module owns only the term — trimmed, lowercased, empty
   meaning "show every row" — and is pure and exported so that rule has a unit
   test rather than a browser trip. */

function textOf(value) {
  return String(value == null ? "" : value);
}

/** True when the row's haystack holds the typed term; an empty term matches
 *  every row, because the list opens as the whole directory. */
export function customerPickMatches(pick, term) {
  var query = textOf(term).trim().toLowerCase();
  if (!query) return true;
  return textOf(pick && pick.text).indexOf(query) >= 0;
}

/** The rows the picker shows for a search. */
export function filterCustomerPicks(picks, term) {
  return (Array.isArray(picks) ? picks : []).filter(function (pick) {
    return customerPickMatches(pick, term);
  });
}
