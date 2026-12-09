/* How the term in a customer search box reads the row it is filtering.

   The haystack is not built here. Each pick carries `text` from
   `customerSearchText` in the served `shop-model.mjs`, the same function All
   Customers filters with, because the question is one question: a shop looking
   up a number or a handle should not get a different answer from the screen it
   happens to be on.

   This module owns the term, and only the term — trimmed, lowercased, empty
   meaning "show every row" — for both screens: the Buyer card's picker imports
   it, and prebuild serves it so the directory's view model can import the same
   rule instead of keeping a second copy of `trim().toLowerCase()`. It is pure
   and exported so that rule has a unit test rather than a browser trip. */

function textOf(value) {
  return String(value == null ? "" : value);
}

/** The term a search box's text is matched with: trimmed, lowercased, and empty
 *  when nothing was typed (or only spaces). The one home for that rule. */
export function customerSearchTerm(term) {
  return textOf(term).trim().toLowerCase();
}

/** True when a row's haystack holds the typed term; an empty term matches every
 *  row, because both screens open as the whole list. */
export function customerTextMatches(haystack, term) {
  var query = customerSearchTerm(term);
  if (!query) return true;
  return textOf(haystack).indexOf(query) >= 0;
}

/** True when the pick's haystack holds the typed term. */
export function customerPickMatches(pick, term) {
  return customerTextMatches(pick && pick.text, term);
}

/** The rows the picker shows for a search. */
export function filterCustomerPicks(picks, term) {
  return (Array.isArray(picks) ? picks : []).filter(function (pick) {
    return customerPickMatches(pick, term);
  });
}
