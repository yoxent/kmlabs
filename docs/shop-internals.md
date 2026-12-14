# Shop internals

Reference detail for the shop's subsystems: seam-by-seam behaviour, the exact
fields a writer reads, and the pins that hold each rule. `AGENTS.md` carries the
one-line rule for each of these and points here; this file carries the depth.
Read the section you are about to touch, not the whole file.

Nothing here overrides `AGENTS.md`. Where the two disagree, `AGENTS.md` wins and
this file is stale.

---

## Status, completion, and the stored paid word

Status milestone dates keep stamps the write omits (`mergeStatusDates`); the first
day a non-Pending status was reached, the calendar can override. Four status
dropdowns plus their date boxes save via **Update quote**.

**Every status is editable.** `completedOrderBlocksEdit`, `closedOrderEditable`,
`editorClosedLocked` and `quoteIsLocked` no longer refuse anything: Save updates the
record and never turns into Duplicate quote, and the agreed price follows its slot
like any other status. A changed buyer still asks the Overwrite question for a saved
quote (`buyerSwapOnSavedQuote`). Pin: `e2e/closed-order-admin.spec.mjs` (an eddyb
session; outside the CI job).

The server applies no closed-record rule — `writeState` takes no role, and
`mergeQuoteRecords` carries no allowClosed option — so a closed record the payload
leaves out still stays, and the bill is untouched: void it and issue a replacement.
Pin: `tests/shop-model.test.mjs` ("a write's quote lands whatever its status").

**Completion reads one stored paid word**, the same copy the guard and `saveQuote`
test, in its two live copies (`webapp/index.html` `isCompleted`;
`lib/view-orders.mjs`). A third copy in `lib/record.ts` ran on no route and was cut.
Every reader takes it: the editor, the save, the Orders list (filter, seal,
`Delivered` chip), `quoteIsCompleted` (stock, production ticks,
`mergeQuoteRecords`), `importBlockers`, and the calendar's drag.

A short ledger does not reopen a closed order, because the word is the record's:

- the payments box is open on every status (`snap.frozen` is false, so `moneyOpen`
  is), and its rows save like any other field
- a payload that omits `payments` keeps the stored rows, and `refusedPaymentWrites`
  reports that write rather than losing money silently
- `syncPayStatusFromPayments` answers the stored word on a completed record, so
  money cannot lower it; on an **open** record it moves the word, so money cannot
  reopen a closed one
- the Orders payment word derives only while the row is open (`effectivePayStatus`),
  so a short ledger still reads DP paid there; a closed row reads the stored word,
  so it cannot disagree with the finished record
- the no-peel table paints its pill from that same snapshot row (`payWords`), so
  the two tables cannot disagree; nothing else derives
- a load keeps the stored word (`normalizeQuote` no longer sets `payStatus`), so a
  chosen Fully Paid over a short ledger survives it, the order stays completed, and
  its money box is reachable

Pins: `tests/domain-status.test.mjs` ("a payment edit cannot lower a completed
order's paid word"), `tests/shop-model.test.mjs` ("closed work reads the stored paid
word", "a chosen Fully Paid survives the load, and only the badge reads the
ledger"), `tests/quote-model.test.mjs` ("normalizeQuote keeps customerId, payments
ledger, and printsAt"), `tests/derived-unit-price.test.mjs` ("stock, import and the
calendar keep the closed-work reader"), `tests/view-orders.test.mjs` ("a closed row
reads the stored paid word, an open row the ledger's").

Empty clear cannot erase. Calendar refuses a completed order too
(`applyDeliveryDate`). Production's schedule is shut for every role: the four board
writers (`setProductionDate`, `setProductionMinutes`, `addProductionDate`,
`removeProductionDate`) and the colour-set date box (`setProductionSetDate`, painted
`disabled` by `buildSetDate` in `lib/view-production.mjs`) refuse a closed order, and
an empty day clears nothing. The paint says so: the blob's own table (status select,
colour-set and By Color print boxes, `productionDatesHtml`, `productionSetDateInput`)
and the view's old order-level row (`buildDates`) are drawn shut.

