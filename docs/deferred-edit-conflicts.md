# Deferred: per-record edit versions

Written 2026-11-19. **Not implemented.** This is the living merge / gap
**reference** (what protects edits today, inventory ledger, scalar LWW). Open
reopen criteria and the four product-`rev` decisions live in
`docs/deferred-2026-12-09-open-work.md` — pick that file up to act; keep this
one for how merges behave.
**Deferred again 2026-12-08** (first-order-flow close-out / Notion page 02):
product `rev` stays unanswered until two people edit products in the same week
or a loss is reported.

The question that started it: two devices editing the same record at the same
time. What actually happens today, what the risk is, and what the options are.

---

## What protects edits today

Two mechanisms, neither of which is a lock and neither of which is a CRDT:

**1. `baseRevision` + 409 (optimistic concurrency).** A save carries the revision
it read. If the stored revision moved, the write is refused with `409`, the
client re-fetches, merges its own records into the reply, and retries once. This
is in `lib/state.ts` (`writeState`) and `lib/sync.mjs` (`sendState`). The refused
write stays this device's: the products, inputs and shared lists/maps it changed,
measured against the copy this page last pulled, are put back over the reply's
(everything else is the reply's, because a page with unsaved work does not pull
and so is behind), and a quote the reply also holds keeps whichever copy has the
later `savedAt`. The same rule covers the six keys a save sends whole —
categories, print presets, rate sets, customer names, customer aliases and ad
weeks — so an entry this page added after its pull goes back on the retry instead
of vanishing, and an entry it removed stays removed (`restoreChangedShared`;
pins in `tests/shared-409.test.mjs`).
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
- a completed order's stored record is **not** re-imposed: every status is editable
  since 2026-12-13, so the write's record lands and its totals move with it. A
  completed order the payload leaves out still stays, because a stale page is not a
  deletion, and deleting the order is the only removal. What stays closed is the
  work: a stock tick, the Production board's schedule, the calendar's drag and an
  import's overwrite still read `quoteIsCompleted` and refuse.
- a scalar setting a page has never heard of is not erased (`mergeSharedInputs`)
- material and printer libraries: a page that sends **no** list keeps the stored
  one (`mergeSharedFilaments`, `mergeSharedPrinters`); a list the write does send
  wins, which is what lets a deleted spool, color or printer stay deleted. They do
  **not** only grow on the server. The protection against a stale page lives in the
  client instead: a conflict retry (`sendState`, dirty 409) puts back the spools,
  colors and printers the server holds that this page never read
  (`keepUnreadLibraryRows` / `noteLibraryRead`), and leaves a row it read and
  removed removed. Gap: if device B deletes a spool and device A's stale copy still
  has it, A's retry brings it back (a reappearing row, not a lost one). A server
  tombstone list would close it; not built.
- Show on order form changes only from the value the page read
  (`mergeShowInOrderForm`). A save that omits the flag, or that still has an
  older value, leaves the stored tick alone. That is one field, not a general
  per-field version.
- the category list (`mergeCategories`) is write-list-wins: a list the write
  sends wins outright, which is what lets a removed category stick, and a page
  that sends no key keeps the stored list
- the customer name map (`mergeCustomerNames`) and the join map
  (`mergeCustomerAliases`) are write-list-wins too, and each is pruned against
  the **merged** quote list: an id no stored quote carries is dropped, so a stale
  page's shorter list cannot delete a name. A rename sticks; a file/unfile or
  merge is a map write, and no stored quote is rewritten
- ad weeks (`mergeAdWeeks`) are the opposite, because they are money records: a
  week the write sends wins for the ids both hold (a corrected amount is not
  undone), entries only this write knew are added, and entries only the store
  knew are kept, so a stale page cannot delete a week it never read
- saved rate sets only grow (`mergeRateSets`), and preset texts survive a save
  that omits the key (`mergeTextPresets`). Neither is a union of *removals*: a
  list the write does send wins outright, which is what lets a removal stick.
- voided bills (`mergeVoidedInvoices`, `state.voidedInvoices = [{ id, at, reason }]`)
  are a union by id where the stored entry wins, so a stale page can mark a bill
  void and never un-mark one, and a second device's reason for the same bill does
  not replace the first. The bill record is not touched: `mergeInvoices` keeps
  the stored copy of a bill whole, dropping an incoming bill whose id it already
  holds, so a "void" field on the bill could never land. There is no delete and no un-void: the
  entry is the only record of the cancellation, and a quote it frees is billed
  again with a new number instead of restoring the old one.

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

**Owner decision (2026-12-07): accepted, no fix.** A resurrected phrase costs one
more Remove — it is not lost data, and the list is one value that a stale save is
entitled to rewrite under the rule the rest of this file describes. A tombstone
list would add a second deletion mechanism for a nuisance, so there is none until
the shop reports a phrase actually coming back. The dialog wording above therefore
stays as is: it is a promise about this device, not about the workspace.

## Inventory ledger (`state.inventory`)

