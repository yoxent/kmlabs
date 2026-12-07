# Deferred: per-record edit versions

Written 2026-11-19. **Not implemented.** This is a note to pick up later, not a
plan that has been agreed. Nothing here should be treated as decided.

The question that started it: two devices editing the same record at the same
time. What actually happens today, what the risk is, and what the options are.

---

## What protects edits today

Two mechanisms, neither of which is a lock and neither of which is a CRDT:

**1. `baseRevision` + 409 (optimistic concurrency).** A save carries the revision
it read. If the stored revision moved, the write is refused with `409`, the
client re-fetches, merges its own records into the reply, and retries once. This
is in `lib/state.ts` (`writeState`) and `lib/sync.mjs` (`sendState`). The refused
write stays this device's: the products and inputs it changed, measured against
the copy this page last pulled, are put back over the reply's (everything else is
the reply's, because a page with unsaved work does not pull and so is behind), and
a quote the reply also holds keeps whichever copy has the later `savedAt`.
Both used to re-send the reply's copy when nothing had been typed since the
request left, which dropped a payment row and a product filing that only the
refused write carried (fixed 2026-12-07, proved by the conflict tests in
`e2e/payments-ledger.spec.mjs` — a payment row, `e2e/category-chips.spec.mjs` — a
filed product, `e2e/toolbar-save.spec.mjs` — a fee on the quote record, and
`e2e/calculator-input-conflict.spec.mjs` — a shared calculator input).

**2. Record-level merging.** `mergeProducts`, `mergeQuoteRecords`,
`mergeSharedInputs`, `mergeSharedFilaments`, `mergeSharedPrinters`,
`mergeSharedAssembly`, `mergeTextPresets` and `mergeRateSets` protect against a
page that is *behind*:

- a product the save never mentions is kept, unless its id is tombstoned
  (`mergeProducts` + `mergeTombstones`)
- a completed order is locked: the stored record is re-imposed whatever the write
  says, statuses and milestone dates included. A payload is not accepted just
  because it still reads as completed, and deleting the order is the only removal.
- a scalar setting a page has never heard of is not erased (`mergeSharedInputs`)
- material and printer libraries only grow (`mergeSharedFilaments`,
  `mergeSharedPrinters`)
- Show on order form changes only from the value the page read
  (`mergeShowInOrderForm`). A save that omits the flag, or that still has an
  older value, leaves the stored tick alone. That is one field, not a general
  per-field version.
- saved rate sets only grow (`mergeRateSets`), and preset texts survive a save
  that omits the key (`mergeTextPresets`). Neither is a union of *removals*: a
  list the write does send wins outright, which is what lets a removal stick.

**Preset texts: a removal can come back.** Measured against the model: device A
removes `Adulting Hurts` and saves; the store now holds only the other preset. A
device B that was loaded before that save, still holding both, saves next — and
the removed preset is written back. It is the same last-write-wins collision the
rest of this file describes, one level up: the whole list is one value, so
"removed a phrase" is not recorded anywhere that a stale save would have to
respect. A per-record tombstone list (like `deletedProductIds`) would fix it, and
costs the same schema question as below.

That is why the confirm dialog on removing a preset says "This cannot be undone."
It is accurate about the one device in front of the person clicking, and about a
saved order (the line holds its own copy of the words). It is not a promise
against a second device resurrecting the row.

**Presence** (`app/api/presence`, `lib/edit-claim.mjs`) is separate and is only a
warning. It tells the next person who has an order open. It does not arbitrate
anything and it never blocks.

## The gap

Merging works at **whole-record** and **whole-key** granularity. Within one
record, the last save wins outright, except Show on order form:

- two devices both change `wastePct` → the later save's value stands, with no
  warning to either person
- two devices edit different `parts` of the **same** product → they collide at the
  product level, so one person's part edit is lost

This has not caused a reported loss. The two real losses seen so far were both
whole-record problems — a stale page erasing a product, and a stale page
resurrecting a deleted one — and both are fixed.

**Reproduced on 2026-11-19**, against the real `writeState`: device A sets
`wastePct` to 10; device B, holding 5 from before, saves on the fresh revision
(the path the 409 retry takes). Result: 5. A's change is gone, and nothing was
flagged to either person. So the gap is real rather than theoretical — but it
needs two people editing the *same* scalar at once, which nobody has reported.

## Why not OT or CRDTs

Both solve *uncontrolled concurrent editing*. `baseRevision` already prevents
uncontrolled editing; what remains is rare, deliberate collision. Beyond that:

- **OT** assumes a central server transforming every operation, and is built for
  character-position edits. This data is structured records, not text.
- **CRDTs** need per-field vectors/timestamps on every field of every record: a
  schema rewrite, a data migration, and much harder debugging.
- Both bring **silent convergence** — two people edit, the result is logically
  correct but nobody can explain why the number is what it is. Last-write-wins is
  at least inspectable.

Redis was also considered for heartbeat storage. Right principle (do not hammer
the primary database with presence), wrong scale: at ~15s per device and a handful
of devices that is well under one write per second, which Postgres handles without
noticing. Revisit only if concurrent editors reach the thousands.

## The proportionate option: per-record `rev`

Cheapest version that closes the gap, roughly half a day:

1. each product carries `rev` (integer)
2. a save includes the `rev` values it read
3. if a stored `rev` is newer than the one sent, that **whole product** is refused
   and the user is told which product changed
4. no per-field vectors, no schema rewrite beyond backfilling `rev`

The trade-off: a collision on one field rejects the whole product, so the user
re-edits. Acceptable when collisions are rare; annoying if they are common.

## Decisions needed before any code

These are the reason this is deferred. Each is a product decision, not a technical
one.

1. **What happens on collision?** Reject the save and show both values side by
   side, take the newer silently, or ask the user to choose?
2. **Granularity.** Per product (cheap, coarse) or per field inside a product
   (expensive: ripples into the quote, the preview, and the canvas renderer)?
3. **Backfill.** Existing products have no `rev`. What value do they get, and is
   the backfill safe while the app is running?
4. **The failure path.** A refused save must not lose what the user typed. This is
   the same discipline that the 401 handling needed — see the `dirty` flag and
   `pullIsSafe` in `webapp/index.html`. Getting this wrong would be worse than the
   bug being fixed.

## Before building it

**Prove it happens in the shop.** The mechanism is confirmed (above), but it needs
two people on the same scalar at the same moment. Until someone actually reports
losing a value, the fix is aimed at a real-but-unobserved risk. A cheap way to
find out: note the revision number when someone says "my change didn't stick",
and check whether another device saved in between.

## Cost estimate

Reading is small: `lib/state.ts` ~3k tokens, `lib/shop-model.mjs` ~13k,
`lib/edit-claim.mjs` ~1k. `webapp/index.html` is ~107k and `public/kmlabs.js` ~93k,
but neither is ever read whole — targeted search only. Writing and verifying:
roughly 15–25k tokens, comparable to the tombstone fix.

Start this in a fresh session. Most of the cost of the current work is the length
of the conversation, not the work itself.
