/* A contact number is eleven digits, and nothing else. The shop types it in groups
   as often as not ("0917 555 0123"), so the rule keeps the digits and drops the
   rest.

   The decision: digits, on screen as well as in the record, the same as the public
   order form. The field, the directory and the paper show what is stored. A
   grouped display would be a second form of the same number, and the field is a
   numeric keypad where a grouping transform would re-edit the text under the
   caret — the same mechanism that dropped digits from a pasted number.

   This is the only cap. A `maxLength` on the input looked like the same rule but
   counted characters: it cut "0917 555 0123" at "0917 555 01", and the last two
   digits were gone before this function saw them. One rule, counting digits, so
   the Customer form and the buyer card cannot disagree. Pin:
   `tests/contact-digits.test.mjs`. */
export function contactDigits(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 11);
}