Pins: `tests/derived-unit-price.test.mjs` ("the four board schedule writers refuse a
completed order, for both roles"), ("the blob's production table paints its dates
shut on a completed order"), ("the blob's production table shuts its status and print
boxes on a completed order"), `tests/view-production.test.mjs` ("a completed order's
colour-set date box is disabled, and says why"), ("a completed order's legacy
production date row is disabled, and says why").

## A send issues the bill

The move to Quote Sent issues the quote's invoice (`billSentQuote` in
`webapp/index.html`, rule `sentBillPlan` in `shop-model.mjs`): a live bill for that
quote is voided first with `SENT_BILL_VOID_REASON` ("Invoice update"), and the send
takes the next number, so the paper the buyer holds and the bill agree.

Both send paths call it: the Order status dropdown, and the copy's Yes inside
`saveQuote`. The dropdown **files the record in the same press** (`fileSentQuote`
writes the draft as the stored record, then `commit()`, then the bill), because a
record left Pending froze nothing after a reload: the editor took new lines a live
bill had frozen, and Update quote saved them with no second bill. No field guards run
there (`saveQuoteFromButton` keeps them for the copy).

A save that bills repaints the editor and the Orders row **after** the bill, because
`Billed INV…` is read from the invoice list at paint time; the first paint happens
before the bill exists.

One bill per send: a quote already Quote Sent writes nothing when it is copied
again, and the Update quote after a dropdown send writes no second bill for the same
paper. A test quote, a quote with no lines, and a draft with no record write nothing
— the first save of a draft set Quote Sent is when its bill follows. Paid money is
not a refusal: the payments live on the quote, and the replacement freezes them
again. Pins: `tests/invoice-model.test.mjs`.

## Customers section

`/customers` (All) + `/customers/new` (Add); both roles. Enumerate:
`SHOP_SECTIONS` / `CUSTOMER_VIEWS` / `pathForCustomers`, `TABS` / `#panel-customers`,
`SHOP_NAV` / `CUSTOMER_NAV_CHILDREN`, `CustomersNavItem`, route
`app/(shop)/customers/[[...view]]`, panels under `data-customers-react`. View mode is
client path state, never stored.

Directory: `lib/view-customers.mjs` from `customerGroups`; own search
`ui.custDirSearch` and sort `ui.custDirSort` (Balance / Last activity; raw cents +
`savedAt`). Row: `valueLabel` / `balanceLabel` (dash when nothing owed) /
`activityLabel`; filed id only on `title` + `data-customer-id` (not cell text);
unfiled wears `by name`. Row → `customers.showCustomer` filters Orders
(`customerFilter` on snapshot; **Show all quotes**).

