# Quote line cost snapshot

Date: 2026-11-28
Status: implemented

> **This spec was revised during implementation.** The first draft had quotes
> capture cost at the moment a rate was edited, with a manual Save button and a
> read-only history. Building it showed that design was wrong in three ways: a
> button pressed after the edit can only see the new rates, one global rate made
> recosting a single order destructive to every other one, and a read-only history
> could not answer "what did we think this cost in March". The sections below
> describe what was built; *Why the first design was wrong* records the change.

## Problem

A quote line records the price it was sold at and nothing about what it cost to
make. `quoteLineCost` (`lib/shop-model.mjs`) re-derives that cost on every
render from the **current** product recipe and the **current** shop rates, so:

- changing a spool price rewrites the margin on orders already delivered
- deleting a product drops its historical cost to ₱0, which reads as pure profit
- the shop cannot answer "what did we make on KM00042" once a single rate moves

Revenue is already safe. `lines[].unitPrice` is written once when the line is
created and never re-read from the product. Cost is the only thing that drifts.

The Notion page `05 — Pricing, Selling Costs & Quotations` carries this as a
proposal ("Quote Cost Snapshotting & Historical Rate Audit Trail"). Its schema
assumes a `pricePerKg` / `markupPct` model that this app does not have: materials
are a per-spool library and pricing is target-margin based. This spec keeps the
intent and drops the shape.

## Rate sets

The shop's rates change with electricity and with what a spool costs. A quote has
to keep the figures it was priced against, and an old order sometimes has to be
re-costed deliberately at a rate that is no longer current.

A **rate set** is a named copy of `inputs` — the Calculator fields and the
material library together, because both feed what a piece costs. Quotes point at
a set; nothing reads the live Calculator to decide what an old order cost.

```
state.rateSets = [
  { id, name, at, inputs: { kwh, wastePct, ..., filaments[], printers[] } },
  ...
]
```

Created by editing the Calculator or Materials and pressing **Save rates**, which
asks for a name. The rates being *left* are saved too, so the first change cannot
lose the original. `upsertRateSet` skips a set whose rates already exist, so
pressing Save twice does not duplicate.

### Choosing a set in a quote

A **Rates** selector sits in the quote toolbar, listing every saved set with its
figures and date. Choosing one calls `recostQuoteAtSet`, which:

- appends each line's current capture to its history, then recaptures from the set
- leaves `unitPrice` and `qty` untouched, so the buyer pays the same
- records `rateSetId` on the quote, so a later reader can see which rates applied

The global Calculator rate is **not** touched. This is the point: before rate
sets, recosting one order meant setting the whole shop to a rate and remembering
to set it back.

A set is labelled by its figures when unnamed (`₱17/kWh · ₱6/100g`), so the picker
is readable without opening anything.

### Why this reversed an earlier decision

The first draft made history **read-only**, on the argument that letting someone
select a past basis would let a fabricated margin be presented as this order's
margin. Working through the user's A/B/C scenario showed the opposite risk is
worse: forcing the global rate to be temporarily wrong is *more* likely to
produce a wrong number than letting someone name a rate explicitly. The safeguard
is disclosure — the quote records `rateSetId`, the line shows its rates — not
prevention.

## Cost history

`costSnapshot` is the **live basis** — what the line costs is read from it and
nowhere else. A separate `lines[].costHistory` keeps captures that were replaced,
newest first. It records what a figure used to be and never decides what the line
costs now — `costSnapshot` does that.

```
line.costSnapshot = { productId, unitCost, totalLoss, at, batchCost?, basis?, rateSetId?, estimated? }
line.costHistory  = [ { …same shape… }, … ]                             // newest first
```

`quoteLineCost` does not read history at all, which is why this addition did not
touch the costing path.

### `basis` — which rates produced a figure

A figure alone is unreadable. Two captures an hour apart look identical, and
nothing explains why one was ₱85.31 and the other ₱85.65. The answer was
"electricity was ₱18 rather than ₱20", and it was recorded nowhere.

`costBasisFor` stores the rates a product actually uses, and only those:
`{ kwh, perHour, wastePct, perGram: { spoolId: ₱/g } }`. A product using one spool
does not carry the other seven. Read back through `costBasisText` as
`electricity ₱18/kWh · machine ₱30/h · waste 5%`.

