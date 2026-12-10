/* A contact number is eleven digits. The shop types it in groups, so the field
   keeps the digits and drops the rest, and the field and the paper show what is
   stored rather than a second form of the same number. The screens that read a
   number at a glance group it through `contactGrouped` below.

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

/* The same number, grouped for reading: the bill screen, its print and the
   directory row say "0917 555 0123", while the record, the field and the paper
   keep the digits. The served directory view cannot import this module, so its
   panel groups each number it shows. Display only — nothing writes this back —
   and a number that is not eleven digits is shown as it is. */
export function contactGrouped(value) {
  var digits = contactDigitsOnly(value);
  if (digits.length !== 11) return digits;
  return digits.slice(0, 4) + " " + digits.slice(4, 7) + " " + digits.slice(7);
}