The blob's own list takes one book key from
`bookCustomerKey(q, state.customerAliases)` in shop-model, the same export the
served views read, so its four comparisons — `customerFilterKey`'s stale-pick check,
the row test, the hidden count and the empty-state count — cannot drift. With the raw key a filed customer's
row matched no quote, the pick read as stale, and the fallback table painted the
whole book (pin: `tests/view-orders.test.mjs`, "the fallback table resolves a filed
customer before it filters"). No completed filter on the directory.

**File/Unfile** stay row buttons; **Rename/Merge** behind the shared `RowActionsMenu`
kebab. **File/Unfile/Merge** go through `state.customerAliases`
(`fileCustomerByName` / `unfileCustomer` / `mergeCustomers`; write-list-wins prune;
no quote rewrite; Merge pins the target name).

**Add Customer** is the only mint path; its fields match the Quotation chrome
(`h-8 rounded-md`, address textarea) plus two shared exports
(`lib/contact-digits.mjs`): `contactDigits` cuts to eleven digits and is the shop
field's only cap; `contactDigitsOnly` keeps every digit uncapped and is what the
public form judges — it refuses a number that is not eleven digits instead of
trimming it. The bill screen, its print and the directory row group the number for
reading (`contactGrouped`, and `contactGroupedList` for a cell holding several); the
served directory view keeps the digits, so its panel groups what it paints. The
blob's no-peel table (`renderCustomers`) prints them ungrouped on purpose: the module
is not prebuilt, so neither the blob nor a served view can import it, and a copy in
the blob would be a second rule for one number — only a page with no React shell
reads digits there, and its comment says so. The field stores what a person types as
digits; the fields carry no `maxLength`, which counted spaces and cut grouped
numbers. The module ships with the app bundle and the server route, **not the
prebuild**, so a served view or the blob must not import it. Pins:
`tests/contact-digits.test.mjs`, `tests/view-customers.test.mjs`.

`findCustomerMatch` warns on number/name (filed preferred; number wins between
filed); the note offers Open newest open-or-closed / Add anyway / Add as customer for
unfiled. **Rename** writes `state.customerNames` plus open quotes' buyer; the map
wins over the newest quote name; ids with no quotes are pruned. Vanilla directory
mirrors the snapshot and sort headers (`customers.sortBy` / `syncSortHeaders`).

Specs: `e2e/customers-mode.spec.mjs`, `e2e/customers-filter-empty.spec.mjs`,
`e2e/customers-sort.spec.mjs`, `e2e/customer-card.spec.mjs` (all in
`e2e:quotation`).

## Colour rename

A stored line colour keeps its own name and hex, and the display resolves
`(materialId, colorId)` against the live library (`liveColorRecord` in
`shop-model.mjs`; `colorwayColorText` takes the same source) — Quotation chips, the
paper and PNG, the Production board and its product breakdown, and the Calendar set
tooltip; sent papers change too. A record with no `colorId`, an id the library no
longer has, or no stored hex keeps its own copy.

The stored record is never rewritten: `piecePrintKey`, `completedPrints` and the
inventory movement ids read it, and Production's colour grouping key keeps the
stored name. Pins: `tests/shop-model.test.mjs`, `tests/quote-renderer.test.mjs`,
`tests/view-production.test.mjs`, `tests/hard-c-quotation.test.mjs`.

## Print text part key

`printTexts[].part` stores the product **part id**, not the display name — the
same idea as colour rows (`alignLineColorParts`). The fold label still comes from
the live part name. `alignLinePrintParts` rewrites a leftover name onto that id
when it matches exactly one print-flagged part, and when the product has exactly
one print-flagged part it also absorbs an old label after a rename (`Curve` →
`Curved Text`). New writes and the public order path store the id. The printed
words are not rewritten. Pins: `tests/shop-model.test.mjs`
(`alignLinePrintParts`), `tests/quote-print.test.mjs`.

## Custom print fee

The fee lives on the `printTexts` row (`customFee`). `ensureCustomPrintFee` takes
the default ₱15 only where the row stores no figure — a stored `0` is a deliberate
free print and is kept as `0` (owner, 2026-12-13; confirmed 2026-12-14 that ₱15 is
the default, not a minimum). That is how a quote priced before the fee existed
records that the shop did not impose it; a new custom row is still offered ₱15
until the shop types another figure (including ₱0).
**A preset is matched without case and without whitespace noise** (`findTextPreset`
via `printWordsKey`, revised 2026-12-13): the ends are trimmed, every internal run
of whitespace collapses to one space, and case is folded, so "Keri Pa Ba?",
"Keri  pa ba?" and "  keri pa ba? " are all the preset "Keri pa ba?" and take no
fee. Case used to be part of the comparison, and so did a doubled space — a copy of
a stored phrase silently became a ₱15 custom print (KM00011 held "Stress  Malala"
against the preset "Stress Malala").
The library cannot hold a second spelling either (`presetTextProblem` refuses a
stored phrase with a doubled space, `textPresetClash` refuses a second casing), so
the lookup is never ambiguous; a line keeps its own spelling on the paper, because
the match does not rewrite words. `migrations/010_custom_print_fee.sql`
carries the same normalisation (`regexp_replace` + `lower` on both sides) — it must,
or the one write that can
reach a closed order would re-stamp the fee this rule removes.

**The exemption must be tested before "a figure above zero keeps it".** Order is the
whole bug: a quote opened before the migration runs has already been stamped ₱15 by
the page's rule, so a "keep the figure" branch evaluated first lets that invented
fee survive and the four early quotes stay billed. The file therefore reads, in
order: blank words stand, a preset loses its fee, an **early quote resolves to 0**
(no figure, or exactly the default — a *different* figure is a real decision and is
kept), then an explicit 0 stands, then a positive figure keeps it, else the default.
Pinned by `tests/custom-print-fee.test.mjs` ("an early quote saved before the
migration still ends at 0"), which fails if the branch is moved back below the
"above zero" test.

`normalizeQuotePrintFees` runs at **one seam** in the
blob, `stampPrintFees(q, presets)`, called where a quote enters the page:

- `ensureCurrentQuote()` (the draft, on load)
- `openSavedQuoteById` (the saved-quote picker, which makes its own draft of a
  stored record and stamps it before the paint reads it)
- the Orders row's `loadRecord` and the `KM.quotation.open` bridge, which stamp the
  copy they make before `commit()` / `renderQuote()`

A stamp added at the copy is what keeps the rule local, because a record written by
an older build read a fee-less total under the paper; `normalizeState` (a whole state
adopted on boot, a pull or a save's reply) stamps every quote and the draft, and
passes its own preset list because `state` is not assigned yet — so no reader holds a
pre-fee total.

A read never stamps: `findRecord` is a lookup, and `buildOrdersShopView` only paints
what adoption left, because a paint that stamped wrote fee figures onto the stored
records it was drawing. A fee-less record is caught at adoption, and every path that
puts quotes into `state` passes it (boot from storage, a pull, a save's reply, an
imported book); the in-place edits (rate slots, a rename) reuse the records it
stamped.

The seam is proven where it can be: `tests/sync-controller.test.mjs` hands
`createSync` a rebuild cut to its fee step (the page's own lives inside
`webapp/index.html` and cannot be imported, so a stub is the only option there),
records that the save's reply went through it and that the book holds the object it
returned, and drives the fee with `normalizeQuotePrintFees` rather than a typed
figure. The rebuild's own stamping is pinned by text in
`tests/custom-print-fee.test.mjs`.

Run after a total was read, the fee raised the paper by ₱90 and a Fully Paid pick
saved short, so the reload used to derive DP paid (it now keeps the pick, and the
badge reads DP paid); in goods the fee counts via `quoteCustomPrintTotal`. The paper
has no Custom print charge group: the words sit under the line's colour set
(`Custom Text: <words>` when the row carries a `customFee` key — including ₱0 —
and the bare phrase for a preset with no fee key) and a positive fee prints as its
own amount on that same print line, right-aligned in the Total column
(`quotePrintLines` → `{ text, fee }`; the HTML span is absolute against the table
and sits before the words, so a wrapped phrase keeps it on the first line, and the
PNG draws at the line's y). It is never added to `row.total` or `quoteLineTotal`;
`quoteLineCustomPrintFee` is the line's sum. ₱15 is the default for a new custom
row, not a minimum: `setLinePrintFee` accepts ₱0 (a deliberate free print) and
refuses negatives and an empty box (empty snaps back). The React fee field
live-commits figures above zero as you type, and commits zero on blur.

Client `normalizePrintTexts` / `migrateLegacyPrintText` come from the served
`lib/quote-print.mjs` (slice 4.2) — do not reintroduce a blob mirror that drops
`customFee`. Tests: `tests/custom-print-fee.test.mjs`, `tests/quote-print.test.mjs`.

## Orders table and completed rows

Completed customers mute in the list; Orders' Social column is icon-only at narrow
widths; a completed calendar entry is muted and struck through; Production does not
hide completed work by default.

A **delivered** record whose stored paid word is not Fully Paid is not completed, so
its Orders row stays open and wears a `Delivered` chip (`row.deliveredOpen` →
`data-order-delivered`), or finished work reads as still to do. The fallback table
computes the same chip from the record (`deliveredOpen` in the blob) beside the same
`11.5rem` (184px) Buyer column and nowrap tag run, so the two tables agree. Pin:
`tests/view-orders.test.mjs` ("the no-peel Orders table marks a delivered order whose
ledger is short").

The Orders table keeps its 10px cells: the width for a short name and its tag on one
line comes from a 12px gutter at `md` on the Orders panel alone (`app-main` and
`app-header-bar` while `ordersReact`), not from packing the columns. The Delivery
date column waits for `2xl`; below `xl` the four status words stack under the buyer
name inside that cell and take the compact pill (`px-1`, 2px gap: at full padding the
longest four need 265px of a 253px cell), while the Quote date and the social icons
wait for `xl`. That is how the React Orders panel reads at 1280 and at 1024 without a
sideways scroll (1024: 727px of panel for a table that needed 978).

The no-peel Orders table keeps every column, so at 1280 its 1393px table sits in a
958px scroller and scrolls sideways there, inside its own `.cust-scroll`, while the
page itself stays 1280 wide (measured on the seeded copy, eleven open rows). It has
no sort select, so a hidden column would lose its only sort, and that scroller is
what a narrow window is judged on there. The other no-peel tables share that
scroller: at 1280 the directory, materials and production surfaces each fill its
950px, and at 1024 the directory (833px) and materials (753px) are wider than its
694px and scroll in it while production fits (same copy); at 520px and narrower a
`table.cust` row is a card, so a phone drops the columns instead of scrolling.

The table's card frame is a ring, not a border: 2px of border took the width the
columns' minimum needs, so 1280 showed a scrollbar; a ring costs no width.

A hidden column takes its sort button with it, so the toolbar carries one
`data-orders-sort` select (built from `SORT_COLUMNS`, so all ten keys, the Delivery
date included) and an arrow for the direction, and it waits until `2xl`, the width
the Delivery date column waits for, so at 1280 it is the only way to sort by that
date. Pin: `tests/view-orders.test.mjs` ("the narrow Orders panel can still sort by
the hidden status columns"). Pins: `tests/view-orders.test.mjs` ("the Orders table
fits a 1280 window: the delivery date waits for 2xl", "the Orders panel stacks the
status words under the buyer name below xl").

Production dates are per colour-set; checking a box stamps Started plus the date;
unchecking clears it. `setProductionFold` no-ops when the report matches (open
`<details>` fire `toggle` on create — pin `tests/hard-c-production.test.mjs`).


## Overview section

**Overview is the landing section** (`/overview`, `DEFAULT_SECTION`, root redirect; `Overview` nav first). The panel is not the data owner: `shopViews.overview` is null until opened and carries its own view state, so every figure comes from `lib/overview-metrics.mjs` getters (`monthMoneyByKey`, `attentionCount`, `productLaborWarnings`, `productionMetrics`, `stockTally`, `topProductsInMonths`, `recentActivity`), and the panel only formats them (`lib/view-overview.mjs`). Mirrored readers, not new rules: Orders month value and Calculator ads sales read `monthMoneyByKey`; the Orders tab chip reads `attentionCount(...).orders`; the Products chip reads `productLaborWarnings`; Inventory tiles read `stockTally`; Production exports `productionMetrics`. A month is its first payment day (`quotePaymentMonthKey`); practice quotes are never money. Cards: money in, profit (today's rates), open orders (value/unpaid), needs attention (`attentionCount` counts **open** work only: a completed order's issues are not counted, because the Orders table hides every completed row and the card would then point at work no row shows; plus delivered-short and free labour), production, stock, ads. Lists: **the panel is two rows of two cards.** The first row pairs the six months (left, `3fr`) with the spool the book leans on (right, `2fr`); the second pairs recent orders with recent activity. Last six months, **oldest month first** (`monthSeries` walks `-5` to `0`, so the run opens five months back and closes on the current month — the rightmost column and the last table row — and the chart's axis draws that same array left to right) is one card with **two readings behind a tab switch** (`Revenue` default, `Top products`): Revenue draws **plain CSS columns, no chart library** (peso axis floor ₱0 / ceiling ₱100,000 until a month earns more; a column's height is money against that ceiling (`barPct`), a cost band under a profit band (`costSharePct` / `profitSharePct`), and a month with no money draws no column) over the table that prints every figure, whose month bar is the same `ShareBar` component the ranking uses. Top products is ranked **for the month pressed on the strip**, never a season added up: `topProductsByMonth` calls `topProductsInMonths` once per strip month, and a month with no money says so rather than borrowing another month's rows. There is **no chip row**: `OverviewProductsChart` is the Revenue chart's own six columns — same months, same labels, same 180 px track, each column a button (`data-overview-product-month`, `aria-pressed`) whose height is that month's `barPct`, the accent tone on the pressed one — so both readings of this card are one picture and switching tabs does not change its shape. The ranking rows then print under the strip, each with its share bar, and a row prints no money (Revenue owns the figures). Each row wears its **own tone** — `--product-1…5` in `styles/shadcn.css`, deliberately not the `--chart-*` ramp, which is five lightnesses of one cyan and reads as "the same product, shaded" when two rows wear neighbours — as a swatch beside the name and as its share bar's colour (`data-overview-product-tone`). The tone follows the row's **rank** (top product is always `--product-1`), not the product's identity: five tones against up to five rows means a stable per-product colour would collide inside one month, and two rows of one chart sharing a colour defeats the point. So a product whose rank changes between months changes tone. Both readings share **one grid cell**, the unselected one `invisible` + `inert` + `aria-hidden`, so the card holds one height whichever tab is open (no `min-h` to drift as a month gains rows). A ranking row prints name, pieces and its share bar + %, and **no money**. The tab and the pressed month are the card's own presentation state in `OverviewPanel` (`React.useState`), never `app_state`. The spool card is a **pie** of *every* colour (`filamentColors` returns all of them, not the heaviest three — a pie of three of fifteen would leave most of the circle with no owner): `view-overview.mjs` builds the `conic-gradient` stops from the same shares the legend prints (each wedge starts where the last ended, and every share is measured against the same total, so the circle closes by construction), the legend sits **under** the circle (the card takes the row's narrower column and a legend beside it squeezed both), names the heaviest five and folds the tail into one muted row ("N other colours") so the rows still weigh the whole spool, and the circle carries an `aria-label` with the spool's name, grams and colour count. Its outline is a **`ring`, never a `border`**: a border paints over the background box, so a translucent one (`border-border/70`) took its colour from whichever wedge lay beneath and printed a rim that matched no legend row — pinned in `tests/overview-panel-render.test.mjs`. Both cards of that row stretch to one height (`items-stretch` + a column card). Grams come from `stockPiecesForLine` + `piecesForKeys`. Recent orders: the six newest saves by `savedAt` (number, buyer, total, stored status word, day; a row opens Orders; a stamp several saves share is broken by id, so a zero-total order can lead, and the total cell holds the money label alone — a grand total can carry cents, so the browser spec compares those words rather than a digit strip; its seed gives every save its own stamp (`saveAt` in `e2e/overview.spec.mjs`), so there the order is the stamps' work and not the tie-break's, and the spec checks both). Dated activity (bills, payments, saved orders, stock received) — a timeline, not an audit log: `app_state` has no history. Every control navigates; the panel writes nothing, though a section press still persists `state.tab` (`setTab` → `commit()`), so a browser proof compares business records and leaves `tab` out. Empty `#panel-overview` + panel in `shop-shell` (Invoices precedent); both modules in `PREBUILD_MODULES`. Spec: `docs/superpowers/specs/2026-12-12-overview-section.md`; pins: `tests/overview-metrics.test.mjs`, `tests/view-overview.test.mjs` (the card words, the column percentages, the chart's source — no chart library, the bands from those percentages — the pie's stops against the legend's shares, and the folded tail), `tests/overview-panel-render.test.mjs` (a headless `react-dom/server` render of `OverviewContent` through jiti: seven cards, the table, the chips and the pressed month, six recent-order rows, the pie and its legend, and activity — a missing panel fails it), `e2e/overview.spec.mjs` (in the CI job; the browser proof: it seeds its own spool, product and six-month book, presses the tab and a month chip, then measures the drawn columns, their cost band against the table's own cost share, the labels, the pie's box and its computed `conic-gradient` stops against each colour's hex, the legend's rows, and prints them as `OVERVIEW OBSERVED`).

## Invoices section

**Invoices is its own section** (flat, no child view): `/invoices`. Hybrid — the paper stays beside the Quotation editor; the section is the history of issued bills only. `state.invoices` records are frozen at issue (`invoiceFromQuote` in `shop-model.mjs`: buyer block, line titles + amounts, specials, fees, goods, total, paid) with an `INV00001` series (`nextInvoiceNumber`); merge is a union by id and the **stored copy wins**, so a stale page can add a bill but never rewrite one, and a duplicate number is renumbered instead of shared. One write, `KM.invoices.issue(quoteId)` → `commit()`, from the panel's saved-quote picker (never a test quote, never a quote already billed). The bill opens read-only with Print (own window, so shop chrome and theme cannot repaint it). The open quote wears `Billed INV…` under its quote number (`quotationView.invoiceNumber` from `invoiceNumberForQuote`), so a billed quote says so without opening Invoices; the Orders list wears the same `Billed INV…` mark under its quote number (`ordersView.invoiceNumber`, `data-order-billed`). A void is a server-owned `state.voidedInvoices = [{ id, at, reason }]` union by id with the stored entry winning; the bill record never changes, and `reason` is a short optional word from the shop (80 chars, typed into the dialog's own field; the cap and the trim live once, in `voidEntry`, and `voidedInvoiceOf` is the one lookup). Void sits behind the row kebab and asks in the shared confirm dialog. The void's note then offers `Issue replacement` (`data-issue-replacement`, from the quote id the bridge returns): it issues straight away when the quote still totals what the voided bill froze, and asks in the same dialog with both figures when the quote has moved (both sides carry `totalCents`, so the decision never compares peso wording), because the replacement copies the quote as it is now. A voided row is muted with a `Void` badge and the reason under the number, its bill and print carry `VOID · day · reason`, and its quote returns to the picker with the replacement taking the next number. One live bill per quote is enforced server-side: `duplicateLiveBill` + `writeState` answer `conflict`, the route sends `409`, and the losing page adopts the winning bill instead of keeping a twin: the retry drops its own bill (`twinInvoiceIds`) and the note names the bill the list holds (`invoiceIssueNote`). No delete, no un-void, no Copy image or Download PNG yet. No vanilla fallback: the section is new, so `#panel-invoices` holds only `#invoicesReactHost` and the panel is the only surface. Churn points: `SHOP_SECTIONS`, `SHOP_NAV`, `TABS` + `#panel-invoices`, blob `normalizeState` + `buildInvoicesShopView`, `lib/state.ts` `merged.invoices`. Spec/tests: `docs/superpowers/specs/2026-12-10-invoices-section.md`, `tests/invoice-model.test.mjs`, `tests/invoices-409.test.mjs`.


## Shop client

Shop client: unbundled `type="module"` libs under `lib/` (views, `domain-*`, `sync`, `quote-renderer`, `quote-print`, `quote-model`, …) → `public/` via prebuild; every export auto-imported by exact name (watch collisions — `normalizePrintTexts` / `migrateLegacyPrintText` stay on `quote-print` only; never re-export them from `quote-model`). `normalizeQuote(q, uid)` / `normalizeQuoteLine(l, uid)` / `todayISO` live in `quote-model`; blob call sites pass `uid`; `createSync` wraps `normalizeQuote(q, uid)`. New servable module → `PREBUILD_MODULES` + `buildApp` block + `.gitignore` + `tests/client-modules.test.mjs`. Product mutators mutate in place; lookup export `findCatalogProduct`. Sync: `commit(mutate?)` via `createSync`. Peels: override shop `th,td` padding; tolerate older snapshots (default missing arrays); Quotation reuses vanilla row classes; toolbar is `.quote-layout` child `#quotationToolbarHost`. Categories: stored `state.categories` + product `categoryId`; pure `addCategory`/`renameCategory`/`removeCategory`; both `normalizeProduct` + `normalizeState` must name them; write-list-wins; case-folded names. Materials = filament library (not shelf stock). New section → `SHOP_SECTIONS` + `shop-nav` + `TABS` (dynamic `[section]` route) **and `SECTIONS` in `e2e/global-setup.mjs`**, or the first test to open it pays the dev compile inside its own budget (the 20-minute CI timeout's cause; pinned in `tests/e2e-isolation.test.mjs`). Peel typography: `cardHeadClass`/`fieldLabelClass`. Blob peel stop (after 4.4): rate slots, preset texts, production/calendar scaffolding, quote-records stay in the blob unless a concrete bug or second consumer appears — `docs/superpowers/plans/2026-12-05-blob-responsibility-split.md`.

## Shop chrome

Shop chrome: Order form from unlocked shop clears `/{section}` → `/`; public popstate must not rewrite to last tab; re-unlock restores in-memory path; hide sidebar/header until unlock; Quotation hard-C peel leaves preview/canvas/leave-guard/DnD/modals in the blob; skip hash routes. Former Customers section is now `orders` (`/orders`, `ordersView`/`OrdersPanel`/`lib/view-orders.mjs`); `cust*`/`.cust-*`/`customerBookByDpMonth` keep names; stored `customers` tab id is a live section again. Before reshaping chrome, check OrbynAdmin for shell/UI only — do not rebase shop logic onto its mocks. Peel pattern project-wide: view-model snapshot + React dumb UI under soft-C (blob owns intents/effects). Infrequent table actions share `RowActionsMenu` kebab (Customers Rename/Merge; Materials Remove; Orders Load/Delete) with narrow sr-only action columns; Calendar open-hand cursor only when drag is possible (`is-draggable`). Theme customizer is device-local localStorage — never `app_state`. Both mode switches say Light, Dark and System — the sheet's chips and the vanilla radiogroup — so one choice has one word, and `System` names the signal `Auto` left unsaid. Defaults: Light (paper), Neutral, radius 0.65, Inter, Floating sidebar, Icon collapse, Full width (Ledger Desk; Customize still overrides per device).

## Quotation lines

Quotation lines: catalog-only pickers (alphabetical + search; no Custom item); `discountScope` per-piece vs total-qty; rate slot previews prices (Orders totals need Update Quote); Product Other costs are rate-slot-scoped; renames may propagate on Update without copying slot-specific rows. Buyer card: one `CustomerPicker` (`#qCustomerSearchReact` over `customerPicks` from `customerGroups` — filed by `customerId`, unfiled `name:<normalized>`, plus draft's own row pre-save); closed input shows the picked name, open is filter-only; **New Customer** is the first list option (`data-new-customer`) but still mints only via Customers → Add Customer (`newCustomerId` once, in `customers.addCustomer`) — **no typed name**. Pick writes `customerId`+`buyer` and loads contact/address/handles when the customer has them (never blanks typed work). Search haystack: `customerSearchText` / `customer-search.mjs` (`customerSearchTerm`, `customerTextMatches`) shared with directory — pins in `tests/view-quotation.test.mjs`, `tests/hard-c-customers.test.mjs`, `tests/hard-c-quotation.test.mjs`. Stale contact/address: `data-customer-hint` + **Update to latest** (title on the button); every status editable (2026-12-13), so the hint shows on any record; no live mirroring. `normalizeQuote` must name `customerId`; `quotationSetField("customerId", …)` accepts minted id or `""` only. Contact suggestions: positioned list under the field from `contactSuggestions` / `quotesForCustomerBook` (no native datalist; no test quotes). Editor and paper share `quoteDisplayNumberFor`. Spec: `e2e/customer-pick.spec.mjs` (in CI job). 