`deriveRates` therefore exposes `kwh` and `wastePct`, which it did not before.

### `estimated` — a figure filled in after the fact

An order saved before costs were recorded has no figure of its own. Filling one
in from today's rates is a guess about which rates applied, and the flag says so.
It is set by `snapshotQuoteCosts` (the bulk path) and never by
`captureLineCost` used on a live save, so an ordinary capture carries no mark.

The Customers cards count these separately from lines still on live rates,
because they do not move with the rates — they are simply less trustworthy.

**Append rules** (`appendCostHistory`):

- a capture whose figures match the newest history entry is not stored again, so
  recalculating with no rate change costs nothing
- capped at `COST_HISTORY_LIMIT` (10) most recent **plus the original first
  capture**, which is what the order was originally costed at

**Merge** (`mergeCostHistory`): a union, newest first, deduped by `at` +
`productId`. A page open since yesterday sends a shorter list; honouring it would
delete every capture made since. Same discipline as the product tombstones.

**Repointing** clears both fields — neither describes the new product.

**Duplicate / save-as-new** clear both — a new sale is costed fresh.

### Presentation

The line mark becomes the app's existing disclosure pattern (`.sect-tip`,
`pin-tip`), not a `title` attribute: it is keyboard-reachable, and pinned means
the scrolling line list cannot clip it.

```
Cost ₱77.00 when made · today ₱42.00
  ┌──────────────────────────────────────────┐
  │ What it cost to make                     │
  │ On 30 Nov 2026, 7:00 PM · ₱77.00         │
  │ electricity ₱18/kWh · machine ₱30/h      │
  │ Before that:                             │
  │ 29 Nov 2026, 6:00 PM            ₱55.00   │
  │ 28 Nov 2026, 7:41 PM            ₱42.00   │
  └──────────────────────────────────────────┘
```

Times are shown as well as dates because two recalculations on one day are
otherwise the same row twice. Each capture also shows its `basis` line when one
was recorded, so two figures that look alike can be told apart.

**History entries are read-only.** No control promotes a single past capture to
the live basis: without a name or a reason, choosing one would be a guess dressed
as a decision. Rate sets are the deliberate way to change a basis — see *Rate
sets* — because they are named, saved, and recorded on the quote.

## Decisions

| Question | Answer |
|---|---|
| When does a quote capture cost? | **On save.** The first save that carries a line stamps it, so new orders are accurate by construction. The Save rates button is for the library, not for the quote. |
| Where is the snapshot? | **Per line**, not per quote. A line can be repointed at another product, which needs its own capture. |
| Are totals snapshot-based? | **Yes**, with the basis stated on the card: lines on live rates, lines estimated, or "every order keeps the cost it was made at". |
| What about existing saved orders? | **Leave them live.** A bulk fill from Save rates marks them `estimated` rather than pretending they were recorded. |
| How does an order change rates? | **A saved rate set, chosen in that quote.** The global Calculator rate is never touched by recosting. |
| Is history selectable? | **The sets are; the history entries are not.** A rate set is a named, deliberate choice. A single past capture has no name and no context, so it is read-only. |
| Scope | Cost and margin only. The recipe text is **not** part of this change. |

## Goals

- A saved line's unit cost stops moving when spool prices, printer rates,
  electricity, the failure percentage, or the product recipe change.
- A line whose product was deleted keeps the cost it was recorded at.
- The Customers tab's Total manufacturing cost and Total profit become history
  rather than today's estimate, and say how much of the book is still live.
- A line whose recorded cost no longer matches today's rates is visibly marked.

## Non-goals

- No recipe freezing. `lineProduction` still prefers the live product while it
  exists; the stored `production` string remains the fallback for a deleted
  product. Changing that is a separate read-policy decision.
- No change to `unitPrice`, discounts, fees, or what the buyer sees.
- No schema migration and no `state.version` bump. The field lives inside the
  existing `app_state` JSONB and is optional everywhere.
- No per-field merge on products. This is a snapshot, not a conflict protocol.

## Model

`lib/shop-model.mjs` owns the arithmetic. The prebuild inlines this module into
the client script, so both the browser and the server see the same rules.

A quote line gains one optional object:

