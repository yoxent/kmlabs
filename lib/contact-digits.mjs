/* A contact number is eleven digits. The shop types it in groups, so the field
   keeps the digits and drops the rest, and the field and the paper show what is
   stored rather than a second form of the same number. A screen that reads a
   number at a glance groups it: `contactGrouped` for one number, and
   `contactGroupedList` for a cell that holds several.

   This is the only cap, and it counts digits. A `maxLength` counted characters:
   it cut "0917 555 0123" at "0917 555 01" before this function saw it. The public
   order form shares the digit rule below but not the cap: a submitted number with
   a twelfth digit is refused, not trimmed. Pin: `tests/contact-digits.test.mjs`. */

/* Digits, uncapped: what a submitted number is judged by. */
export function contactDigitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

export function contactDigits(value) {
  return contactDigitsOnly(value).slice(0, 11);
}

/* The same number, grouped for reading, and never written back. A value that is
   not eleven digits comes back as it went in, so a dash and a short number keep
   their face. */
export function contactGrouped(value) {
  var digits = contactDigitsOnly(value);
  if (digits.length !== 11) return digits || String(value == null ? "" : value).trim();
  return digits.slice(0, 4) + " " + digits.slice(4, 7) + " " + digits.slice(7);
}

/* One cell can hold several numbers, joined by ", " — the directory's merged
   customer. Each is grouped on its own and the separator is kept. The served
   directory view cannot import this module, so its panel groups what it paints
   through this. */
export function contactGroupedList(value) {
  return String(value || "").split(", ").map(contactGrouped).join(", ");
}