Added 2026-12-07 (spec `docs/superpowers/specs/2026-12-06-inventory-design.md`).
Weight on hand is **never stored**: it is the sum of integer `deltaGrams` over
`movements[]` per spool color, an append-only ledger that `mergeInventory` unions by
`id`. So two devices that each append a movement lose neither. Movement ids are
deterministic (`consume:{quote}:{key}:{n}`), so the same tick on two devices
collapses to one movement, and a tick whose consume is already active writes nothing
(a stale tab that erased a tick cannot make the next tick deduct twice). Stock is
never derived by diffing `completedPrints` on the server; a movement exists only
because an intent wrote it. A 409 retry carries the page's own Receive and Adjust
always, and for a quote the server already holds it pairs the record with the
ledger: a tick the resend still shows carries its consume, an untick it no longer
shows carries its reverse, each only when the stored ledger does not already hold
that id (`carryUnsentInventory`). Skip entries pair the same way — a `skip` rides
with a tick the resend still shows, and its `unskip` travels only with that skip
(alone it would cancel the next tick's skip on the active rule).
Consume, reverse and skip for a quote the page re-adds go back whole with it.
Pinned in `tests/inventory-merge.test.mjs`, `tests/inventory-409.test.mjs`, and the
browser walk in `e2e/inventory.spec.mjs` (run green by the owner on the e2e copy).

**Fixed 2026-12-07: a stale save erased a tick while its weight stayed deducted.**
An open quote's `completedPrints` is not re-imposed by `mergeQuoteRecords` (only
completed orders are), so a save from a page whose copy predated a Production tick
removed that tick while the consume it wrote stayed on the ledger. Reproduced on
`pg:dev` through the real `/api/state/write` route: device B ticked a print (consume
-50 g); device A's stale save got 409 and its retry landed with the tick gone and no
reverse written. `keepUnreversedTicks` now keeps such a tick, and the retry carries
the reverse or consume that matches the record it sends, `skip` entries included.
Pinned in `tests/inventory-409.test.mjs`, every direction shown red with its rule
removed. The `saveQuote` diff was never the cause: it compares the page's own copy,
which had no tick either.

What is **not** covered (known, accepted for v1; each loses a redoable value or a
click, never a movement):

- **`warnGrams` is last-write-wins**, the same scalar gap as above. A threshold
  change still waiting to send when a 409 lands can be overwritten by the other
  device's value. Cheap to redo, so no fix.
- **Opposite-direction race.** Device A ticks a piece while device B unticks it at the
  same revision. **What the pairing closes:** a consume, a `skip` and an `unskip`
  travel only when the resend's record agrees with them, so a retry can no longer
  store a tick whose consume never went, or count a skip for a tick the record does
  not show. No movement is lost on the retry either way. **What stays open:** the
  record itself is still chosen by `savedAt`, and a Production tick or untick does
  not stamp it (only **Save** / **Update quote** and the public order form do), so
  every conflicted retry loses that tie: the other device's record stands and this
  click is dropped — the adopt repaints it undone, and the retry toasts which click
  was not kept (a consume the record does not show, a reverse whose tick it still
  shows), so the loss is announced instead of looking like a stray repaint. What is
  still lost is the click itself, not the knowledge of it. The ledger
  follows whatever record wins, so nothing is left saying two things: the reverse
  rides only while that record no longer shows the key ticked, the consume only
  while it does, and a reverse whose record kept the tick is dropped with the click.
  Stamping `savedAt` on the tick/untick save would let the later click win instead;
  not built, and not cheap — the 409 merge takes the whole record by that stamp, so
  a stale page's tick would then replace a payment row another device added. A
  stamp compared only for `completedPrints` is the narrow version, also not built.
  Presence is a warning, not a lock.
- **Unbounded growth — accepted, with a trigger instead of a task (owner,
  2026-12-07).** Every movement is kept in the one JSONB row, which every save
  rewrites. At shop volume — a handful per order — that is small, so nothing is
  pruned now and no job watches it: a scheduled archiver would be a second thing to
  maintain for a problem that may never arrive. The trigger is a measurement, taken
  when the shop feels slow or a save payload looks large, not a standing task:

  ```sql
  select pg_column_size(payload) as payload_bytes,
         jsonb_array_length(payload->'inventory'->'movements') as movements
  from app_state;
  ```

  Past roughly 1 MB of payload, archive old movements into a per-spool opening
  balance — one `receive`-shaped row per colour dated the day of the cut — and keep
  a recent window intact. Below that, leave it alone. The 1 MB figure is a working
  threshold, not something measured against this shop; the number that would change
  it is a save that has grown slow enough to notice.
- **What writes stock.** Only the Production tick, `Done` (Production or
  Quotation) and the `saveQuote` diff. A test quote writes no new consume or skip;
  a completed order is refused. The public order form never writes stock. A
  quantity edited after a piece was ticked is not reconciled (use Adjust).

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

## Decisions / before building / cost estimate

Moved to `docs/deferred-2026-12-09-open-work.md` (product `rev` decisions and
the prove-it-in-the-shop gate). The proportionate `rev` sketch above stays so
this file still explains the option without becoming the task list.