```
costSnapshot: {
  productId,   // the product this cost was taken from
  unitCost,    // pieceCost().cost at capture; null for a total-loss batch
  totalLoss,   // boolean
  at,          // ISO 8601 timestamp of capture
  batchCost    // present ONLY when totalLoss — the batch it burned
}
```

`batchCost` is absent on a normal line because nothing reads it there. That is
deliberate: the shop record is one JSONB value rewritten on every save, so a
field that is never read still costs bytes every time anyone saves anything.

A **normal** capture is 96 bytes; a total-loss capture is 113.

A line may also carry `costHistory`: an optional array of the same shape, newest
first, of captures that were replaced by a recalculate. See *Recalculate* below.

`qty` is deliberately absent. `quoteLineCost` multiplies the frozen **unit** rate
by the line's **current** quantity, so editing the quantity of a saved quote
still costs correctly. Only the rate is frozen.

### Storage cost

Measured on a realistic record (6 spools with palettes, 12 products, 120–1000
orders), not estimated:

| Shop size | Record before | After | Added | Per line | Share of each save |
|---|---|---|---|---|---|
| 120 orders × 3 lines | 181 KB | 220 KB | +39 KB | 112 B | 17.9% |
| 400 orders × 3 lines | 594 KB | 725 KB | +131 KB | 112 B | 18.1% |
| 1000 orders × 4 lines | 1,827 KB | 2,265 KB | +438 KB | 112 B | 19.3% |

Two conclusions worth stating plainly:

- **This is not free.** Roughly a fifth of every full-state write becomes the
  snapshot, permanently, because the snapshot is the point — it is the only
  history the shop has.
- **It is not the thing to optimise.** The cost is linear in line count and
  bounded; at 1000 orders the record is ~2.2 MB, and Postgres `jsonb` handles
  that without complaint. The existing per-line data (`production` text, colour
  sets at ~207 bytes each) grows the same way and was accepted.

The growth is unbackfilled: existing orders cost nothing extra until someone
saves or recalculates them.

### `captureLineCost(product, rates)`

Returns a snapshot object, or `null` when the line has no product (a custom item
typed onto the quote has no recipe, so there is nothing to record). Built on
`pieceCost` so the total-loss rule is inherited rather than re-derived:

- normal batch → `{ productId, unitCost: cost, batchCost, totalLoss: false, at }`
- total loss → `{ productId, unitCost: null, batchCost, totalLoss: true, at }`

### `quoteLineCost(l, product, rates)`

Becomes snapshot-aware, and otherwise unchanged:

1. `qty <= 0` → `0` (as today)
2. snapshot present **and** `snapshot.productId === l.productId` →
   `totalLoss ? batchCost : unitCost × qty`
3. otherwise → the existing live path

Step 2 must run **before** the `!product` check, so a deleted product keeps its
recorded cost instead of costing ₱0.

A snapshot whose `productId` does not match the line is ignored, not trusted: the
line has been repointed and the old capture describes a different product.

#### A deleted product with no capture is costed from its production text

Step 3 used to be `!product → 0`. That is wrong for the case it hit most often: a
line quoted, the product later deleted, and no capture (the order predates the
snapshot change). The work really was done and the filament really was spent, so
₱0 moved the entire price into profit.

`deletedProductLineCost` now reads the grams and minutes back out of the production
text the line kept — `"Case PLA 100g · 60min"` → material at that segment's own
spool rate plus machine time at the shop rate:

- `parseMaterialText` pulls `(materialName, grams)` pairs per segment. A comma
  inside a number is a thousands separator, not a boundary; `h`/`min`/`d` are
  never grams.
- The spool is matched by **name, longest first**, so `PLA Matte` does not lose to
  `PLA`. If no spool name appears in the segment, it falls back to the rates'
  default per gram. (`materialIds` is *not* consulted, even though the line still
  has it: the function receives only the segment and the rate table.)
- `perGram` already carries the shop waste allowance, and it applies here for the
  same reason it does anywhere else.
- **Labor and the per-piece extras are deliberately excluded.** The text records
  grams and minutes and nothing else, and inventing the rest would be a worse
  error than omitting it. This figure is a **floor**, and it is labelled as one.

Measured: at ₱0.60/g and a ₱12.30/h printer, `Case PLA 100g · 60min` costs
100 × 0.60 + 12.30 = **₱72.30** per piece. A line with no readable text still
costs ₱0 — that is a custom item, and it is a different fact from a recovered
figure, so the two are counted apart (below).

