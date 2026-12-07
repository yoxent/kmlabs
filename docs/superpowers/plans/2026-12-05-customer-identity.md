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

## Slice 4 — customer directory (read-only, inside Orders)

Sliced 2026-12-06, before any code. The first real consumer of
`customerGroups`. Built the same day as written: `lib/view-orders.mjs` builds
the `customers` block, `orders-panel.tsx` paints it and the mode segment,
`ui.custMode` and `orders.setMode` carry the mode.

### Where it lives

**Inside the Orders section, as a second table beside the quote list — not a
new `/customers` section.** This revises the out-of-scope line below, which
assumed a directory must be a new screen because `ordersView` is one row per
quote. Two facts argue the other way:

- The `customers` section was deliberately retired: `AGENTS.md:87` records that
  it is now `orders`, and a stored `customers` tab id falls back to the default
  section through `applyTab`. A new section re-adds an id that route already
  treats as stale.
- A section costs six enumeration points before a row is painted — the `TABS`
  registry and its `panel-<id>` markup in `webapp/index.html`, `SHOP_SECTIONS`
  and `SHOP_NAV`, the mount and `data-*-react` attribute in `shop-shell.tsx`,
  the `SECTIONS` list in `e2e/smoke.spec.mjs`, plus docs. A mode reuses all of
  them, and the Orders panel already owns the buyer book's money summary and
  monthly preview.

The panel gets a segmented control in its header, the same shape as the
existing Show/Hide completed pair: **Orders · Customers**. `ui.custMode`
(`"quotes"` default) joins the defaults in `presentation-state.mjs`.

### What it must reuse, not rebuild

| Job | Owner to call | Why not a local copy |
|---|---|---|
| Grouping, newest-field rule, test-quote exclusion, name order | `customerGroups` (`lib/shop-model.mjs`) | It is the reason slice 3 exists; a second pass would re-open the blank-field and fallback questions |
| Per-customer value | `quoteGrandTotal` per quote in the group, summed | The directory shows the same money the Orders table shows per row |
| Money and date labels | `money` (`lib/dom.mjs`), the `formatQuoteDate` already local to `lib/view-orders.mjs` | `formatQuoteDate` is already copied in four modules; a fifth copy is drift, and this slice needs no new date code |
| Search/empty-state pattern | the existing `customerMatchesSearch`/`buildEmpty` shapes in `lib/view-orders.mjs` | Same panel, same vocabulary ("No customers match") |
| Table CSS | `.cust` styles the Orders table already uses | No new design surface |
| Bridge | `orders` actions in `components/shop/kmlabs-shop.ts`; one new `setMode` | The view channel is section-keyed; a second channel id would need a section that does not exist |

No new lib module and no `PREBUILD_MODULES` entry: the customer block is built
inside `lib/view-orders.mjs` and rides the existing `orders` snapshot, so the
blob, the panel and the tests keep reading one file and `pg:sync` is not needed.

### What the seed says the screen must handle

Measured on `pg:dev` (`:3999`, code `test`) at revision 8137:

- `customerGroups` → **18 rows**: 17 by name fallback, 1 by id (`c-21733446`).
- Orders today → **13 rows** by default (6 completed hidden), **19** with Show
  completed, and that 19 includes `KT00001`.

So the two tables legitimately disagree, and the mode must not pretend
otherwise: the Customers table shows 18 while the quote list can show 13 or 19.
The mode therefore (a) hides the Show/Hide completed pair while it is active —
the directory is a book of buyers, not workflow — and (b) carries a one-line
note that test quotes are left out, the same sentence the summary tooltips use.
The search box stays shared (`ui.custSearch`): a quote-number search that finds
no customer lands on "No customers match" rather than a silently different
filter.

### Smallest first slice (read-only)

