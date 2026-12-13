# Customers as its own section — design record (2026-12-07)

**Kind:** redesign. The owner of the customer directory moves from the Orders
section (its `Customers` mode) to a new `Customers` section with two submenus.

**What this revises:** `docs/superpowers/plans/2026-12-05-customer-identity.md`,
slice 4, "Where it lives" — the paragraph that chose *"Inside the Orders section,
as a second table beside the quote list — not a new `/customers` section"* and
counted the six enumeration points a section would cost. The shop owner asked for
the menu instead, so those points are paid: `SHOP_SECTIONS`,
`CUSTOMER_VIEWS`/`pathForCustomers`/`customersViewFromPathname`,
`TABS` + `#panel-customers`, `SHOP_NAV` + `CUSTOMER_NAV_CHILDREN`, the
`CustomersNavItem` in `app-sidebar.tsx`, `CustomersPanel` / `AddCustomerPanel`
under `data-customers-react`, the route `app/(shop)/customers/[[...view]]`, and
`e2e/smoke.spec.mjs`'s `SECTIONS`.

The rest of the identity plan stands: `customerId` is chosen, never derived; the
directory groups by id with the normalized-name fallback; a test quote never
reaches the book; completed quotes can never take an id.

## Why the owner changed

`AGENTS.md` had already recorded a `Customers` section being retired into
`orders` (title `Orders`, route `/orders`). That answered "where does the money
summary live", not "where does the buyer book live": by 2026-12-07 the directory
was a mode inside a workflow tab, behind a segment whose placement competed with
Show/Hide completed, above money cards that count the quote book rather than the
directory. OrbynAdmin's shell (`src/config/nav.ts`) keeps `Customers` as a
top-level nested parent with `All Customers` / `Add Customer`, and the owner
asked for that shape here.

## The shape

- `/customers` — **All Customers**: the directory, its own search
  (`ui.custDirSearch`), no completed filter, no money cards.
- `/customers/new` — **Add Customer**: the form.
- `/customers/all` redirects to `/customers`; any other child, or a third
  segment, is a 404.
- Sidebar: `Customers` is a collapsible parent with two children, matching the
  Calculator and Inventory pattern; both access roles see both.
- `customerViewMode` is client path state (like `inventoryViewMode`), never
  stored, and the shell reads it through its own bridge channel.

## What moved, and what did not

Moved into `lib/view-customers.mjs` (`customersView`): the row builder, the row
search, the empty descriptors. It reads `customerGroups` from `shop-model.mjs`,
so the grouping, newest-field and test-quote rules still have one owner.

Stayed in `lib/view-orders.mjs`: `customerFilter` (the strip naming whose quotes
a filtered list is showing), the list's own `custSearch`/`custSort`/
`custShowCompleted` controls, and the money summary. The Orders snapshot lost
`mode` and the `customers` block, so `ui.custMode`, `orders.setMode` and
`data-orders-mode` are gone.

A row click is still one intent: `customers.showCustomer(key)` sets
`ui.custKey`, clears the quote list's search and switches to `/orders`, where the
existing filter paints the strip. That filter is the reason the section can be
extracted without touching the merge or save paths — it was always presentation
state over the same quotes.

## Add Customer: a quote, not a customer table

There is no stored customer record in this product, and this change does not add
one. A customer exists as the `customerId` on quotes, so the form (buyer name,
contact, address — real labels, no placeholder-as-label) mints an id with
`newCustomerId()`, starts a fresh `state.current` quote carrying those fields,
switches to Quotation, and says that Save records it. It refuses a blank name and
asks through `openConfirm` before replacing a draft with unsaved work
(`quoteDraftIsDirty`).

The rejected alternative was a `state.customers` entity (id, name, contact,
address, note, active) with its own normalize/merge/tombstone rules. Rejected
because it duplicates the buyer fields quotes already hold, so every quote edit
would raise "which copy wins", and it would put a new record type on the
full-state write path (409 merge, completed-record rules) for no screen the shop
asked for. The identity plan's "Out of scope: directory write features" line is
still true — this form writes a quote, not a customer.