### `quoteProfitSummary`

A line with a valid snapshot is never counted in `uncosted`, even when its
product is gone.

A line with **no** product splits in two, and the split is the point:

- readable production text → `recovered += 1`, and the line is costed from that
  text
- no readable text → `uncosted += 1`, and it really does contribute ₱0

`live` counts only lines that *have* a product. A custom line was never costed at
today's rates — no rate produced its figure — so counting it there overstates how
much of the total is a live calculation. Verified: one recovered line and one
custom line in the same book give `recovered: 1`, `uncosted: 1`, `live: 0`.

## Capture

### Client, on save

`saveQuote` (`webapp/index.html`) fills a snapshot for every line that has a
`productId` and either no snapshot or a snapshot whose `productId` no longer
matches the line. An existing matching snapshot is **never** touched, so the
first save is the only save that captures.

This runs after the form values are read and before the record is cloned, so the
stored record and the on-screen draft agree.

Consequence: a legacy quote acquires a snapshot the first time anyone re-saves
it. That is intended — the trigger is the save, not a status. A legacy quote
nobody touches stays live until someone presses Recalculate.

### Server, on a public order

`lib/public-order.mjs` already calls `pieceCost` inside `unitPriceFor`. The same
totals are reused to stamp `costSnapshot` on each built line, so a web order is
not born stale. No second cost calculation.

## Protection

Snapshotting is worthless if a stale tab can erase it. Every save is a full-state
write (`AGENTS.md`), and `mergeQuoteRecords` no longer re-imposes anything (every
status is editable since 2026-12-13), so a quote is wide open on its snapshots
whatever its status. (This section was written when a closed order's stored record
was re-imposed, which covered one status only.)

New `mergeQuoteCostSnapshots(storedQuotes, incomingQuotes)` in
`lib/shop-model.mjs`, called from `writeState` (`lib/state.ts`) after
`mergeQuoteRecords`. For each quote present on both sides, per line matched by
id:

- **incoming has no snapshot** → copy the stored one in
- **incoming has a snapshot** → it wins only when its `at` is later **and** its
  `productId` matches the incoming line's `productId`; otherwise the stored one
  is kept
- **incoming snapshot matches a repointed line** → accepted, because repointing
  forces a fresh capture whose `productId` matches
- **stored snapshot describes a product the incoming line no longer points at** →
  not copied; the line stays bare and captures on its next save
- **`costHistory`** → unioned through `mergeCostHistory`, newest first, so a save
  from a page that predates a recalculate cannot drop the captures made since

The `productId` match requirement is what stops a stale page that reassigns a
line to an old product from inheriting a snapshot belonging to the new one.

## Recalculate

One per-order action, **Recalculate costs**, behind a confirm that states the
figure being replaced moves into the line's cost history. It recaptures every
line at today's rates and replaces each line's `costSnapshot`.

It is deliberately *not* per line:

- repointing a line already recaptures automatically at save
- a line's snapshot going stale is a property of the rates, not of that line, so
  a per-line control would make the shop hunt for which ones moved

The action is the only way to lock a legacy order, and the only way to refresh a
stale one. The prices the buyer agreed are never touched, so no record of the
sale is lost.

**Past captures are kept, within a bound.** Recalculating appends the figure it
replaced to `lines[].costHistory` rather than discarding it. History answers "what
did we think this cost in March?" — the question a year later — and the entries
between are archaeology, so the list is capped.

| Rule | Value |
|---|---|
| Limit | `COST_HISTORY_LIMIT` = 10 entries per line |
| Kept past the limit | the newest 10 **plus the oldest**, because that one is the order's original costing |
| Duplicates | a capture identical in unit cost, batch cost, and total-loss flag to the newest one is not stored again, so recalculating when nothing moved costs nothing |
| Re-pointing | a capture naming a product the line no longer points at is filtered out by `costHistoryFor`, so a repointed line does not inherit another product's history |

`costSnapshot` remains the single source of truth for what a line costs now.
`costHistory` is append-only and never consulted by `quoteLineCost` or
`quoteProfitSummary`.

The bound is a real one, not cosmetic: the shop record is one JSONB value
rewritten whole on every save, so history adds up to ~10 × 96 bytes per line at
worst, and only for lines someone has actually recalculated.

