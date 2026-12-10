/* A contact number is eleven digits. The shop types it in groups as often as not,
   and a character cap on the field counted the spaces: "0917 555 0123" arrived as
   "091755501", with the last two digits gone. `e2e/customer-card.spec.mjs` caught
   it on the stored record, not on the screen.

   The cap is now one rule, in `lib/contact-digits.mjs`, and it counts digits.
   These pins hold both halves: a grouped number keeps every digit, and nothing
   past the eleventh lands. The last test keeps the fields from growing a character
   cap again. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { contactDigits } from "../lib/contact-digits.mjs";
import { normalizeQuote } from "../lib/quote-model.mjs";

test("a contact typed in groups keeps every digit", () => {
  assert.equal(contactDigits("0917 555 0123"), "09175550123");
  assert.equal(contactDigits("(0917) 555-0123"), "09175550123");
  assert.equal(contactDigits("09175550123"), "09175550123");
});

test("no digit past the eleventh lands", () => {
  assert.equal(contactDigits("0917 555 0123 99"), "09175550123");
  assert.equal(contactDigits("0917555012399999"), "09175550123");
  assert.equal(contactDigits("12"), "12", "a short number is kept as typed");
});

test("nothing typed is the empty contact, not the word undefined", () => {
  assert.equal(contactDigits(""), "");
  assert.equal(contactDigits(null), "");
  assert.equal(contactDigits(undefined), "");
});

/* A character cap is the bug this rule replaced, so neither field may carry one.
   Both must read the one rule, or a second copy can drift. */
test("neither contact field takes a character cap", async () => {
  for (const file of [
    "../components/shop/add-customer-panel.tsx",
    "../components/shop/quotation-panel.tsx",
  ]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(
      source,
      /maxLength/,
      file + " caps a field by characters again, which drops the digits of a grouped number",
    );
    assert.match(
      source,
      /import \{ contactDigits \} from "@\/lib\/contact-digits\.mjs";/,
      file + " must read the one contact rule",
    );
  }
});

/* The decision: digits on screen as well as in the record, like the public order
   form. A record written before the rule is normalized on the way in, so the
   field and the bill cannot show a form the rule does not store. */
test("a stored contact written in groups becomes digits on the way in", () => {
  const uid = (prefix) => prefix + "test";
  const quote = normalizeQuote({ id: "q1", buyer: "Ada", contact: "0917 555 0123" }, uid);
  assert.equal(quote.contact, "09175550123");
  assert.equal(normalizeQuote({ contact: "" }, uid).contact, "");
});
