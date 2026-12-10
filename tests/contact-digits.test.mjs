/* A contact number is eleven digits. A character cap on the field counted the
   spaces, so "0917 555 0123" arrived as "091755501" (`e2e/customer-card.spec.mjs`
   caught it on the record). The cap is one rule, in `lib/contact-digits.mjs`, and
   it counts digits; the public form shares the digit rule, not the cap.

   The rule travels with the two panels (bundled) and the server route. It is not
   served: the prebuild writes no copy, and a served view or the blob must not
   import it — a module that can 404 is not worth two old records who read
   spaced. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { contactDigits, contactGrouped, contactGroupedList } from "../lib/contact-digits.mjs";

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
    /* Grouping belongs to screens nobody edits, or the caret would jump on every
       keystroke. */
    assert.doesNotMatch(
      source,
      /import \{[^}]*contactGrouped/,
      file + " shows the digits a person types, not the grouped label",
    );
  }
});

/* Grouping is for reading, in the places the shop reads a number at a glance: the
   bill and the directory row. The paper carries no number, the field and the
   record keep the digits as typed, and nothing writes the grouped form back. */
test("a number is grouped for reading, and a short one is left as it is", () => {
  assert.equal(contactGrouped("09175550123"), "0917 555 0123");
  assert.equal(contactGrouped("0917 555 0123"), "0917 555 0123", "grouping twice changes nothing");
  assert.equal(contactGrouped("091755501"), "091755501", "ten digits get no invented gap");
  assert.equal(contactGrouped("(0917) 555-0123"), "0917 555 0123", "the brackets are not digits");
  assert.equal(contactGrouped(""), "");
  assert.equal(contactGrouped("\u2014"), "\u2014", "a value with no digits keeps its face");
});

/* A merged customer's cell holds several numbers joined by ", ", and a row with no
   number holds a dash. Each number is grouped on its own and the dash survives,
   which a plain group of the whole cell would flatten into one run of digits. */
test("a cell with several numbers groups each one and keeps the separator", () => {
  assert.equal(contactGroupedList("09175550123"), "0917 555 0123");
  assert.equal(contactGroupedList("09175550123, 09991234567"), "0917 555 0123, 0999 123 4567");
  assert.equal(contactGroupedList("09175550123, \u2014"), "0917 555 0123, \u2014");
  assert.equal(contactGroupedList("\u2014"), "\u2014", "a row with no number keeps its dash");
  assert.equal(contactGroupedList(""), "");
  assert.equal(contactGroupedList(null), "");
});

/* The bill's two renders, the paper's silence, and the served side's silence: a
   second copy of the grouping would drift, and an import on the served side would
   ask the browser for a file the prebuild does not write. The directory row is
   the other reader: its panel groups from the same module (pin in
   `tests/view-customers.test.mjs`). */
test("the bill groups both of its renders, and no served view imports the rule", async () => {
  const panel = await readFile(
    new URL("../components/shop/invoices-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /import \{ contactGrouped \} from "@\/lib\/contact-digits\.mjs";/);
  assert.equal(
    (panel.match(/contactGrouped\(row\.contact\)/g) || []).length,
    2,
    "the printed bill and the bill on screen",
  );
  const paper = await readFile(new URL("../lib/quote-renderer.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(paper, /\.contact\b/, "the quote paper prints no number");
  for (const file of [
    "../lib/view-customers.mjs",
    "../lib/view-quotation.mjs",
    "../lib/quote-model.mjs",
  ]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(
      source,
      /from\s+["']\.\/contact-digits\.mjs["']/,
      file + " is served: the prebuild ships no such module",
    );
  }
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(blob, /contactDigits\(/, "the blob cannot call a module it does not import");
  /* Deliberate: the shell-less directory table reads the stored digits, and the
     React panel groups its own cell. A blob grouping would be a second rule. */
  assert.doesNotMatch(blob, /contactGrouped/, "the blob groups no number at all");
  const prebuild = await readFile(new URL("../scripts/prebuild.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(prebuild, /contact-digits/, "and the prebuild ships nothing for it");
});

/* The public form is the other submit path. A bracket or a dash is not a digit, so
   it reads the same rule and then demands eleven of them; a local copy that
   stripped only spaces and dashes refused the grouped number the shop takes. */
test("the public form reads the same digit rule", async () => {
  const source = await readFile(new URL("../lib/public-order.mjs", import.meta.url), "utf8");
  assert.match(source, /import \{ contactDigitsOnly \} from "\.\/contact-digits\.mjs";/);
  assert.doesNotMatch(source, /function contactDigits\(/, "no second digit rule in the form");
});