`mergeCostHistory(stored, incoming)` is a union, newest first, deduped on
`at` + `productId`. History only ever grows, because a page open since yesterday
sends a shorter list and honouring it would drop every capture made since — the
same failure mode the product tombstones exist for.

**Completed orders.** `saveQuote` refuses a completed record, but a recalculate
is bookkeeping about cost, not a change to what the buyer agreed. It writes
`costSnapshot` onto `state.quotes` directly and calls `save()`, bypassing the
status block.

## Duplicates

`duplicateCompletedQuote` and `saveQuoteAsNew` both start a new record for a new
order. Both **clear** `costSnapshot` on every line, so the new order captures
today's cost at its own first save.

## Display

### Line row

A muted mark beside the line total, shown **only when the recorded cost differs
from today's** by at least half a centavo:

```
Cost ₱12.34 when made · today ₱14.10
```

When the two agree, nothing is shown — a cost that is still accurate is not news.
A line with no snapshot shows nothing, which is its own signal: the Customers
card counts those.

An estimated capture says `estimated` instead of `when made`, because the figure
came from rates that were not in force when the work was done.

The comparison calls `captureLineCost` against current rates for the same
product; a line whose product has been deleted shows `Cost ₱12.34 when made ·
product removed` instead of a today figure.

A line with **no** capture whose product is gone but whose production text is
readable does not show nothing — that would hide a figure the card is now
counting. It says where the number came from instead:

```
Cost ₱72.30 from quoted production · product removed
```

The wording matters more than it looks: `when made` would claim a capture that
does not exist. Its tooltip shows the production text itself and says labor and
per-piece extras are left out, since there is no history to explain a figure that
was never captured.

**The mark lives in the line header, not the collapsed body.** A saved quote opens
every line collapsed, so a mark inside `.litem-body` would be invisible until
someone expanded a line for an unrelated reason. It also sits outside
`.litem-peek`, which hides while a line is open — the inverse trap.

The mark must be part of the line's view signature (`quoteLineViewSignature`), or
a rate change will not repaint it until something else rebuilds the row.

### Customers tab

`recordProfitStats` needs no change: the seam absorbs it, and the three cards
still come from one pass.

Each card states its basis, because a confident number with no basis reads as a
fact:

| Lines in the book | The note reads |
|---|---|
| none recorded | `75 lines at today's rates` |
| filled in after the fact | `75 lines estimated` |
| all recorded | `every order keeps the cost it was made at` |
| any custom line | `72 lines estimated · 3 lines with no cost (custom items)` |

A custom line is **not** one of the lines "at today's rates". It has no recipe,
so no rate produced a figure for it: it adds ₱0 and its whole price reads as
profit. `live` therefore counts only lines that have a product behind them, and
the custom count is stated on the card instead of left to the tooltip.

The tooltip at `custCost` is rewritten — it said "at today's material prices and
shop rates", which stops being true. It now states that saved orders use their
recorded cost, that orders saved before the change stay on today's rates, and how
many of those there are. A recovered figure gets its own sentence again, because
it came from neither: it is read from the production text the line kept.

The note is a list joined with newlines, and `.cust-stat .cust-note` carries
`white-space:pre-line` so each basis sits on its own line. Run together they read
as one long sentence, and the card is narrow enough to wrap it mid-phrase anyway.
With all three present the note reads:

```
72 lines estimated
3 lines with no cost (custom items)
2 lines costed from their quoted production
```

## Backward compatibility

- Every field is optional. An absent `costSnapshot` reproduces today's behaviour
  exactly, so the first save after deploy is safe on any stored data.
- `normalizeQuoteLine` must round-trip `costSnapshot`. It rebuilds each line from
  a fixed key list, so a field missing from that list is dropped on the very next
  save and the whole feature silently stops working.
- `costSnapshot` is **excluded** from `recordFingerprint`. That fingerprint guards
  what the buyer agreed — price, buyer, statuses, items — against a file import
  that would alter a completed order. Cost bookkeeping is not part of that
  contract, and including it would make every older export fail to import.

## Testing

Model tests live in `tests/shop-model.test.mjs`, and the write-path tests that
exist because of the data loss on 2026-11-28 are in
`tests/cost-snapshot-write-paths.test.mjs`. Between them:

**Snapshot capture and costing**