## Seams

| Job | Owner |
|---|---|
| Grouping, newest-field rule, test-quote exclusion, name order | `customerGroups` (`lib/shop-model.mjs`) |
| Directory rows, row search, empty state | `customersView` (`lib/view-customers.mjs`) |
| The haystack a customer search reads, on both screens | `customerSearchText` (`lib/shop-model.mjs`) |
| Which buyer a filtered quote list belongs to | `customerFilter` + `visibleRecords` (`lib/view-orders.mjs`) |
| View path state, fallback for a stale key, one write to switch sections | blob (`webapp/index.html`): `customerViewMode`, `requestCustomerView`, `showCustomerQuotes` |
| Minting an id, starting the quote, asking before replacing a draft | blob: `customers.addCustomer` |
| Painting | `components/shop/customers-panel.tsx`, `add-customer-panel.tsx`; the blob paints the same snapshot into `#customersVanillaSurface` (`renderCustomers`) when the React peel is absent, with the same eight columns in the same order — Balance (carrying `data-customer-owed`) and Last activity included, which the fallback had been missing |

## The Buyer card is the customer, 2026-12-07

The buyer's name is no longer typed. The card is one picker over the All
Customers directory — a search box (`#qCustomerSearchReact`) and a dropdown of
rows anchored under it (focus or typing opens it, a pick or a blur closes it,
Escape closes it too), filed customers by id and unfiled buyers by
`name:<normalized>` — plus the quote's own row when no record holds it yet (Add
Customer mints an id and opens the quote before its first save). `lib/view-quotation.mjs` builds `customerPicks`
and `customerPick`; pressing a row calls `quotation.pickCustomer(key)`, which
writes `customerId` and `buyer` from that row in one commit, and loads the row's
number, address and handles with them — the newest value any of that customer's
quotes carries, written only when the customer has one, so a pick never blanks a
field the shop typed. Picking a `name:` row writes `customerId` as empty, because
that row is a buyer no record files and has no id to write — so a pick of one
**unfiles** a quote that already had a customer. That is a stated decision, not a
slip: the row is a different identity from the filed customer it resembles, and
keeping the old id would leave the quote claiming a customer while showing
another buyer's name; picking the filed row again re-files it. The free-text box
and its name datalist are gone, so no typed name can become a customer.

The search filters those rows by every cell a row carries: the name, the id,
every number the customer has ever had, the address, each handle as
`platform handle`, and every quote number that customer has — the stored
spelling and the migrated one — so `0917`, an old number, `KM00456` and
`lance.makes` all find their customer. The quote number is there because it is
the reference the shop quotes to a buyer: a call about "that order" has to find
the person it belongs to. It used to read only the name and the key, which left a shop holding a
phone number unable to find the person on the one screen it was about to pick
them from, while the directory above already searched the other cells.

