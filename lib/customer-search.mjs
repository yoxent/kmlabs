/* How one row of a customer list answers a search box.

   The directory reads its own cells (name, id, numbers, address, handles); the
   Buyer card's picker draws the same customers as a short list, and its search
   has to reach the same person — a shop looking up "0917" or a handle should not
   have to remember which screen it is on. The row shape differs, the rule does
   not: every value the row carries is one haystack, lowercased once.

   Pure and exported so the rule has a unit test rather than a browser trip. */

function textOf(value) {
  return String(value == null ? "" : value);
}

/** The haystack one pick row reads as: its name, its key, its number, its
 *  address and each handle as "platform handle" (either word can be typed). */
export function customerPickText(pick) {
  var p = pick || {};
  var parts = [p.name, p.key, p.contact, p.address];
  (Array.isArray(p.socials) ? p.socials : []).forEach(function (s) {
    parts.push(textOf(s && s.platform) + " " + textOf(s && s.handle));
  });
  return parts.map(textOf).join("\n").toLowerCase();
}

/** True when the row matches the typed term; an empty term matches every row,
 *  because the list opens as the whole directory. */
export function customerPickMatches(pick, term) {
  var query = textOf(term).trim().toLowerCase();
  if (!query) return true;
  return customerPickText(pick).indexOf(query) >= 0;
}

/** The rows the picker shows for a search. */
export function filterCustomerPicks(picks, term) {
  return (Array.isArray(picks) ? picks : []).filter(function (pick) {
    return customerPickMatches(pick, term);
  });
}