1. a snapshot beats live rates after a spool price change
2. a snapshot survives a product edit
3. a snapshot survives product **deletion** and is not counted as `uncosted`
4. no snapshot reproduces today's result exactly (regression guard)
5. a total-loss snapshot returns `batchCost`
6. a snapshot describing a different product is ignored
7. quantity on a snapshotted line still multiplies
8. a normal capture carries no `batchCost`; a total-loss one does
9. a total-loss capture missing its batch figure falls back to live and counts as
   live, rather than reading as ₱0

**History**

10. a recalculate appends the replaced capture, newest first
11. an identical figure is not stored twice
12. past the limit, the newest ten and the oldest survive
13. captures naming another product are filtered out
14. a union, deduped on `at` + `productId`

**Basis and estimates**

15. a capture records the rates that produced it
16. only the spools the product uses are recorded
17. an estimate is marked; an ordinary capture is not
18. the summary counts estimates apart from lines on live rates
19. an estimated figure still holds across a rate change

**Rate sets** — the user's A/B/C scenario

20. a set copies the rates it was saved with
21. saving the same rates twice does not create a second set
22. the same rates under a new name renames rather than duplicates
23. different rates make different sets
24. a set is labelled by its figures when unnamed
25. a set is found again by its rates
26. re-costing a quote keeps the figure it had, and leaves `unitPrice` alone
27. a line whose product is gone keeps the cost it had
28. rate sets merge as a union; identical rates on two devices appear once

**Every write path** (`tests/cost-snapshot-write-paths.test.mjs`)

29. a save from a page that never saw a cost cannot erase it
30. a save with a rebuilt quote id still finds the order, by number
31. a rebuilt line id keeps the cost, matched by product and quantity
32. two lines for the same product keep their own costs
33. a changed quantity is not handed a cost for a different amount
34. `writeState` itself applies the protection, so no route can opt out

**A deleted product costed from its quoted text**

35. the production text yields each segment's material and grams
36. hours in the text are not read as grams, and thousands separators are handled
37. a production text with no grams yields nothing to cost
38. a deleted product is costed from the grams and minutes it was quoted at
39. several spools cost each at its own rate
40. a longer spool name is not shadowed by a shorter one (`PLA Matte` vs `PLA`)
41. a deleted product with no readable text still costs nothing, and is reported
    as custom
42. a recovered line is counted apart from a custom item
43. a recorded cost still wins over the quoted text
44. a custom line and a live line are counted apart
45. a custom line with zero quantity is counted in neither total

**A test that names the trap.** `an incoming save that carries a cost keeps its
own` used to be flaky: it captured two snapshots back to back and compared them
with `deepEqual`, and `captureLineCost` stamps `at` from the wall clock, so they
differed by a millisecond whenever the clock ticked between the calls (measured:
2 failures in 10 runs). The fixture now pins the stored capture to a fixed past
timestamp via `storedAt(...)`, so the merge rule it tests — "strictly newer wins"
— holds by construction. Verified: 0 failures in 15 runs.

Then `npm test`, and by hand: save a quote, change a spool price, confirm the mark
appears and the Customers total does not move; save the same quote from a second
tab opened before the change and confirm the snapshot survives.

## What went wrong, and what now prevents it

**The recorded costs were destroyed on 2026-11-28, during implementation.**

`mergeQuoteCostSnapshots` matched quotes by `id` and lines by `line.id`. Any save
that rebuilt those ids — which reloading mid-recalculate does — silently
discarded every capture. The tests written at the time only covered matching ids,
so they passed while the feature was broken.

Two changes came out of it:

- **Matching is by stable identity.** Quotes fall back to `number`; lines fall
  back to `productId + qty` paired by order of appearance. `lineCostSignature`
  never uses the id.
- **A test reproduces the loss before the fix.** The two failing cases are now
  assertions, so the same mistake fails the suite instead of deleting data.

The deeper cause was testing against the live database. `README.md` now documents
`npm run pg:dev` — PGlite on :3999 in its own directory, seeded from a read-only
copy — and `.cursor/hooks/guard-live-db.mjs` blocks writes to the live port and
SQL mutations using live credentials. `npm run guard:test` covers both commands
that caused the damage.

`app_state` is a single JSONB row with no history table, so a bad write is
unrecoverable. That is why the guard exists; it is not a preference.