That fix first shipped as a second rule, and the two disagreed in three ways: a
handle typed with a space between its words matched the picker and not the
directory, the picker read only the newest number while the directory read all
of them, and the picker also searched its `name:<normalized>` key. The haystack
now has one owner — `customerSearchText` in `lib/shop-model.mjs`, beside
`customerGroups`, which is the shape it reads — and the directory's
`customerRowMatches` calls it too. `customerPickMatches` / `filterCustomerPicks`
in `lib/customer-search.mjs` (pure, React-shared and now served as well, because
the directory's view imports it) own only the term — and own all of it:
`customerSearchTerm` is the trimmed, lowercased, empty-means-every-row rule's one
home, and `customerTextMatches` is what a pick and a directory row both answer
with. The directory used to trim and lowercase its own copy of that rule; two
homes for one normalization is the same drift the haystack had, so the view now
imports the rule and prebuild serves the module next to `view-customers.mjs`. The pin is the agreement
itself in `tests/view-quotation.test.mjs`: for each of a number fragment, an old
number, an address, a handle, a spaced handle, a platform name, an id, a quote
number and an older quote's number, the
keys `customersView` returns and the keys `filterCustomerPicks` returns are the
same list — so a rule of its own creeping back into either screen fails the
test. Two named cases there keep two empty answers from agreeing by accident. A
blank search still shows the whole directory and a miss shows nothing.

Creating a customer is Customers → Add Customer and nowhere else: the list's
last row, **New Customer**, opens `/customers/new`, and `newCustomerId()` is
called once in the whole client, inside `customers.addCustomer`. A quote can
therefore only exist for a buyer already in the directory.

Consequences, accepted:

- A buyer name cannot be renamed on a quote. `customerGroups`' newest-name rule
  is still the model's, and `tests/view-customers.test.mjs` still proves it; it
  has no card path left. Renaming is Customers' job instead (below).
- The Update-quote buyer-swap prompt is only reachable by picking a different
  customer — the change of name rides the pick.
- A pending quote from the public order form keeps the name it was submitted
  with, read-only on the card; it is filed by picking that buyer or a customer.

`e2e/customer-pick.spec.mjs`, `e2e/customers-mode.spec.mjs` and every spec that
needs a named quote create it through Add Customer now.

## Rename: one name per id, 2026-12-07

Removing the typed name left no way to fix a customer's spelling, so the
Customers section gained one: a **Rename** button on each filed row
(`data-customer-rename`) turns the row's name into an input with Save/Cancel
(Enter saves, Escape cancels, a blank name is refused) and calls
`customers.rename(id, name)`. The id — and therefore every quote, its number and
its payments — is untouched.

Why it needs a stored map: a closed order keeps the buyer it was closed with —
`renameCustomer` writes the map entry *and* the buyer name on that customer's open
quotes, and leaves a closed order alone — so a rename that only rewrote quotes
would miss a customer whose orders are all closed, exactly when a spelling is
noticed. `state.customerNames` holds one name per minted id and
`customerGroups(quotes, names)` lets it win over the newest quote's name, so the
directory, the Orders filter strip and the Buyer card's picker all read the new
spelling; an open quote also carries it on a fresh print.
`mergeCustomerNames` is the stored rule (a map this write sends wins outright,
like the category list; a page that sends no key keeps the stored one) and
`normalizeCustomerNames` keeps only a minted id with a non-blank name.

An entry is pruned when no stored quote carries its id: `mergeCustomerNames`
takes the merged quote list and drops every id that list no longer names, so a
customer whose quotes were all deleted does not hold a name forever. The merged
list is the only side worth reading — a stale page's payload omits quotes it
never held, and pruning against the payload would delete the name of a customer
whose orders are all closed, which is the one rename this map exists to survive.
The cost, accepted: the map is derivative, not a registry. It cannot outlive its
quotes, a customer whose last quote is deleted is forgotten name and all (its id
is never reused, so nothing can come back for it), and a write that drops an open
quote the payload never mentioned drops that customer's name in the same stroke.
`normalizeCustomerNames` stays the shape rule; the prune lives in the merge,
because only the server's write has the merged list — a device's own copy can be
behind.

Cost, accepted: one new state key, `state.ts` merge, a `customerGroups`
parameter threaded through three view builders and the picker, a row control in
`components/shop/customers-panel.tsx`, and the truth that a completed order's
paper cannot be renamed. A name-only row has no id, so it has no Rename; filing
it is still the picker's job.

## The card offers what the customer has now, 2026-12-07

A pick copies the customer's details once, and that copy is the card's own from
then on. It goes stale the moment another of that customer's quotes carries a
newer number or address: the directory shows the newer one, the card holds the
older, and nothing on the screen says so. Live mirroring was rejected: the
number and the address are what the shop copies into a message or a waybill, so
a card reading them from `customerGroups` at render time would change under the
cursor with nothing recording what was sent. The quote paper prints the buyer's
name only — never the contact, the address or the handles — so the staleness is
a copy-and-message problem, not a printed-paper one. The card offers the value
instead. `customerPicks` rows carry `contact` and `address` beside the name, and
when the picked row's value differs from a field that holds one, a muted line
under that field
(`data-customer-hint`) reads "Using an old contact number" or "Using an old
address" beside an **Update to latest** button, whose tooltip names the value it
would write. Pressing it writes that one field through `setField`, so the change is an ordinary edit of this
quote: nothing stored moves until the quote is saved. An empty box gets no line
either, since it holds no old value to replace. *(A completed order used to show
no line because its fields were locked; since 2026-12-13 it shows one, and the
button writes like any other record's.)* Re-picking the row remains
the bulk apply, since a pick writes the number, the address and the handles;
the line is the way to take one field without touching the others.

## What a directory row says, 2026-12-08

A row answers two questions the shop actually asks, from the quotes it already
holds and with no new state: `valueLabel` (the lifetime grand total it already
had), `balanceLabel` (what is still unpaid, summed from
`quotePaymentSummary(q).balance`, shown as a dash when nothing is owed so the
column reads as "who owes me"), and `activityLabel` (the newest `savedAt` — the
last time any of their quotes was saved, which is not the newest paper date
`lastQuoteLabel` shows). `formatQuoteDate` now accepts an ISO datetime as well
as a bare day, because a save stamp carries a time.

A filed row shows no id: the minted `c-…` value is the join key the quotes, the
rename map and the alias map share, not a customer number the shop reads or
quotes to anyone — a random draw, so it carries no order and no short form — and
the reference the shop does read is the quote's number. It stays on the row as
`data-customer-id` and in its tooltip, so a spec can still pin it and a
support call can still ask for it; the visible tag is now only the `by name`
status an unfiled row wears.

Paid-ness is the existing payment rule and not a second one: a quote holding a
`payments` key is read from its ledger, a legacy quote without one from its
status, so a settled customer's balance is zero either way.

## A closed buyer can be filed, 2026-12-08

A buyer whose orders are all closed and was never filed could never be filed: a
pick was refused on a completed order, and the merge kept the stored record
whatever the payload said. Its name could not be corrected either, because the
name box is gone. (The pick and the merge changed on 2026-12-13 — every quote is
editable now — but the alias below is still the rule: it joins closed orders
without rewriting a record, which is what keeps one customer's history in one
row.)

`state.customerAliases` fixes it without touching a stored record: a name-only
row's grouping key (`name:<normalized>`) maps to a customer id that already holds
a quote, and `customerGroups(quotes, names, aliases)` resolves every key through
`aliasCustomerKey` before grouping, so those closed orders read as the
customer's. The Orders filter and the card's picker resolve the same way, which
is what keeps one directory row and one filtered list agreeing about who a quote
belongs to. The control is a **File** button on each name-only row
(`data-customer-file`) that opens a select of the customers that already exist
and writes one map entry through `customers.file`.

The shape and the merge are the name map's, for the same reason: a map this
write sends wins outright, an omitted key keeps the stored one, and entries are
pruned against the **merged** quote list, so an alias whose customer no longer
names a quote is dropped rather than left dangling. `normalizeCustomerAliases`
keeps a `name:` key or a minted id as the source, never the entry's own key, and
requires a minted target; `fileCustomerByName` adds the one fact only the book
knows — the target has to exist — and refuses anything else.

Smaller than minting: an alias may only point at a customer that already holds a
quote. Filing a buyer nobody exists for is two steps (Add Customer, save that
quote, then File), because minting an id for a name row would need
`mergeCustomerNames`' prune to treat an alias target as held — a second exception
to a rule with one owner. The normalizer still accepts a minted id as a source
key, so joining two filed customers is a control and a write, not a reshape —
built on 2026-12-08, below.

Rejected: rewriting `customerId` on the name row's open quotes — it cannot reach
the closed ones, so the alias is still needed, and two rules would then describe
one fact. Rejected: allowing a pick on a closed quote — the merge re-imposed the
stored record, so the pick would have looked like it worked and reverted on the
next write. *(Updated 2026-12-13: every quote is editable, so that reason has
lapsed and a pick on a closed quote now lands. The alias stands as the join the
directory, the Orders filter and the card's picker share, and File/Merge/Unfile
are its controls.)*

Costs, accepted: a third customer map on the full-state write path (its own
normalize, merge and prune), a `customerGroups` parameter at four call sites,
an alias whose target is later deleted falls through to the name key rather than
erroring (the row splits again instead of rendering an id with no name), and a
`ui.custKey` set to a name key before filing goes stale — the existing stale-key
rule, so it filters nothing rather than emptying the book.

## Add Customer warns before a second id, 2026-12-08

A customer is only the id a quote carries, so the same person entered twice is
two customers, each holding half of that person's history — and no screen can
join them: a pick was refused on a completed order, the stored record was
re-imposed, and nothing rewrites a quote's id. The form therefore warns before
anything is minted. *(The refusal and the merge changed on 2026-12-13; the
warning still stands, because two ids for one person still cannot be joined by
any control — only an alias, Merge, or a hand edit of the records.)*

Nothing new is stored. `findCustomerMatch(quotes, names, fields)` in
`lib/shop-model.mjs` builds the existing `customerGroups` and asks it whether the
typed number (exact, trimmed) or the typed name (normalized the way the book's
name key is) already answers to a row; the number decides when the two point at
different customers, because a number belongs to one person and a spelling is
shared. A match makes `customers.addCustomer` start nothing — it returns the
match with that customer's newest quote — and the form names the customer and
how many quotes they have (`data-add-customer-match`), offering **Open <name>'s
newest quote** (opened on the Quotation tab, so the order is written against the
customer the shop already has; the newest quote still *open* wins over a newer
closed one, because the way out is to write the next order against that customer,
and a customer whose orders are all closed falls back to the newest closed order,
which opens like any other record) or **Add anyway**, which is
`addCustomer` with `force: true`; a namesake added on purpose still gets its own
id. A test quote never matches, because the book drops it before grouping.

Smaller than storing a rule on purpose: a name is shared, so two real people
with one name get the warning too. It is a warning, not a refusal — the shop
answers it — which is what keeps the guard from blocking real work.

An unfiled row is not a customer, and the guard used to read it as one: typing
the name of a buyer whose quotes were never filed answered that the name "already
belongs to" that buyer and offered its newest quote — which, for a buyer whose
orders are all closed, is a locked order. `findCustomerMatch` still returns such
a row (its `customerId` is empty, the same rule the directory prints as "by
name"), and the form now branches on that: a filed match keeps the warning and
its two ways out, while an unfiled match has its own notice
(`data-add-customer-unfiled`) that names the row and its quote count, says a
by-name row is not a customer and that adding one splits nothing, and offers
**Add <name> as a customer** — the same `addCustomer` call with `force: true`
the form was already making. No Open button there: the row's only quotes may all
be closed, and a closed order is not where the next order is written. What
follows is the step the section above already names — save the quote, then File
that by-name row under the new customer. The match still carries a `quoteId`
(that row's newest quote), which is exactly why this branch must not read it.

The guard also prefers a **filed** group when a by-name row and a customer both
carry the typed number: the groups arrive in name order, so without that the row
could win and the form would offer to add a second id for a person it already
holds. The number still decides between two filed customers.

## A join is named, and can be undone, 2026-12-08

Filing wrote a map entry the moment its button was pressed, and its select opened
on `filed[0]` — the first customer in directory order. A press that skipped the
select filed a buyer's closed history into whichever customer sorts first, with
nothing on screen naming the join and nothing able to take it back:
`fileCustomerByName` only adds, and no control sent a map with a key missing. Two
filed customers had the same problem from the other side — the duplicate warning
offers **Add anyway**, which creates exactly the split nothing could join, while
the normalizer already accepted a minted id as an alias source.

Both controls now wait for a choice and name what they will do:

- **File** opens on **Choose customer**, and its button is disabled until one is
  picked. A line (`data-customer-file-note`) then reads that buyer's quote count
  and the customer it joins, and says no quote is rewritten and that Unfile on
  that row undoes it.
- **Unfile** (`data-customer-unfile`) sits on any row that holds a join, over a
  select of exactly those joins — each labelled by the row it would bring back,
  the name with "(by name)" or "(customer)" after it — with a line
  (`data-customer-unfile-note`) naming the outcome.
- **Merge** (`data-customer-merge`) joins two filed customers, with a select of
  the others, the same disabled-until-chosen rule, and a line
  (`data-customer-merge-note`) naming both sides, the count the target ends with,
  and that the target keeps its name.

`customerGroups` names each join it absorbed on the row it landed in (`joins`:
the source key, that key's newest buyer name, `name` or `customer`, and its quote
count), so the screen never re-derives what the grouping already decided — the
same reason the haystack lives beside it.

`unfileCustomer(aliases, key)` deletes one entry and refuses a key the map does
not hold. `mergeCustomers(quotes, names, aliases, from, to)` writes the source's
key to the target and makes two other edits in the same write: every buyer
already filed under the source is re-pointed at the target (the map is read one
hop, so a child left pointing at a source with no row of its own would invent
one), and the target's current name is pinned into `customerNames` when it has
none. The pin is what makes "the target keeps its name" true: a group's name is
its newest quote's buyer, and the source's newest order can be newer, so without
it a merge could rename the customer the shop merged into.

Neither write touches a stored quote. The source's quotes group under the target
because the grouping resolves the key, which is the rule that already carries a
filed name row; a completed order could not take a new id anyway.

Costs, accepted: un-filing a merge brings the customer's row back but leaves a
buyer that was filed under it with the survivor — the re-point has no history to
walk back, and this product keeps no join log; a merge of a source that already
has buyers filed under it re-points them too, so an unfile does not restore their
original target either; and both controls are React-only, so a page without the
peel still has no way to join or undo (its table has no row controls at all).

## The directory can be ordered, 2026-12-08

Balance answered "who owes me" only if the shop read every row: the directory
kept `customerGroups`' name order and had no other. Its Balance and Last activity
headers are now sortable (`ui.custDirSort`, `customers.setSort`), mirroring the
Orders table's header sort — each column opens on the answer worth seeing first
(largest balance, newest save), a second press turns it around, and the name
column, pressed or left alone, is the grouping's own order. The active column is
announced with `aria-sort`, and the panel reads it from the snapshot's `sort`, so
the screen never re-derives which order the rows are in.

The sort lives in `lib/view-customers.mjs`, after the search has narrowed the
rows, and reads two raw fields each row now carries beside its labels:
`owedCents` and `activityAt` (the newest `savedAt`). A label cannot be sorted —
`₱1,000` reads below `₱900` — and the display date drops the time that two saves
on one day differ by. A zero balance is a real value and sorts where zero
belongs; a customer whose quotes were never saved has no activity at all, and a
dash is not a date, so those rows sit last whichever way that column is read.
Ties keep the grouping's name order: `sort` is stable, so returning 0 is the
tie-break rather than a second name rule. A mode the view does not recognise is
name order, not a crash.

Costs, accepted: one more `ui` key, device-local and never stored, so two
devices can read the directory in different orders; the snapshot carries the two
raw sort fields beside their labels, which is the one duplication here. A page
without the React peel paints the rows it is handed in that order and presses the
same columns: its Customer, Balance and Last activity headers are `.th-sort`
buttons over `customers.sortBy`, with `syncSortHeaders` painting the arrow
and `aria-sort` from the snapshot's `sort`, and the toggle rule in
`nextCustomerSort` so neither table decides a second press on its own. The
fallback wears `table.cust` — it had no table styling before 2026-12-08 — so its
labels separate and each figure sits under its own header, its numeric cells
carry `num`, and its name is a plain `.cust-name` button instead of the shop's
padded `.btn`, which had inflated every row by a third.

## Verification

- `npm test` — prebuild, typecheck, 1406 unit tests, reconcile. Green (the count
  is the run this work was finished on; it moves with every later test).
- The no-peel surface was read in a real browser on 2026-12-08 (`pg:dev`, peel
  off): Balance desc/asc, Last activity desc and Customer ascending each reorder
  the rows, move `aria-sort` and the arrow, and right-align the Balance figures
  under their header. That pass is what caught the missing table styling.
- `tests/view-customers.test.mjs` owns the directory model: the row build, the
  columns, the filed-buyer join, the joins a row names so one can be undone, and
  the order (balance and activity both ways, the zero row, the row with no save
  stamp, ties, an unrecognised mode, and a narrowed list).
- `tests/shop-model.test.mjs` owns the two writes that undo and merge: a name
  join's entry deleted (the rows split, no quote rewritten), a merge of two ids
  (the source joined, a buyer filed under it re-pointed, the target's name
  pinned), and the refusal of a self-merge, a non-minted side or an id no quote
  carries.
- `tests/shop-model.test.mjs` owns `findCustomerMatch` (a number, a normalized
  name, the number winning when they disagree, a by-name row answering with no
  id, a filed customer beating a by-name row on the same number, a test quote,
  no match) and the alias map (normalize, merge, resolve, file, undo).
- `tests/view-orders.test.mjs` keeps the filter tests and pins that a filed key
  opens the customer's filtered list.
- `tests/hard-c-customers.test.mjs` pins the menu, route, bridge, both panels and
  the directory's columns.
- HTTP on the PGlite copy: `/customers` 200, `/customers/new` 200,
  `/customers/all` 307 → `/customers`, `/customers/nope` 404,
  `/customers/new/extra` 404.
- **Not run here:** the browser suite. The owner runs
  `npm run e2e -- customers-mode.spec.mjs`,
  `npm run e2e -- customers-filter-empty.spec.mjs` and
  `npm run e2e -- customer-card.spec.mjs`; the first presses the nested sidebar
  menu, the second walks directory rows into the filtered empty state, the third
  owns the rename, the pick that loads the details, the line that offers the
  customer's newer number and address without writing it, and the duplicate
  warning that opens the quote it found.
- `e2e/customer-card.spec.mjs` owns the duplicate guard's two ways out: a buyer
  with an open quote lands on it, and a buyer whose every quote is closed lands
  on that order, which opens on Update quote (2026-12-13: every quote is
  editable). Its File test also asserts the editor opens on no choice, that the
  line names the join, and that
  Unfile restores the buyer's row and the reload keeps it undone; a further test
  merges two filed customers and reads the map back from the server. The second one is
  the fallback the model test alone could not show. Both of that file's scans of
  the book — this one and the File spec's — take their groups from
  `customerGroups`/`quoteIsCompleted` in the served `shop-model.mjs` (`import()`ed
  in the page) rather than from a key written in the spec, so a seed whose
  spellings fold together or carry an alias cannot hand the test a row with
  something still open in it. Each candidate name is then put to the guard's own
  `findCustomerMatch`, and the scan takes the `quoteId` that answer carries
  rather than computing a newest quote of its own — with the group accepted only
  when its name resolves back to it, which is also what settles a namesake. So
  the id the spec asserts is the quote the press will open, and there is no
  parallel rule left to drift from it.
- The filed-buyer join is `e2e/customer-card.spec.mjs` too: a closed name-only
  buyer is filed under a customer from its **by name** row, the customer's row
  then holds both quotes under its `data-customer-id`, the name row is gone, the
  join survives a reload, the closed quote still carries no `customerId` — the
  map is the join, not a rewrite — and Unfile puts the name row back. Two more
  tests there: a merge of two filed customers (the target's row holds both quotes,
  the map joins the ids, the source's quote keeps its own id), and an unfiled
  buyer typed into Add Customer getting the add-as-a-customer notice rather than
  a duplicate warning.