1. `lib/view-orders.mjs` — internal `buildCustomers(state, ui)` returning
   `{ empty, rows }`, added to the `ordersView` snapshot as `customers`, with the
   mode at the snapshot root (`mode: "quotes" | "customers"`) rather than inside
   `toolbar`, which is the quote list's own controls. Row: `{ key, customerId, name, quoteCount, valueLabel,
   lastQuoteLabel, contactLabel, addressLabel, social }`, drawn from one
   `customerGroups(state.quotes)` call, no re-sorting (the group order is
   already the name order). No sort headers, no per-row actions, no editing.
2. `components/shop/orders-panel.tsx` — mode segment, the second table, and the
   empty/no-match states. Default `snap.customers` to `null` and hide the
   segment when it is missing: an open tab can still be serving a snapshot from
   the previous blob (`AGENTS.md` records this crash class in the Buyer card).
3. `components/shop/kmlabs-shop.ts` — `orders.setMode(mode)`; `webapp/index.html`
   stores it in `ui.custMode`, rebuilds and notifies through the existing
   `shopViews.orders` path.
4. Tests: `tests/view-orders.test.mjs` for the customer block (18 rows from a
   fixture mirroring the seed; `KT00001` absent; the id row and the name rows in
   one list; a blank buyer still gets its own row rather than merging; search miss →
   `no-match`; empty book → `none`), `tests/presentation-state.test.mjs` for the
   new default, and the bridge contract check for `setMode`.
5. `AGENTS.md:94` gains one clause naming the mode and that it reads
   `customerGroups`.

Acceptance: on `pg:dev`, Orders → Customers lists 18 buyers, the Kristelle row
is the only one with an id, search `lance` narrows to one row, the Show/Hide
completed pair is absent in that mode, and switching back restores the 13-row
quote list unchanged. `npm test` green.

### Row click — opens that buyer's quotes (added 2026-12-06)

This revises the "Deferred" line below that left opening a customer's quotes
unbuilt: a directory row now opens the quote list for that buyer.

- `ui.custKey` (presentation state, default `""`) holds the grouping key a row
  was opened from. It is a key, not a query: `customerKeyOf` decides it, so a
  filed row opens by its id and a name row by `name:` plus the normalized buyer,
  and there is no second matching rule.
- `orders.showCustomer(key)` (`webapp/index.html`) sets `custKey`, clears
  `custSearch` (the row is the query) and returns to Quotes mode; the blob's own
  `visibleRecords` applies the same key to its table and to its `search`/`sort`
  hooks (`KM.orders.records()` stays the whole book).
  `orders.clearCustomerFilter()` drops it, and switching to Customers
  mode does too, because a directory is a book of buyers.
- The snapshot carries `customerFilter: { key, name, isName } | null`, resolved
  from the one `customerGroups` call `ordersView` already makes. A key no saved
  customer quote holds is stale and reports `null`, and `visibleRecords` filters
  by the resolved key rather than `ui.custKey`, so a deleted quote's key cannot
  empty the list behind a filter nobody can see. The blob's copy scopes its
  staleness check to the same book, so the two never disagree about a test quote.
- The panel paints a `data-customer-filter` strip naming the customer (with the
  same `by name` tag a row wears) and a **Show all quotes** button — an empty
  quote list under a filter otherwise reads as lost data. When every quote under
  the filter is finished, an empty state names the customer and offers Show
  completed; a search that misses instead falls through to the ordinary
  `no-match` state, which already says the search was the reason. The row is the
  click target and the name inside it is a button (a focus stop), whose click
  bubbles to the row rather than a second handler.
- `e2e/customers-filter-empty.spec.mjs` is the check that renders that empty
  state: it walks the directory to a buyer whose quotes are all finished (the
  committed fixture's delivered quote in CI), reads the strip and the named
  empty state, and presses its **Show completed** to watch the finished record
  come back under the same filter. A book with no such buyer skips.

Tests: `tests/view-orders.test.mjs` (id key and name key, case and spacing under
one name key, search narrowing inside the filter, a stale key filtering nothing),
`tests/presentation-state.test.mjs` (the default), `tests/hard-c-orders.test.mjs`
(bridge and panel source), and the last third of `e2e/customers-mode.spec.mjs`
(row click → the two records and the strip; Show all quotes → both records).

### Deferred (not this slice)

- Editing a customer (`note`, `isActive`) — the stored shape stays absent, so
  there is nothing to write to.
- Sorting headers, per-customer value totals in the summary cards, export.
- Loading one — a row click opens the buyer's quotes (above); opening a quote is
  a different action with intent design of its own.
- Merging two ids into one person.

## Slice 5 — file a whole buyer name under one customer (awaiting data, not built)

**Status:** awaiting data. The design below is settled and unchanged; what is
missing is evidence that the shop needs it, so it is not built and not scheduled.

**Entry condition — build it only when the book shows one of these:**

- a name-only row with **two or more open quotes** — a buyer the shop already does
  repeat business with, still filed by name; or
- a customer id landing on a **second quote** — the picker is in use and the same
  person keeps coming back under one id.

**A case made on `pg:dev` is a fixture, not evidence.** Saving a second quote for
an existing buyer, or renaming one to match, shows the wiring works; it does not
show the shop needs the action. The condition is about the shop's own book, and
that book has neither: its copy holds 19 quotes (18 real, 1 test), none of them
carries a `customerId`, and no buyer name repeats — so neither condition holds and
nothing here is scheduled. The `c-21733446` id row an earlier draft of this
section cited was a case made on the dev copy, not a row the book contains.

### The action

One per fallback row (`customerId === ""`), and only while that row has an open
quote. "File under…" lists only the customers whose label equals the row's buyer
name under `normalizeBuyerName` — `customerOptions` filtered, not the whole book —
so the usual split, one person reading as an id row plus a name row, is one click
instead of a menu of every customer. Choosing one asks once, then files every
**open, id-less, non-test quote whose buyer name normalizes to the row's name**
under that id. Completed quotes are never in that set, and could not keep an id
if they were: `mergeQuoteRecords` re-imposes the stored record.

No match, no action: when no customer label normalizes to the row's name the row
carries no action at all rather than a menu of strangers. A misspelling or a
renamed buyer therefore stays with the picker on each quote, the limit the Risks
section already records — the menu is not the place to discover a mismatch it
cannot fix.

No money moves. The same quotes keep the same totals and one commit is written;
only grouping changes — the fallback row disappears and the target customer's row
counts those quotes.

### Model (`lib/shop-model.mjs`)

1. Export `quoteIsCompleted` (private at `:4021` today; `view-orders` keeps a
   local copy, which is why the merge and the view must not drift). One exported
   rule, so the action, the view and the merge judge "completed" the same way.
2. `openQuotesForBuyerName(quotes, buyerName)` — the set to file:
   no `customerId`, not `isTest`, not completed, and
   `normalizeBuyerName(q.buyer) === normalizeBuyerName(buyerName)` with a
   non-empty key. Returns the quote objects (the bridge mutates them in place).
   It mints nothing: this action files under an id that already exists.

### View (`lib/view-orders.mjs`)

`customers.rows[]` gains `openQuotes` (that group's non-completed quotes) and
`fileTargets`: the subset of `customerOptions(state.quotes)` whose `name`
normalizes to the row's name, in that list's order. Filtering here rather than in
the panel keeps the rule in the model and stops the menu inventing a customer; it
is empty for an id row and for a name row no customer matches, which is how the
panel knows to offer no action. `quoteCount` stays the whole row; `openQuotes` is
what the confirmation counts. Rows still carry no quote `id`.

### Bridge (`webapp/index.html`, `components/shop/kmlabs-shop.ts`)

`orders.fileCustomer({ buyer, customerId })`:

- refuses anything but a minted id (`isCustomerId`) and returns `{ filed: 0 }`
  without writing;
- builds the targets with `openQuotesForBuyerName(state.quotes, buyer)`;
- sets `customerId` on each target **and on `state.current` when the open draft
  is one of them** — the draft is a copy, so without this the next Update quote
  writes `""` and silently un-files that quote. This is the one trap in the
  slice;
- `commit()` once, then `renderOrders()` (and `renderQuote()` when the draft was
  touched), and toasts the count with the customer's name;
- returns `{ filed: n }`, so the panel can say "nothing left to file" instead of
  claiming success after a concurrent rename.

`KmlabsShopBridge` gains `orders.fileCustomer`, and `openConfirm` (which the
quotation panel reaches through a local cast today) moves into the type.

### Panel (`components/shop/orders-panel.tsx`)

Fallback rows with `openQuotes > 0` get a right-aligned Actions cell holding the
same `…` `DropdownMenu` the quote table uses; its items are the row's
`fileTargets`, so the list is one entry in the usual split. Choosing one opens the
shared dialog through `openConfirm`:

- title "File these quotes under one customer?";
- body names the count, the row's buyer and the target customer, and says
  completed quotes keep their own record;
- confirm "File them", then `orders.fileCustomer`.

Rows with no open quotes, every id row, and a name row with empty `fileTargets`
have no action. The `by name` tag stays.

### Tests

- `tests/shop-model.test.mjs`: normalization (`Lance` / `  lance `), completed
  excluded, already-filed excluded, test quote excluded, blank name returns none.
- `tests/view-orders.test.mjs`: `openQuotes` on a name row with one open and one
  completed quote; `fileTargets` naming the one customer whose label matches the
  row and staying empty when none does; rows still have no `id`.
- `tests/hard-c-orders.test.mjs` / bridge checks: the action exists in the type
  and the blob, calls the helper and `isCustomerId`, commits once, updates
  `state.current` when it is a target; the panel offers the action only for
  fallback rows with open quotes and a non-empty `fileTargets`, and asks through
  `openConfirm` before writing.
- `e2e/customer-bulk.spec.mjs` (new, one spec for this seam): two drafts with one
  buyer name → mint on one → the directory shows an id row and a name row → run
  the action → one row with `quoteCount 2`, both records carry the id after a
  reload, and the quote list itself is unchanged.

### Acceptance (only once the entry condition holds)

When a real book row satisfies it, copy that book to the sandbox (`npm run db:copy`)
and check there: the name row's menu offers that one customer and nothing else,
and a name row whose buyer matches no customer shows no action at all. File under
the id: the directory loses that one row for the same buyer count, the id row
reads `2 quotes`, the Orders total is unchanged, and no completed row appears.
Then complete one of the two and repeat: the completed quote keeps its record and
the confirmation says it was left alone. A two-quote case built by hand runs the
same path, but it is how the slice would be tested — not why it ships.

### Risks and limits

- The fallback is a heuristic: this files "Lance" and "LANCE", never "Lance" and
  "Lance Cruz". A misspelling still needs the picker on that quote.
- A tab that has not pulled a rename files the stored names, because the selector
  runs against `state.quotes` at click time. It cannot file a draft nobody saved.
- One commit writes every target. A `409` retry re-runs the merge, which keeps
  completed records and takes the payload's `customerId` for open ones — the same
  rule every other open-quote write already relies on.
- No "mint and file": that is a second decision (which name the new id takes),
  and **New customer** already covers it on one quote.
- Matching runs against the label, and `customerOptions` labels a customer with
  its newest buyer name. Renaming a filed buyer therefore leaves older name rows
  with no action even though the person is the same. If the shop hits that, the
  narrow fix is to match every buyer name saved under an id rather than its label
  alone — a one-line change in the same view filter, not a new menu.

## Out of scope

- Directory write features: `note`, `isActive`, merging, and any per-row action —
  with one exception, the awaiting-data slice above (file a name under an existing
  customer), which stays unbuilt until its entry condition holds. The read-only
  screen is slice 4; its only row action is opening that buyer's quotes (added
  2026-12-06), and no load, delete or edit row action follows it.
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
- **The grouping key trusts any non-empty `customerId`** and is not gated on
  `isCustomerId`. Mint shape is enforced where ids are written
  (`quotationSetField`, slice 5's `fileCustomer`), so the read never rejects what
  the writer accepted; a gate in `customerKeyOf` would demote a stored id whose
  format changed to the name key and split that customer in two, silently. A test
  in `tests/shop-model.test.mjs` pins the permissive choice, so changing it has
  to be deliberate.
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
- Slice 5 is parked on its entry condition (above). Do not schedule it from a
  case hand-made on `pg:dev`; wait for the shop's own book to show a repeated
  buyer or a second quote under one id.
