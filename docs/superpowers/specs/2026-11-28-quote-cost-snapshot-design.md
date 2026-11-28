# Quote line cost snapshot

Date: 2026-11-28
Status: implemented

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

## Cost history

`costSnapshot` is the **live basis** — what the line costs is read from it and
nowhere else. A separate `lines[].costHistory` keeps captures that were replaced,
newest first. It is read-only: history records what a figure used to be and never
decides what the line costs now.

```
line.costSnapshot = { productId, unitCost, totalLoss, at, batchCost? }  // live basis
line.costHistory  = [ { …same shape… }, … ]                             // newest first
```

`quoteLineCost` does not read history at all, which is why this addition did not
touch the costing path.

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
Cost ₱77.00 locked · today ₱42.00
  ┌─────────────────────────────────────┐
  │ Recorded cost                       │
  │ Costed 30 Nov 2026, 7:00 PM · ₱77.00│
  │ Replaced earlier:                   │
  │ 29 Nov 2026, 6:00 PM        ₱55.00  │
  │ 28 Nov 2026, 7:41 PM        ₱42.00  │
  └─────────────────────────────────────┘
```

Times are shown as well as dates because two recalculations on one day are
otherwise the same row twice.

**Deliberately read-only.** No control chooses a past capture as the live basis.
Letting a stale figure be selected would allow a margin that never happened to be
presented as this order's margin. Recalculate costs is the only way a figure
changes, and it says what it does.

## Decisions

| Question | Answer |
|---|---|
| When does a quote lock? | **At save.** The first save that carries line items stamps them. No dependence on `orderStatus`, so no second gate beside the existing `isCompleted` lock. |
| Where is the snapshot? | **Per line**, not per quote. A line can be repointed at another product, which needs its own capture. |
| Are totals snapshot-based? | **Yes.** Snapshot-first, with a count of orders still on today's rates. |
| What about existing saved orders? | **Leave them live** and offer a manual recalculate. A backfilled number would be a fabricated fact. |
| Scope | Cost and margin only. The recipe text is **not** part of this change. |
| History | Read-only. Newest 10 captures plus the original, appended by Recalculate costs, never selectable as the live basis. |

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
3. otherwise → the existing live path, including the `!product → 0` rule

Step 2 must run **before** the `!product` check, so a deleted product keeps its
recorded cost instead of costing ₱0.

A snapshot whose `productId` does not match the line is ignored, not trusted: the
line has been repointed and the old capture describes a different product.

### `quoteProfitSummary`

A line with a valid snapshot is never counted in `uncosted`, even when its
product is gone. Nothing else changes; the function already sums
`quoteLineCost` per line.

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
write (`AGENTS.md`), and `mergeQuoteRecords` only re-imposes **fully completed**
orders, so an in-progress locked quote is otherwise wide open.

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
previous figures are not kept. It recaptures every line at today's rates and
replaces each line's `costSnapshot`.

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
₱12.34 locked · today ₱14.10
```

When the two agree, nothing is shown — a locked line whose cost is still accurate
is not news. A line with no snapshot shows nothing.

The comparison calls `captureLineCost` against current rates for the same
product; a line whose product has been deleted shows `locked ₱12.34 · product
removed` instead of a today figure.

The mark must be part of the line's view signature (`lineSignature` in
`webapp/index.html`), or it will not appear until some unrelated edit rebuilds
the row.

### Customers tab

`recordProfitStats` needs no change: the seam absorbs it, and the three cards
still come from one pass. The tooltip at `custCost` is rewritten — it currently
says "at today's material prices and shop rates", which stops being true — to
state that saved orders use their recorded cost, that orders saved before the
change stay on today's rates, and how many of those there are.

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

Model tests beside the existing cost suite in `tests/shop-model.test.mjs`:

1. a snapshot beats live rates after a spool price change
2. a snapshot survives a product edit
3. a snapshot survives product **deletion** and is not counted as `uncosted`
4. no snapshot reproduces today's result exactly (regression guard)
5. a total-loss snapshot returns `batchCost`
6. a snapshot describing a different product is ignored
7. quantity on a snapshotted line still multiplies
8. `mergeQuoteCostSnapshots`: stored survives a save that omits it
9. `mergeQuoteCostSnapshots`: a later `at` replaces, an earlier one does not
10. `mergeQuoteCostSnapshots`: a repointed line does not inherit the old snapshot
11. a normal capture carries no `batchCost`; a total-loss one does
12. a total-loss capture missing its batch figure falls back to live and counts
    as live, rather than reading as ₱0
13. `appendCostHistory`: a recalculate appends the replaced capture, newest first
14. `appendCostHistory`: an identical figure is not stored twice
15. `appendCostHistory`: past the limit, the newest ten and the oldest survive
16. `costHistoryFor`: captures naming another product are filtered out
17. `mergeCostHistory`: a union, deduped on `at` + `productId`, newest first

Then `npm test`, and by hand: save a quote, change a spool price, confirm the mark
appears and the Customers total does not move; save the same quote from a second
tab opened before the change and confirm the snapshot survives.
