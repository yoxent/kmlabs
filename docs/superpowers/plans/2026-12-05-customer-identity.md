# Customer identity — plan (2026-12-05)

Supersedes `2026-12-05-customer-id-backfill.md`, which proposed an id derived
from the buyer name and a 19-row payload migration. Neither is in this plan:
the id is chosen by the shop, never derived, and no migration exists.

The product decision this rests on ("a customer is a record the shop picks, not
a spelling of a name") is recorded in the Notion hub: the `Customer` row in
§2 and the customer-identity rules in §3.14; the `customerId` field itself stays
in §3.13. This file is the implementation plan for that shape.

Line numbers below are as of 2026-12-05 and drift; the function names are the
anchors.

## The shape

- **`customerId` is chosen in the Buyer card** — pick an existing customer, or
  start a new one — and stored on the quote. It is never computed from the buyer
  name, the phone, or the address.
- **Customer rows group by id, falling back to the normalized buyer name** for
  quotes that have none. One rule, so the six completed orders that can never
  receive an id still appear under their buyer instead of as orphans.
- **Buyer name + contact suggestions are the first slice**, before any stored
  field: they prove the shop wants to reuse a customer at all.

## What happens to the 18 saved quotes

Nothing is assigned by shipping this, and nothing is assigned by saving. An open
quote keeps `customerId: ""` and stays on the name fallback until someone picks a
customer in its own Buyer card, and that pick lands on the next **Update quote**.
A save never mints an id for a quote that has none.

Counted on the `pg:dev` seed (revision 10358, 2026-12-05): 18 real quotes with 18
distinct buyers, plus one test quote (`KT00001`), which every read model
excludes, so the Orders book shows 18 and no buyer holds two quotes. Of the 18,
6 are delivered and can never take an id, and 12 are open. No quote carries
`customerId` yet, not even an empty key, so all 19 records — the 18 real quotes
and the test quote — are id-less and the name fallback is what names every row
the shop sees.

That last part is the decision, not an omission. A save-time backfill would make
the customer a quote shows depend on which quote was opened and saved last: the
first quote saved would mint an id from whatever name it holds, its siblings on
the same buyer would keep the fallback, and the same person would appear as one
id group plus a name group. Only a person can say that three spellings are one
buyer, so only a person's pick may create the link.

Consequences to expect on the day slice 2 lands:

- **Open quotes** stay exactly as they are: one row each in the Orders
  book, grouped under their buyer by name. Opening and saving one without
  touching the picker leaves it id-less, and `normalizeQuote` writes `""` rather
  than adding a key.
- **Assigning one quote does not assign its siblings.** Each id-less row with the
  same buyer stays on the fallback until it is picked in turn, so one person can
  read as an id group plus a name group in between. `customerOptions` deliberately
  never invents an option from a name, so the picker has nothing to preselect on a
  fallback row.
- **The 6 completed quotes never get one** (`mergeQuoteRecords` re-imposes the
  stored record). They group by name forever, which is why the fallback exists.
- **No totals move.** The Orders book shows the same rows and the same
  ₱50,469.00; the id changes grouping labels, never money.

If assigning one quote at a time turns into the busywork of re-picking a buyer
across several open quotes, the follow-up is one action that applies a pick to
every open quote with that name. It is not in this plan: completed quotes cannot
join it, and the first version should show what the shop actually does before
that button is designed.

The trigger to build it, stated up front so it is not a hunch later: **any buyer
name holding two or more open quotes, or the same customer being picked a second
time.** Either one turns the picker into repeat work the bulk action would
remove. Neither holds on the seed today — every one of the 18 buyers holds a
single quote — so one pick per quote stays the cheaper answer until one does.

## Why not the name hash (`c-` + sha256 of the buyer)

- It cannot merge what it exists to merge: "Kristelle Sumbilon" and
  "kristelle sumbilon" unify only if normalization catches every variant, and
  "Lance" / "Lance Cruz" never unify. Two different buyers named "Lance" collapse.
- The 18 book quotes have 18 distinct buyers, and no buyer holds two quotes
  (open or delivered), so keying by it groups nothing today.
- Reaching the 6 completed quotes needs a payload rewrite (`mergeQuoteRecords`
  re-imposes the stored record), which is the riskiest step in the old plan and
  buys nothing the name fallback does not already give.

## Slice 1 — buyer name and contact suggestions (no stored field)

Purpose: the shop reuses a buyer by typing one or two letters, and we learn
whether that is a real need before storing anything.

1. `lib/view-quotation.mjs` — `quotationView` (`:176`, buyer/contact at `:195`):
   add `buyerSuggestions` and `contactSuggestions`, each a sorted, de-duplicated
   list of trimmed values drawn from `quotesForCustomerBook(state.quotes)`, so
   the `isTest` quote never suggests "Xent Testing". Each list is plain strings — saved buyer
   names, and the contact numbers themselves — because a datalist pick writes
   one field, not two.
2. `components/shop/quotation-panel.tsx` — Buyer card (`:758`): a `<datalist>`
   on `qBuyerReact`, and give the contact input an id + label (`qContactReact`)
   with its own `<datalist>`. Picking a suggestion writes through the existing
   `q?.setField("buyer" | "contact", value)`.
3. Tests: `tests/view-quotation.test.mjs` for the snapshot lists (dedupe, trim,
   test quote excluded); no e2e needed for a datalist.

Acceptance on `pg:dev` (`:3999`, code `test`): typing `kri` in Buyer offers
"Kristelle Sumbilon"; choosing it fills the name, and the contact box offers the
numbers saved with that buyer. Nothing new is stored.

## Slice 2 — `customerId` field and the picker

1. `webapp/index.html` — `normalizeQuote` (`:4397`) gets
   `customerId: typeof q.customerId === "string" ? q.customerId.trim() : ""`.
   This must land **before** anything writes the field: `normalizeQuote` rebuilds
   every quote from an explicit list and drops what it does not name, so an id
   written by any other route disappears on the first open-and-save.
2. `newQuote` (`:4509`) starts a draft with `customerId: ""`; a duplicated
   quote keeps its customer's id, because it is the same buyer.

   (Corrected 2026-12-06: the first draft of this step said the clone/copy path
   also starts with `""`, which contradicts the next clause. The copy keeps the
   id — `duplicateCompletedQuote` does not touch `customerId`.)
3. `lib/shop-model.mjs` — `newCustomerId()`: `c-` + 8 lowercase hex, generated
   once at pick time. No name input, no hashing; tests inject the id rather than
   asserting a value. Beside it, `customerOptions(quotes)`: the distinct ids in
   use with the newest buyer name per id, for the picker's list. Deliberately
   simpler than slice 3's grouping — it never invents an option for a quote that
   has no id.
4. `quotationSetField` (`:6713`) gets a `customerId` branch: accept an id minted
   by `newCustomerId()` or the empty string, reject anything else. Editing the
   buyer name afterwards must **not** change the id.
5. `components/shop/quotation-panel.tsx` — the Buyer card gets the picker: a
   select of existing customers (label = name, value = id) plus "New customer",
   which mints an id and keeps the typed name. The chosen id shows on the card;
   `snap.customerId` comes from the view snapshot like `buyer`.
6. Tests:
   - round trip: a record with `customerId` survives load→save; a record without
     it gains `""` rather than being dropped;
   - `newCustomerId` shape and no collisions across many draws;
   - `setField("customerId", …)` writes through the bridge and a name edit does
     not move it;
   - a save whose completed record carries a different `customerId` still returns
     the stored record (the merge rule is unchanged).

   The load→save round trip and the setter are inside `webapp/index.html`'s
   script, which has no module boundary to import, so those two are source
   checks in `tests/hard-c-quotation.test.mjs` rather than behavioural tests.
   `lib/shop-model.mjs` and the view snapshot are tested by calling them.

## Slice 3 — grouping helper and read model

No screen changes in this slice; it makes the grouping rule exist once, and that
rule is owned by §3.14 Customer in the Proposed Data Schema — §3.13 keeps only
the `customerId` field.

1. `lib/shop-model.mjs`:
   - `normalizeBuyerName(value)` — NFD-strip accents, lowercase, punctuation to
     space, collapse spaces, trim. Used only as a fallback key.
   - `customerKeyOf(q)` — `q.customerId` when non-empty, else
     `"name:" + normalizeBuyerName(q.buyer)`.
   -    `customerGroups(quotes)` — one entry per key: `{ key, customerId,
     displayName, contacts: [], socials: [], address, quotes: [] }`.
     `displayName`, `socials` and `address` are read from the newest quote in the
     group that actually carries the field, never stored: a customer row is a
     view of the quotes, so there is no second copy to drift. `note` and
     `isActive` are deferred with the directory screen that would edit them.

     Two corrections made while building it (2026-12-06): the list is sorted by
     `displayName` with the same base-sensitive compare `customerOptions` uses,
     not with `compareCustomers` — that helper orders quote rows by a chosen mode
     and lives in `presentation-state.mjs`, which already imports this module,
     so calling it here would be a circular import. And a field comes from the
     newest quote that has one, not simply the newest quote: a save with a blank
     address must not blank the row.
2. Tests in `tests/shop-model.test.mjs`: same id groups across different buyer
   spellings; two names with one id stay one customer; id-less quotes group by
   normalized name; a mixed group (one quote with an id, one without, same name)
   stays **two** groups until the shop assigns the id — the fallback is not a
   merge.
3. The future directory is the first real consumer. The slice-2 picker keeps its
   `customerOptions` list until something needs the name fallback on screen. The
   Orders book keeps one row per quote; its money summary keeps using
   `quotesForCustomerBook` / `customerBookByDpMonth` unchanged.

## Out of scope

- The customer directory screen: it has no owner yet. `ordersView` is one row
  per quote, so a directory is a new screen, not a change to this one.
- Merging two existing customers (two ids, one person): the shop picks one id on
  future quotes; open quotes can be edited, completed ones cannot.
- Any `migrations/*.sql`, `scripts/migrate-seed.mjs` or live `npm run migrate`
  step. This plan writes no data outside the app.

## Risks and limits

- **Completed quotes stay id-less.** `mergeQuoteRecords` re-imposes the stored
  record, so the 6 closed orders can never take a picker id through the UI. They
  group by name fallback forever. Accepted; it is why the fallback exists.
- **The fallback is a grouping heuristic, not identity.** It merges "Lance" and
  "lance" and splits "Lance" and "Lance Cruz". Only the id is authoritative.
- **Most existing quotes are id-less on purpose** — see "What happens to the 18
  saved quotes": the fallback, not the id, carries every quote the shop has not
  picked a customer for.
- **`customerId` is a display key**, not an auth boundary: nothing scopes reads
  by it, and two quotes with one id are only as correct as the shop's pick.
- **Phone is never the key.** Numbers change, and one customer may hold several;
  the contact box only feeds suggestions.
- **The field must ship with `normalizeQuote`'s whitelist**, or the first
  open-and-save drops it (see slice 2, step 1).

## Order and verification

Slice 1 → 2 → 3, each green before the next.

- `npm test` after each slice (prebuild, typecheck, unit, reconcile).
- Slices 1–2 on `pg:dev` (`:3999`, code `test`): suggestions appear and fill;
  save a quote with a picked customer, reload, and the id is still there;
  `Update quote` with an edited buyer name keeps the id; the Orders book still
  reads 18 quotes / ₱50,469.00 (the test quote never appears), because grouping
  pays nothing into the totals.
- Slice 3 is model-only: the unit tests above are the evidence.
