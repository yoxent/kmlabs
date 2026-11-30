# Rate slots

Date: 2026-11-30
Status: proposed

## Problem

Editing a shop rate and pressing **Save rates** is meant to be a deliberate act
that files the current figures away and lets every order keep the cost it was
made at. It does neither, in three separate ways.

### 1. Cancelling the name prompt still saves

`rateCommit()` commits unconditionally, and the button handler treats a cancelled
prompt as "no name":

```15875:15887:webapp/index.html
        var given = window.prompt(
          "Name these rates, so you can pick them in a quote later.\n"
          + "Leave it blank to name them by their figures.",
          suggested
        );
        /* Cancelling the name prompt is not cancelling the save: the rates still
           need committing. Only an explicit empty string means "no name". */
        var result = rateCommit(given === null ? "" : given);
```

Reproduced on the isolated PGlite copy (`npm run pg:dev`, Dev mode badge
present). PLA spool price 800 → 900, **Save rates**, Cancel:

| | before | after cancel |
|---|---|---|
| live PLA spool price | 900 | 900 |
| rate sets | 3 | **4** |
| draft bar | visible | hidden |

The name was cancelled, the edit went live for every device, and a set was
written. So the one signal the shop has for "this was saved" — the name — is
exactly what was cancelled. Worse, when the unnamed figures already exist,
`upsertRateSet` returns the existing entry with `added: false`, so the library
looks unchanged while the rates moved.

`window.prompt` is also the only dialog in an app that otherwise has one shared
`openConfirm`. It cannot be styled, it blocks the page, browsers suppress it in
some contexts, and it cannot offer the list of existing slots — which is the
thing this screen actually needs to show.

### 2. A saved set cannot be loaded back

`findRateSetFor` exists in `lib/shop-model.mjs` and is called from nothing but
its own test. The only ways to change the Calculator are typing in a field and
**Reset to defaults**. So the rates on screen can move *away* from a saved set
but never *back* to it, which makes overwriting an existing set impossible in
principle: you cannot get the set onto screen to edit it.

### 3. Renaming or overwriting a set is undone by the next save

`mergeRateSets` dedupes on `name + fingerprint`, not on `id`, so the same set
before and after a rename is two entries. Measured against the real model:

```
rename in place: 1 entry
after merge with stored: 2 entries   ← same id, names "" and "Rates 30 Nov"
after overwrite + merge: 2 entries   ← same id, spool 800 and 900
```

This is already in the copy: two sets share `rsmx2twjg5gzyb4o`, and the quote
picker lists both. `mergeRateSets` has to key on `id` before any form of
overwrite can survive a round trip, otherwise an overwrite comes back as a stale
twin on the very next save.

## Goal

One library of named rate slots, and **the three tabs always show an open slot**.
The verbs mirror a quotation, because they are the same idea:

- **Open** a slot — it becomes the one the Calculator, Materials and Products show
- **New rate slot** — choose a starting point (shop defaults, or a copy of the open
  slot), name it, and it opens
- **Update** — write the edits into the open slot. This is `Update quote`, one
  level up
- **Revert** — throw away the edits and re-read the slot
- **View** — read any slot without opening it
- **Rename**, **Delete**

There is no anonymous working copy. What the three tabs show is always a named
slot, so "which rates am I looking at" has an answer at every moment.

## The flow

```
┌──────────────────────────────────────────────────────────────────┐
│  Rates:  [ Dec2026 ▾ ]        Open…   New rate slot              │
│          ● unsaved changes    [ Revert ]   [ Update Dec2026 ]    │
└──────────────────────────────────────────────────────────────────┘
```

| State | The header shows | The buttons |
|---|---|---|
| the open slot has no edits | `Rates: Dec2026` | `Revert` disabled, `Update Dec2026` disabled |
| the open slot has edits | `Rates: Dec2026 · unsaved changes` | both enabled |
| a different slot was opened while edits were pending | — | `Open…` asks once before discarding |

### Editing is pending until Update

`edits_live: on_update` is the rule: changing kWh on the Calculator changes the
copy on this device, and **the slot every other device sees, and every quote
costing at it, does not move until `Update` is pressed**.

That is the same guarantee the old draft gave, with one difference that matters:
what is pending is *a named slot's next version*, not an anonymous set of figures.
So the header can say exactly what will change — `Update Dec2026` — instead of
`Save rates` and a name prompt.

`Revert` is therefore not a new concept: it re-reads the open slot from the store,
which is all "discard" ever meant.

### A first run creates a slot

`first_run: auto_slot`. A shop that has never saved a slot has no name to show, so
the three tabs would have nothing to be "showing". On first load, the current
figures become a slot named `Rates <date>` and open it. The library therefore has
exactly one slot from the first moment, and the header always has an answer.

This is a **stored** slot, not a virtual one: it can be renamed, updated, deleted,
and a quote can name it. Inventing a slot that does not really exist would put a
name in the picker that resolves to nothing.

Consequence to accept: a shop opening the app for the first time gains one saved
slot before it has done anything. That is the honest description of what the
tabs are already showing.

### New rate slot

`new_start: ask`. Opening a new slot asks where its figures start, because the two
answers are genuinely different jobs:

| Starting point | When |
|---|---|
| **Shop defaults** | the shop wants to begin from its standard rates — the same figures `Reset to defaults` gives today |
| **A copy of Dec2026** | a variant of a slot that already exists |

Then it asks for a name, and the new slot opens with those figures. There is no
"unnamed new slot": a slot with no name would put a row in the picker nobody can
identify, which is the state `rateSetLabel` exists to paper over.

`Reset to defaults` leaves the Calculator, and becomes the **shop defaults** branch
of `New rate slot`. Keeping both would give two ways to produce the same figures,
one of which bypassed the library.

### What this replaces

| Before this flow | Now |
|---|---|
| a draft bar with Save / Discard, separate from any slot | the header's `Revert` / `Update <name>` |
| `window.prompt` for a name after committing | a name asked *before* anything is written |
| "Save to slot…", then pick a row or *new slot* | `Update <name>` or `New rate slot` |
| `guardRateDraft` before changing tabs | nothing: tabs are views of the open slot |
| overloading an existing slot from an unrelated load | an explicit starting-point choice on New |

The overwrite confirm, the three-tab walk and the "nothing is written" rules
throughout this spec all become simpler or unnecessary; the sections that describe
them are kept for the record, and each now says what replaced it.

## Every price input on the three tabs

Read off the live DOM of the three tabs, not from memory, and checked one by one
against what a slot stores. This is the list that decides whether a slot can be
trusted with a price, so it is exhaustive on purpose.

### Calculator — `state.inputs` (scalars)

| Field | Enters a price? | In a slot |
|---|---|---|
| `kwh` | yes — machine time | yes, already |
| `wastePct` | yes — per-piece grams | yes, already |
| `failurePct` | yes — batch loss | yes, already |
| `targetMarginPct` | yes — suggested price | yes, already |
| `taxPct` | yes — suggested price | yes, already |
| `platformFeePct` | yes — suggested price | yes, already |
| `platformFixedFee` | yes — suggested price | yes, already |
| `promoPct` | yes — suggested price | yes, already |
| `wholesaleDiscountPct` | yes — wholesale price | yes, already |
| `capacityHoursPerDay` | **no — scheduling only** | no, deliberately |
| `productionSoonDays` | **no — heads-up window** | no, deliberately |

A slot holds `inputs` wholesale, so the last two ride along in the stored copy
without deciding anything. That is stated here rather than left to a reader to
wonder about: a scheduling setting inside a rate slot is bytes, not a rate.

### Calculator — printers (`state.inputs.printers[]`)

| Field | Enters a price? | In a slot |
|---|---|---|
| `watts`, `purchasePrice`, `lifeHours`, `maintPerHour` | yes — machine rate per hour | yes, already |
| `name` | no | already, because `rateSetInputs` keeps it for reading |
| **the list itself** — adding or removing a printer | **yes** — a removal re-points every product to the fallback | **yes**: the slot's list replaces the live one (see below) |

### Materials — spools (`state.inputs.filaments[]`)

| Field | Enters a price? | In a slot |
|---|---|---|
| `spoolPrice`, `netGrams` | yes — cost per gram | yes |
| `name` | no, but it identifies the spool in the breakdown | already |
| `colors[]` (name, hex, in stock) | **no — it is the order form's palette** | **never**: a palette is not a price, and a load must not add or remove colours |
| **the list itself** — adding a spool | yes, as a new material | grows only; a load never removes a spool |
| **the list itself** — removing a spool | **yes** — every requirement using it is re-pointed to another spool | grows only; see the asymmetry below |

### Products (`state.products[]`)

Every field that reaches `pieceCost`, and nothing else:

| Field | Enters a price? | In a slot |
|---|---|---|
| `laborCost` + `laborBasis` | yes | yes |
| `design`, `hardware`, `finishing`, `packaging` | yes — per piece | yes |
| `otherCosts[].amount` | yes — per piece | yes, without names |
| `batchQuantity`, `successfulQuantity` | yes — they divide the batch | yes |
| `materialRequirements[].grams`, `.materialId`, `.measurementBasis` | yes | yes, by row id |
| `parts[].minutes`, `.basis` | yes — machine time | yes, by row id |
| `parts[].assemblyMin` | **no — schedule only** | **no**, deliberately; see below |
| `printerId` | yes — which machine rate applies | yes |
| `name`, labels, `isPrintText`, palettes, `showInOrderForm`, `roundPrice` | **no** | never |
| `handsOnMin` | **yes, but only when `laborCost` is absent** — a legacy field `storedLabor` converts once and then stores `laborCost` | no: a normalised product always carries `laborCost`, so the slot stores the figure that is actually used |

Verified by instrumenting `pieceCost` with a proxy that records every property it
reads, rather than by reading the source:

```
batchQuantity        laborBasis           packaging
design               laborCost            printerId
finishing            materialRequirements[].grams        successfulQuantity
hardware             materialRequirements[].materialId
otherCosts[].amount  materialRequirements[].measurementBasis
                     parts[].minutes
                     parts[].measurementBasis
```

Two things that list settles, and that a reader would otherwise get wrong:

- **`parts[].assemblyMin` is not read.** Hand work after the print counts toward
  the production schedule and the latest start, never toward the machine rate or
  the piece cost. A slot that stored it would be storing something no price
  depends on, and the spec's own rule is that a slot holds what enters a price.
  It stays out — and because that is a judgement someone may disagree with, it is
  named here rather than left as a silent omission.
- **`otherCosts[].name` is read but does not matter.** `otherCostLines` copies the
  name into its result for the breakdown, and the name never reaches the cost
  arithmetic. It is the reason the slot can drop names without losing money.

### The two asymmetries, stated

**Adding a spool or printer is a rate; removing one is not undoable by a slot.**
A removal re-points every product that used it, which is a real price change — but
the libraries only ever grow by design (`mergeSharedFilaments`,
`mergeSharedPrinters`), and a slot that could delete a spool would delete a
palette with it. So:

- a load applies the slot's prices to matching spools and **adds** spools the slot
  has that the shop does not
- a load **never removes** a spool or printer
- the removal is still captured, because it re-points products: the slot records
  each product's `materialId` and `printerId`, so **loading a slot puts those
  back**

That last point is what makes removal safe to accept. The spool stays in the
library, but every product returns to the spool the slot recorded, so the costs
are what the slot said they were.

**Removing a row from a product is a rate; removing a spool from the library is
not.** A product's material requirement row can be deleted by a slot because it
lives inside the product and its absence changes the piece cost. A library spool
cannot, because a palette hangs off it. Both facts are consequences of where the
data lives, and both are listed so a later change does not quietly break one.

## A quote costs at the slot it names

Everything above makes a slot trustable. This section is what the shop asked for
next, and it changes where a quotation gets its numbers from.

### The rule

| Surface | Which rates |
|---|---|
| Products, Materials, Calculator — the live tabs | **the working figures.** A preview of the next slot; they never price an existing quote |
| A quotation | **the slot it names.** Not the live tabs, ever |

That is the whole rule, and it is deliberately absolute. A rate edit that has not
been `Update`d cannot reach a quote — not the displayed figure, not a capture, not
a recalculation. The only way a quote's cost moves is by pointing it at a different
slot, or by updating the slot it names.

### Why one slot, not one per tab

Three slots — a rates slot, a materials slot, a products slot — was considered and
rejected, because a price is only meaningful against all of them at once:

- a piece's cost needs kWh **and** the spool price **and** labor **and** grams
- opening a slot for kWh while another supplies labor describes a shop that never
  existed, and the screen would look entirely normal while doing it
- the three-tab walk already treats a slot as one thing: one slot is opened and
  updated from all three tabs

A slot is a moment in the shop's price history. Splitting it by tab would make a
figure nobody can trace back to a day.

### What the three tabs show

**The open slot.** Not an anonymous working copy — see *The flow*. Their figures
are the slot as stored, plus any edits not yet `Update`d.

Two consequences, stated because both are behaviour changes:

- what is on the tabs and what other devices see can differ, and that is normal —
  the header's `unsaved changes` is what says so
- a quote whose slot is named never shows a "today" figure taken from the open
  slot's unpublished edits. Where the old line mark said
  `Cost ₱77.00 when made · today ₱42.00`, the comparison is now against **today's
  rates in the quote's own stored slot**, or omitted when they agree

`lineCostMarkText` and the recovered-figure path both call `compute(state.inputs)`
today (`webapp/index.html`). Both must take the quote's slot instead — one
function, `ratesForQuote(quote)` — so no cost figure on the Quotation tab can read
the tabs by accident.

### A new quote starts on a slot

`newQuote()` creates a draft with no `rateSetId`, and `syncRateSetPicker` shows
`Not chosen` for it. Under the rule above that is a quote with no price basis,
which is exactly the state to avoid.

So: **a new quote is stamped with the most recently saved slot**, and the picker
shows it selected. Concretely, in `newQuote()`:

```js
rateSetId: mostRecentRateSetId(),   // "" only when the library is genuinely empty
rateSetAt: new Date().toISOString(),
```

and `syncRateSetPicker` selects that id, so the toolbar reads `Rates: Dec2026`
from the first moment rather than `Not chosen`.

Three cases have to be right, and they are the whole of the behaviour:

| Situation | The picker shows |
|---|---|
| the library has slots | the newest, selected, and the quote costs at it |
| the library is empty (never pressed Save) | `Not chosen`, and the quote costs at the live figures — the one honest exception, because there is no slot to name |
| a quote names a slot that has since been removed | `Not chosen`, and the quote keeps its recorded line costs rather than silently repricing |

The last one matters: a quote pointing at a slot that no longer exists must not
fall back to live rates, because that would reprice old work without anyone asking.
Its lines keep their captures, and the toolbar says the basis is missing.

### Duplicate and Save as new

Both copy the order for a new sale, so both **keep** the `rateSetId` — the new
order is being quoted for the same shop that has those prices. `costSnapshot` is
already cleared on both, so the new order captures at that same slot rather than
at whatever the live tabs happen to hold.

### What this does not change

- `unitPrice` is still written once per line and never re-read from a product. The
  buyer's price was already immune to rate edits, and this does not touch it.
- `recostQuoteAtSet` is still the only function that moves a recorded cost, now
  reachable two ways: choosing a slot in the toolbar, and Recalculate costs (which
  re-costs at the quote's **own** slot, not at the live tabs).

That second point is a change to Recalculate: it used to capture today's live
rates. Under this rule it recaptures at the quote's slot, so pressing it after a
rate edit cannot move an order's cost. If the shop wants an order moved onto new
rates, the action is to point it at the new slot — which is a deliberate choice
with a confirm, not a button that quietly does it.

## Gaps found in review

A pass over this spec against the code, looking for places where the design is
silent or where two rules contradict. Each one is a decision the implementation
would otherwise have to invent, and several are data-loss traps.

### G1 — There is no way to delete a slot

The spec gives Rename and Overwrite, and nothing for removal. A typo in a name, a
slot saved by mistake, or a duplicate made on two devices all become permanent.

`mergeRateSets` only ever unions, so a delete has to be a **tombstone**, like
`deletedProductIds`: `state.deletedRateSetIds`, server-owned, rebuilt from what is
stored plus this request's deletions. Without it, a page that still holds the slot
writes it straight back on its next save.

Rename and Delete per row in both the dialog and the card. Delete asks first, and
names how many saved orders cost at that slot. Those orders keep their recorded
costs and their `rateSetId`; the toolbar reads `Not chosen` with a note that the
basis is gone (`G5`).

### G2 — The 60-slot cap silently evicts the oldest, and can evict a quoted one

`upsertRateSet` and `mergeRateSets` both `slice` to `RATE_SET_LIMIT`. Measured: 65
saves leave 60 entries and drop the five oldest, and a slot a quote points at is
dropped the same way once 60 newer slots exist.

That is a silent data loss of a basis somebody may be relying on. Two rules:

- **a slot named by any saved quote is never evicted**, whatever its age
- when the cap is hit and every slot is referenced, the oldest unreferenced one
  goes; if there is none, the save is **refused** with a message naming the limit,
  rather than discarding a slot that something points at

The refusal is the important half. A cap that quietly deletes history is worse than
one that says "delete a slot first".

### G3 — The public order form prices from live inputs

`lib/public-order.mjs` computes `unitPrice` and `costSnapshot` from
`deriveRates(inputs)`, i.e. the live shop rates — and it runs on the server, where
no browser draft exists.

Under *A quote costs at the slot it names*, a web order is the one quote that is
created with nobody choosing a slot. It must be stamped:

- `rateSetId` = the shop's newest slot, the same rule `newQuote()` uses
- its price and capture computed from **that slot**, not from live inputs

Otherwise a customer orders during a rate draft and is charged a price the shop
never saved. The live inputs must not be reachable from this path at all.

An empty library is the honest exception, and must stay one: the order is priced
from live inputs because there is nothing else, and its `rateSetId` is empty.

### G4 — Older quotes name no slot, and the rule would reprice or freeze them

Every quote saved before this change has `rateSetId: ""`. Two readings, and one of
them is wrong:

- treat an empty id as "cost at live rates" — this reprices old work the moment
  anyone edits a rate, which is the exact bug the snapshot work removed
- stamp them onto the newest slot on first load — this rewrites what an old order
  is recorded as costing

Neither. The rule for a quote with no slot is:

- its **lines keep their recorded `costSnapshot`**, and nothing re-costs them
- the toolbar reads `Not chosen — priced before rate slots`, and points at the
  Customers tab if the shop wants one moved
- a capture is filled only where a line has none, from the newest slot at that
  moment, and marked `estimated` as that path already does

So "no slot" is a real, visible, permanent state — not a prompt to guess. Old
orders are never silently repriced or silently frozen onto a slot they never had.

### G5 — A quote whose slot was removed

`G1` and `G2` can both leave a quote pointing at nothing. The rule already stated
holds, and is repeated here because it is now reachable two ways rather than
hypothetically:

- the toolbar reads `Not chosen` and says the basis was removed
- the lines keep their captures; nothing reprices
- the quote can be pointed at another slot deliberately, which is the only way its
  cost moves

### G6 — Two devices saving the same slot

Already decided (incoming replaces stored, per id), but the *consequence* needs
saying: if device A renames a slot while device B overwrites its figures, the later
save wins both fields, because a slot is one record. There is no per-field merge,
by design — this is the same collision `docs/deferred-edit-conflicts.md` documents.
What the design guarantees is one entry per id, never two claiming to be the slot.

The practical mitigation is the presence of a warning, not a merge: the overwrite
confirm names how many orders and products a change affects, so a collision is at
least visible in the dialog someone is looking at.

### G7 — `state.version` and a slot with no product half

A slot saved before this change has `inputs` and no `products`. It must load
without inventing product figures: `productsWithRateSet` treats a missing
`products` half as "change no product", and the dialog labels such a slot
`rates only` so a reader knows why a load moved fewer figures than expected.

No `state.version` bump: every field added here is optional and absent is defined.

### G8 — Which slot a brand-new quote takes when the library is stale on this device

`newQuote()` reads `state.rateSets`, which a device only refreshes on a pull. A
device that has been open across another machine's save can stamp a new quote with
a slot that is no longer the newest. That is acceptable — the quote names a real
slot and says so — but it must not be silent: the toolbar's tooltip shows when the
slot was saved (`rateSetAt`), so a two-hour-old basis is visible.

### G9 — What happens to a draft when its slot is deleted or overwritten by another device

A pull is skipped while a draft is open (`pullIsSafe`), so the draft survives. What
it does not survive is a *save*: overwriting a slot that another device deleted
re-appends it with its old id, which is the `slotId` names nothing branch. That is
the right answer — the person asked to write those figures to that slot — but the
spec states it so the re-appearance is not mistaken for a bug.

### G10 — `pricePerKg` is stored in a slot, is stale, and can become the rate

`rateSetInputs` copies `state.inputs` wholesale and then overwrites `filaments`
and `printers`. That leaves `pricePerKg` in the slot as whatever the live shop last
had — an *alias* for `spoolPerGram(filaments[0]) * 1000` that nothing keeps in
step. Measured: a slot holding a spool at ₱800 also carries `pricePerKg: 5000`
from an unrelated moment.

Normally it is ignored, because `materialPerGram` prefers the filaments list. It
stops being ignored in exactly one case:

```
empty-filament slot.pricePerKg: 5000
empty-filament slot.filaments:  [ { id: "pla", spoolPrice: 5000, netGrams: 1000 } ]
materialPerGram of that slot:   5.000000   ← the stale figure became the rate
```

`filamentsFromInputs` falls back to `defaultPlaFilament(src.pricePerKg)` when the
list is empty, so a slot with an empty filaments array prices PLA from a number
that was never deliberately saved.

Fix: `rateSetInputs` **drops `pricePerKg`** and keeps only `filaments` and
`printers` as the source of truth. A slot's PLA price is its spool's spool price,
always. The live value stays derived, which `syncFilamentLibrary` already does.

### G11 — The fingerprint cannot see a slot's name

`rateSetFingerprint(inputs)` is built from inputs only. That is right for the "same
rates again" check, but the spec leans on it for something it cannot do: telling a
renamed slot from its own previous version, or deciding whether two *different*
ids with identical figures should collapse.

Decision: **two slots with the same figures but different names are two slots.** A
shop that wants one should delete the other (`G1`). The name identifies a slot in
the library; it is not part of what costs a piece, and keeping the two facts
separate is what stops "same rates" quietly meaning "same row".

So `mergeRateSets` dedupes on `id` first, and on `name + fingerprint` only to stop
two devices that each created a *new* slot with the same name and figures from
showing two rows.

### G12 — The bar did not say which slot was loaded

Once a slot was loaded the bar went silent, so editing it opened a draft with no
indication that saving would overwrite *that* slot rather than make a new one.

**Closed by the flow, not by a wording change.** The header always names the open
slot and its button says `Update Dec2026`, so there is no moment where "what will
this save" is ambiguous. The open slot id lives in `currentRateSetId`, held per
device, cleared when that slot is deleted.

The `Editing Dec2026 · PLA spool price changed.` line suggested here survives as
the header's expansion of `● unsaved changes`.

### G13 — The 60-slot cap is now wrong arithmetic for the size it implies

`G2` fixes what the cap may delete, but not whether 60 is the right number now that
a slot carries every product. At the measured ~6 KB a slot, 60 slots is ~363 KB,
and `RATE_SET_LIMIT` is a single constant shared by `upsertRateSet` and
`mergeRateSets`.

Left as 60, deliberately, with the eviction rule from `G2` as the safeguard. The
number to revisit is not "how many slots" but "how much of the record a library may
take" — and that is a measurement to take once real data has accumulated, not a
guess to make now.

### G14 — Where do pending edits actually live? The flow does not say, and this is the crux

`edits_live: on_update` is a promise about the shared record — the tabs must not
write to it before `Update`. But `save()` writes `JSON.stringify(state)` and pushes
it, so as long as the edited figures sit in `state.inputs` and `state.products`, a
keystroke still reaches every device.

**Keeping them in `state.inputs` and relying on `Update` does not work**, and it is
worth recording why, because it is the obvious first idea:

- `mergeSharedInputs` only preserves a stored key that the incoming payload
  **omits**. An incoming `kwh` of 25 deliberately replaces a stored 16 — that is
  what it is for. Measured: a write carrying pending edits leaves `state.inputs
  .kwh` at 25, not 16
- so any write that happens while edits are pending publishes them, including a
  write from an unrelated edit elsewhere on the app

`state.current` is the working precedent: `writeState` deletes it before writing
(`lib/state.ts`), so a quote draft never travels. That mechanism is the one to reuse.

So the model needs **two copies**, stated explicitly:

| Copy | Where | When it moves |
|---|---|---|
| the **open slot**, being edited | a device-local draft, **stripped by `writeState`** the way `current` is | this device only, until `Update` |
| the **stored slot** in `state.rateSets` | shared record | on `Update` |

And the three tabs must show the edited copy, not `state.inputs`. That is the
largest change in this design and it needs to be said plainly: the Calculator,
Materials and Products views read whichever copy the tabs are bound to, and the
suggested price on a product card is computed from that copy too.

**Decision: a `state.rateDraft` holding `{ slotId, inputs, products }`, stripped by
`writeState` alongside `current`.** The tabs render from it whenever it is present.
`Update` copies its halves over the stored slot in `state.rateSets` and clears it;
`Revert` clears it and re-reads the slot.

Naming it as its own key rather than overloading `state.inputs` is the whole point:
one key is shared and one is local, and a later reader must be able to tell which is
which without tracing the pull and push paths.

### G15 — A pull while edits are pending

`G14`'s draft has to survive a background pull without being clobbered, and without
the pull's own figures being mistaken for the draft.

`pullIsSafe` already refuses a pull while a quote draft is dirty or `rateIsDirty()`.
The draft presence becomes that flag, with the same effect: **no pull while
`state.rateDraft` exists.**

But there is a new case the old model did not have: another device `Update`s the
slot this one has open. The rule:

- the draft **wins on screen**: it is what this person is working on
- the header says so — `Dec2026 changed on another device` — and `Revert` discards
  the draft to take the stored version
- `Update` writes the draft over it, which is the same last-write-wins collision
  `G6` documents for a slot, now visible in the header rather than silent

Without this the person would be typing into figures another device replaced, with
nothing on screen to say so.

### G16 — The quotation's `Rates` picker and the header's slot are the same control

The spec says they are "the same idea" and never says which. They cannot both exist
as independent selectors: a quote naming slot B while the header says slot A is a
screen where the two `Rates` labels disagree.

Decided: **the quotation toolbar's picker is the header's.** Choosing a slot there
does both jobs at once, because they are one act — the shop decides "these are the
rates" and that is what the order costs at.

The existing confirm stays, because the quote's recorded cost *is* about to move,
and it already names the slot. What changes is that the same click also opens the
slot for editing, which is what the header promises.

If that proves confusing in use, the fallback is the opposite: the quote picker only
sets the basis and does not open the slot, and the two controls stay separate. That
is a UI decision to settle when it is built, and it is recorded here as one rather
than left ambiguous.

### G17 — `View` shows stored figures, but the row beside it shows pending ones

`View` on the slot that is *open* shows the stored figures (`G14`), which will not
match the Electricity field visible behind the sheet. That is correct and needs
saying, or it reads as a bug:

- the sheet's heading says `Dec2026 · saved 30 Nov 2026, 1:48 PM` and, when this
  slot has edits pending, adds `· edits on this device are not saved yet`
- the row in the picker shows the same marker, so a person can tell which slot is
  mid-edit from the list

### G18 — `Update` when the stored slot is gone

`G9` covered this for overwrite. Under the flow it is reachable a second way: the
open slot is deleted on another device, then this one presses `Update`. The
`slotId` names nothing branch re-appends the slot with its id, which is right — the
person asked to write those figures there — but the header should say what happened
rather than let the slot reappear unexplained: the toast reads
`Updated Dec2026 · saved again as a new slot`.

### G19 — The public order form must not read pending edits

Already stated in `G3` (price from the newest slot). It gains a sharper reason:
with `G14`, the edited copy is device-local, so a server-side public order cannot
see it even by accident. The rule becomes checkable: `public-order.mjs` receives
`shopState` with no edited copy in it, so `buildLines` reading `shopState.inputs`
is reading the *last updated* figures — which is only correct if `Update` is what
writes `state.inputs`.

That is the coupling to watch: if `G14` ever leaves pending edits in
`state.inputs`, a customer orders at them. A test asserts the public order sees the
stored slot's figures while a device has edits pending.

### G20 — Discarding a slot edit does not restore a deleted spool

`Revert` restores both halves through `productsWithRateSet` and
`inputsWithRateSet`, and both **only grow**. So a spool deleted on the Materials tab
during a pending edit is not brought back by `Revert` — the spool row itself lives
in `state.inputs.filaments`, which the edited copy is a *view* of.

Under `G14` this is settled by the edited copy being the whole of `inputs`, not a
diff: `Revert` copies the stored slot's figures back onto it, and a spool the stored
slot does not name is left alone — the same rule `inputsWithRateSet` already
states. So a spool deleted mid-edit stays deleted after Revert, and the spec says so
rather than implying a full undo.

To get it back, the person uses the Materials tab, where the removal always was a
library decision. Making `Revert` resurrect it would delete the palette that a
removal was asked to leave behind.

### Deleting a product in one slot does not delete it in another

The question this answers: an item is in both `Dec2026` and `Nov2026`; deleting it
on the Products tab must not remove it from `Nov2026`.

**It does not, and here is why** — the delete path is worth reading, because the
reason matters more than the answer:

```8469:8474:webapp/index.html
          state.products = state.products.filter(function (x) { return x.id !== id; });
          delete ui.open[id];
          /* Name the id so the server treats this as a real deletion rather than
             a page that simply never heard of the product. */
          rememberDeletedProduct(id);
          save(); render();
```

A delete removes the product from `state.products` and adds a tombstone. It never
touches `state.rateSets`. Measured: after a delete save, both slots still hold the
row.

So a slot keeps describing a product the shop no longer has, which is exactly what
`G21`'s display label exists for: the slot can still say *which* product it was.

### The trap this hides: the tombstone is permanent

`deletedProductIds` is forever (`AGENTS.md`), and `mergeProducts` refuses a
tombstoned id **on every later write**. So:

| Action | Result |
|---|---|
| delete the product | both slots keep the row |
| open `Nov2026` and apply it | the row is skipped — the product cannot come back |
| save a **new** product reusing that id | refused by the server, silently |

So "deleting in one slot does not delete in another" is true of the slot's
*description*, and false of the *product*. A slot is a record of what a piece cost,
not a backup of the catalogue, and no amount of slot state can resurrect a deleted
product. That is the same rule `productsWithRateSet` already states ("a load does
not resurrect a deleted product"); this section records the reason so it is not
mistaken for a bug when someone tries it.

### What deleting from a slot actually means

The phrase is ambiguous and worth separating, because the model has three different
deletions:

| "Delete" | What it removes | Other slots affected |
|---|---|---|
| the **product**, on the Products tab | it from the live catalogue, forever | none — they keep their rows |
| a **slot**, in the card or dialog | the whole slot | none |
| a **row inside a slot** | — **not offered** | — |

The third is deliberately absent. A slot's product rows are a record of what things
cost at that moment, and removing one from a single slot would produce a slot that
describes a shop where that product had no price — a state that never existed. If a
product should cost nothing, that is a product edit and it shows in every slot
(`G21`'s neighbour). If the whole basis is wrong, delete the slot.

So there is no per-row delete, and the answer to "can I drop item #1 from Dec2026
only" is: not as a row. Change its figures, or delete the product (which affects the
catalogue and no slot), or delete the slot.

## Products are part of a rate

The Calculator's own tips say so: "Labor is a cost on each product, per piece or
for the batch." A slot that restores electricity and spool prices but not the
labor basis would restore a suggested price that never existed.

So a slot grows a second half, keyed by product id:

```
slot.products = [
  { id, label,                               // display only — see G21
    laborCost, laborBasis, design, hardware, finishing, packaging,
    otherCosts: [ { id, amount } ],          // name is not a rate — see below
    batchQuantity, successfulQuantity,
    materials: [ { id, materialId, grams, basis } ],
    parts:     [ { id, minutes, basis } ] },  // assemblyMin is schedule, not price
  ...
]
```

`label` is the product's name **for reading**, used only when the live product can
no longer be found. It is never applied, never fingerprinted, never merged — which
is why a rename still shows through every slot.

`otherCosts` is included, with its **amounts** but not its names. Measured
against `pieceCost`, an other line is live money, not decoration:

| change | cost |
|---|---|
| base product | ₱58.05 |
| the one other line removed | ₱48.05 |
| its amount 10 → 25 | ₱73.05 |
| a second line of ₱7 added | ₱65.05 |

Removing a line moves the cost, so the list has to be replaced rather than
merged by id: a slot missing a line is a slot where that line did not exist.

Names are dropped from the copy because `otherCostLines` sums `amount` and never
reads `name`, so a name in a slot would be bytes that decide nothing. Storing
them would also need `productsWithRateSet` to rename live lines, and a rate load
should not rename the shop's rows. Measured: 148 bytes per slot, 8.9 KB at 60
slots, for something no figure reads.

The cost of leaving them out is stated plainly: a slot stores each line as
`{ id, amount }` with no name, so a line loaded from a slot into a product that
does not already have that id appears in the breakdown as an unnamed line with
the right money. Renaming it afterwards is a Products-tab edit, and the slot keeps
the amount.

### Renaming a product propagates on `Update`, like every other change

`edits_live: on_update` applies to renames too. A rename is an edit to the product,
so it sits in the draft with everything else and reaches other slots when the person
presses `Update Dec2026` — not before.

The request was explicit about this, and it is the right call: a rename that
propagated instantly would be one field in the three tabs behaving differently from
every other, and a mis-typed name would reach every slot and every quote's printed
breakdown before anyone could see it was wrong. `Revert` also has to be able to undo
a rename, which is only possible if the rename is pending in the first place.

So `name` is **in the draft** (`state.rateDraft`) and, by the rule in *What starts an
edit*, therefore **in `rateInputKey()`**:

| Action | Before `Update` | After `Update Dec2026` |
|---|---|---|
| rename `Katinko … Curve` | header shows `● unsaved changes`; every slot still shows the old name | every slot shows the new name |
| edit its labour | pending | written |
| add an `Other` line | pending | written to `Dec2026` only |
| add a whole product | pending | appears in `Dec2026` only |

Two things stay true, and only the last two rows differ from "everything
propagates":

- **a rename reaches every slot at once on `Update`**, because no slot stores a
  name — the rows are matched by `id`, and the name lives on the product
- **adding a row or a product reaches only the slot being updated**, because
  nothing copies one slot's rows into another: `productsWithRateSet` applies a slot
  to the **live** product list and never writes between slots

That is the "do not add new items or arrays" rule, and it needs no special case — it
is what the model already does. A rename is a property of the product, so every slot
sees it; a new row is a property of one slot's description, so only that slot has it.

This corrects an earlier reading of this spec, which had renames showing through
immediately. That would have contradicted `on_update` for the one field that is most
visible on a buyer's quotation.

### G21 — A renamed product is fine, but a *deleted* one has no name left

The construction above has one hole, and it is in the View sheet rather than in any
figure.

A slot stores `id`s. `productRateSet` labels its rows by looking the id up in the
live list. If the shop has since **deleted** that product, there is nothing to look
up, and the sheet can only print the id:

```
Products   6 · labour, grams and minutes
  p9b391abbaf7d409b    labour ₱22.00/pc · 0.87 g · 22.5 min
```

Measured: a slot whose product is gone labels its row with the raw id. That is
worse than unhelpful — it is the one row in the sheet most likely to matter,
because a deleted product is exactly the line whose cost comes from the quoted
production text (`deletedProductLineCost`).

Fix: the slot stores a **display label** for each product, refreshed on `Update`:

- `products[]` gains `label` — the product's name as it stood when the slot was
  last updated
- the label is used **only** for display in the View sheet, and **only** when the
  live product cannot be found
- it is never applied to a live product, never compared in the fingerprint, and
  never merged between slots

A slot's label therefore goes stale the moment a rename is typed and until `Update`
is pressed — which is correct, and the same as every other figure in the slot. It is
a record of what the slot said, not a live lookup.

That is the same shape as `costSnapshot.basis`: a frozen label for reading, kept out
of every calculation. The cost is bounded — six product names is roughly 120 bytes
per slot, so ~7 KB at 60 slots, against the 3,658 the figures already take.

A row inside a product (`materials[]`, `parts[]`) is left without a label. A missing
requirement row already has no figure of its own to explain, and a slot's product
`label` plus its grams is enough to read the row.

### G21 — A renamed product is fine, but a *deleted* one has no name left

The construction above has one hole, and it is in the View sheet rather than in any
figure.

A slot stores `id`s. `productRateSet` labels its rows by looking the id up in the
live list. If the shop has since **deleted** that product, there is nothing to look
up, and the sheet can only print the id:

```
Products   6 · labour, grams and minutes
  p9b391abbaf7d409b    labour ₱22.00/pc · 0.87 g · 22.5 min
```

Measured: a slot whose product is gone labels its row with the raw id. That is
worse than unhelpful — it is the one row in the sheet most likely to matter,
because a deleted product is exactly the line whose cost comes from the quoted
production text (`deletedProductLineCost`).

Fix: the slot stores a **display label** for each product, refreshed on `Update`:

- `products[]` gains `label` — the product's name as it stood when the slot was
  last updated
- the label is used **only** for display in the View sheet, and **only** when the
  live product cannot be found
- it is never applied to a live product, never compared in the fingerprint, and
  never merged between slots

A slot's label therefore goes stale the moment a rename is typed and until `Update`
is pressed — which is correct, and the same as every other figure in the slot. It is
a record of what the slot said, not a live lookup.

That is the same shape as `costSnapshot.basis`: a frozen label for reading, kept out
of every calculation. The cost is bounded — six product names is roughly 120 bytes
per slot, so ~7 KB at 60 slots, against the 3,658 the figures already take.

A row inside a product (`materials[]`, `parts[]`) is left without a label. A missing
requirement row already has no figure of its own to explain, and a slot's product
`label` plus its grams is enough to read the row.

### What a slot does not carry

These are the product's definition, not its rates, and applying a slot must never
touch them:

- every part's name and label
- `isPrintText`, colour palettes, `showInOrderForm`, `roundPrice`
- `packaging`'s wrap description, if one is added later

Two things sit nearby and are easy to confuse with this list, so they are separated:

**A product's `name` is not carried, but it is *pending*.** It is part of the draft
(`state.rateDraft`) and therefore in `rateInputKey()`, so a rename marks unsaved
changes and reaches every slot at `Update` — see *Renaming a product propagates on
`Update`*. That is a draft rule, not a stored field: no slot's own figures contain a
name for a live product.

**A display `label` is carried, and it is never applied.** `G21` stores the name a
slot last saw, used only to label a row whose product has since been deleted. It is
read-only, out of the fingerprint, and never written onto a product.

So the rule for this list is: nothing here is applied to a live product by opening
or updating a slot. A name travels the other way — from the product, through the
draft, to every slot's display.

### Matching a slot's products to the live ones

By `id`. A product the slot names has its costing fields set on the live product.
A product the slot does not name is **left at its current figures** — it did not
exist when the slot was saved, and inventing figures for it would be worse than
leaving it alone. A product in the slot that the live list no longer has is
skipped: the shop deleted it, and a load does not resurrect a product.

### Size

Measured on the copy's 6 products: 3,658 bytes per slot for the product half,
against 2,393 for `inputs`. At the 60-slot cap that is ~363 KB added to a record
that already reaches ~2.2 MB at 1000 orders. See `G13` for why the cap stays at 60.

## Non-goals

- No per-field history for slots. A slot holds one set of figures; `Update`
  replaces them.
- No change to what a saved quote's **recorded** cost is. `costSnapshot` and
  `recostQuoteAtSet` are untouched; this only changes how the library is edited,
  and an order still moves only when someone points it at another slot.
- No undo stack. `Update` replaces the slot's figures, and there is no way back to
  the previous version of that slot.
- A slot does not carry what defines a product — names, labels, print-text
  flags, palettes, `showInOrderForm`, `roundPrice` — so applying one never renames
  or reshapes a product. The single exception is a display-only `label` kept for a
  product that no longer exists (`G21`); it is read, never applied. See *What a
  slot does not carry*.
- No change to `state.version`, and no migration. `rateSets` keeps its shape; a
  set with no `products` half is a slot saved before this change, and opens with
  its rates only.
- No per-tab slots. One slot spans the three tabs by design; see *Why one slot,
  not one per tab*.

## Model changes (`lib/shop-model.mjs`)

### `upsertRateSet` gains an explicit slot

Today it matches on fingerprint, which is right for "save these rates" and wrong
for "overwrite this slot". It gains an optional `slotId` and the product half:

```js
upsertRateSet(rateSets, inputs, name, slotId, products)
```

| Call | Behaviour |
|---|---|
| `slotId` empty | today's behaviour: match identical figures, else append |
| `slotId` names an existing set | **replace that set's `inputs` and `products`** (and `name` when one is given), keep its `id` and move `at` to now |
| `slotId` names nothing | append a new set with `slotId` as its id, so an offline overwrite keeps the identity the page intended |

`at` moves to now on overwrite: the set's figures changed, and a date that
stayed put would claim the old figures. `name` is left alone when the caller
passes `""`, because an overwrite should not silently drop a name the shop chose.

The "same rates again" check compares **both halves**. Two saves with the same
electricity but different labour are different slots; today's fingerprint would
call them the same and quietly keep the first.

### `rateSetProducts(products)` — the product half of a slot

The inverse of `rateSetInputs`, extracting only the costing fields listed under
*Products are part of a rate*. It drops names, flags, and palettes, normalises
each figure with the same readers `pieceCost` uses, and keys rows by id so two
saves order them the same way. `rateSetFingerprint` extends to include it.

Two rules, because they decide what "the same rates" means:

- a product **absent** from the list is not comparable by name or index, only by
  id, so a slot saved before a product existed does not read as a change
- `otherCosts` is compared and stored **without** names, so renaming a line does
  not make a slot look different

### `productsWithRateSet(products, slotProducts)` — loading one back

Per product id:

| Case | Result |
|---|---|
| product in both | its costing fields are replaced by the slot's |
| product only live | left at its current figures |
| product only in the slot | skipped; a load does not resurrect a deleted product |

Within a product, `materials` and `parts` are matched by row id. A row the slot
names takes the slot's figures; a row only live keeps its own; a row only in the
slot is skipped, for the same reason a whole product is.

**Applying never deletes a row from the live product.** A requirement or part the
slot does not carry is left alone, not removed. That is different from `otherCosts`
below, and the difference is deliberate: an "other" line is a price the shop chose,
so a slot missing it means it was not being charged; a material requirement is a
fact about how the piece is built, and a slot predating it says nothing about
whether it exists.

**`otherCosts` is the exception: the slot's list replaces the live one.** It is
not matched row by row:

| Live | Slot | After a load |
|---|---|---|
| line "Cabochon glass" ₱36 | same id, ₱25 | ₱25 |
| line "Cabochon glass" ₱36 | absent | **gone** |
| — | a line the live product has no row for | added, with the slot's amount and an empty name |

Row-by-row matching cannot express "this line was deleted", and deletion is a
real change to what a piece costs. A slot is a complete statement about a
product's other costs, so loading it has to be able to say a line is not there.

The row is identified by id when the ids match, so a load does not churn the
Products tab's DOM; a slot line whose id is unknown is appended with that id, and
its name is left empty because the slot does not store names.

Name, labels, flags, palettes and `roundPrice` on the live product are untouched,
always.

### `rateSetDigest(slot)` — what a slot holds, as data

The View sheet must show exactly what the slot stores, and the tests must be able
to assert it without a browser. So the rendering is separated from the reading:

```js
export function rateSetDigest(slot)
// -> {
//   name, at,
//   calculator: { kwh, wastePct, failurePct, targetMarginPct, taxPct,
//                 platformFeePct, platformFixedFee, promoPct, wholesaleDiscountPct },
//   printers:  [ { name, watts, purchasePrice, lifeHours, maintPerHour } ],
//   materials: [ { name, spoolPrice, netGrams, perGram } ],
//   products:  [ { name, laborCost, laborBasis, grams, minutes, otherTotal } ],
//   productsRecorded: true | false
// }
```

Three rules, and each closes a way the sheet could mislead:

- **every spool and every product**, in the same order the tabs show them. The
  sheet collapses past a stated count; the digest never truncates, so a test can
  prove nothing was dropped
- **`productsRecorded: false`** for a slot with no `products` half (`G7`), so the
  sheet can say "not recorded in this slot" instead of showing an empty list that
  reads as "no products"
- **it reads, never writes.** It takes the slot as an argument and copies out of
  it; it never calls `state`, so there is nothing it could mutate

`perGram` is computed through the same reader `pieceCost` uses
(`spoolPerGram`), so the figure on the sheet and the figure a price uses cannot
disagree.

### `mergeRateSets` keeps one entry per id
The merge builds its list by id first, then by figures:

1. each id appears **once**; a later entry with an id already seen **replaces**
   that entry rather than being added beside it
2. an entry whose `name + fingerprint` already appeared is skipped, so two
   devices that each saved the same figures under the same name still yield one
   row
3. an entry that is not a valid set (no `inputs`, not an object) never displaces a
   valid stored one

Incoming replaces stored for a repeated id, because the incoming copy is what this
save is trying to write and a stored-wins rule is precisely why an overwrite would
come back as the old figures on the next pull. From a *stale* page that means
last-write-wins on a slot's figures — the same collision
`docs/deferred-edit-conflicts.md` already describes for every other scalar, and
not something this spec closes. What it guarantees is the state the copy is in
today being impossible: two entries, one id.

### Reading a slot back

`findRateSetFor` is already the right function and needs no change: it answers
"which slot, if any, matches what is on screen". It gains its first caller.

A slot's stored `inputs` are a copy of `rateSetInputs`, which strips colours from
spools and keeps only `id, name, spoolPrice, netGrams`. Loading one back must not
lose anything the Materials tab owns, so it **applies figures and removes
nothing**:

- every spool the slot names has its `spoolPrice` and `netGrams` set, keeping the
  live row's `colors`
- a spool the slot names that the library no longer has is added, with no palette
- a spool the library has that the slot does not name is **left alone**, at its
  current price
- printers follow the same rule

Removing spools would be the obvious reading of "load these rates", and it is
wrong here: a spool's colours live inside its own row, so dropping it to match a
slot would delete a palette as a side effect of restoring a price. Material and
printer libraries only ever grow for the same reason
(`mergeSharedFilaments`, `mergeSharedPrinters`).

The consequence is stated plainly rather than hidden: a loaded slot is the
slot's figures plus whatever spools exist beyond it. Saving that back as an
overwrite is therefore a real edit, which is what the person asked for by loading
and then overwriting.

That merging is a model function, not a render one, so it can be tested without a
browser and the client stays a caller:

```js
export function inputsWithRateSet(inputs, slotInputs)  // → new inputs
```

It is the inverse of `rateSetInputs` and lives beside it.

## Client changes (`webapp/index.html`)

### The slot dialog replaces the prompt

A second dialog joins `openConfirm`: `openSlotPicker({ trigger, mode, onPick })`.
It lists every saved slot newest first, each row carrying:

- the name (`rateSetLabel`, so an unnamed slot still reads as its figures)
- the figures that matter: electricity, the first spool's cost per 100 g
- when it was saved (`shortDate`)
- how many saved orders are recorded at that slot
- a marker on the slot currently open

plus **Cancel**. Every row carries two actions: `View` and `Open` — and, in the
manage view, `Rename` and `Delete`. There is no `Overwrite` here: overloading a
slot is `Update`, pressed in the header, never a choice inside a picker.

The picker exists to choose *which slot to open*, so it does one thing. Replacing a
slot's figures is done by opening it and pressing `Update`.

It is built as a sibling of `#confirmOverlay` with the same focus trap, Escape
and backdrop-click behaviour, because `modalInit` already holds that logic in one
place and a second copy would drift. `Open` on a different slot while edits are
pending goes through the one guard, not a dialog of its own.

It is built as a sibling of `#confirmOverlay` with the same focus trap, Escape
and backdrop-click behaviour, because `modalInit` already holds that logic in one
place and a second copy would drift. Its only destructive act is `Delete`, which
goes through `openConfirm` naming the slots's orders (`G1`).

### What starts an edit — one rule, not a list

Enumerating fields is how a field gets forgotten, and a forgotten field is a wrong
price. So the definition is written once and used in three places:

**A change counts as an edit exactly when it changes `rateInputKey()`.**

That single key must be:

- what marks the header's `● unsaved changes` (stored slot vs open copy)
- what a slot stores (`rateSetInputs` + `rateSetProducts`)
- what `Revert` restores

If those three are the same function, "we forgot to mark this edit" and "we forgot
to save this field" become impossible: a field either enters the key and is
tracked end to end, or does not enter the key and cannot be a rate.

The practical consequence is that the marking is **derived, not wired per
control**. Every entry point — Calculator fields, spool fields, printer fields,
product fields, the Remove buttons, the Add buttons — goes through the same
`save()` path, and the header compares the resulting key against the stored slot
instead of each handler deciding whether it "counts".

That replaces a list that was already wrong in this spec: I had excluded removing
a material or part row, and a removal deletes grams or minutes, which moves the
piece cost. Under the key rule it is covered without anyone remembering it.

Which changes are in the key, from the audit above:

| Change | In the key | Marks unsaved |
|---|---|---|
| any Calculator scalar that feeds a cost | yes | yes |
| a printer's watts, price, life, maintenance | yes | yes |
| a spool's price or net grams | yes | yes |
| a product's labour, design, hardware, finishing, packaging, other amounts, batch | yes | yes |
| a product's grams, material, minutes, printer | yes | yes |
| **removing** a material or part row from a product | yes — the row is gone | yes |
| **removing** a spool or printer from the library | yes — products re-point | yes |
| **adding** a row that starts at zero grams or minutes | yes, but the cost has not moved | **no**, until a figure is typed |
| a product's **name** | **yes** — it must be pending so `Update` propagates it (see *Renaming a product propagates on `Update`*) | yes |
| `isPrintText`, palettes, `showInOrderForm`, `roundPrice` | no | no |
| `assemblyMin` | no — no price reads it | no |
| `capacityHoursPerDay`, `productionSoonDays` | no | no |

The "adding a row at zero" line is the only subtle one, and it falls out of the
rule rather than being an exception: a zero gram or a zero-peso row does not change
any product's cost, so the key does not move. Type a figure and it does.

### Tests that enforce the rule instead of the list

Two model tests hold the line, and they are worth more than any enumeration:

- **in**: for each field in a slot's shape, changing it changes `rateSetFingerprint`
- **out**: for each field not in it, changing it leaves `rateSetFingerprint` and
  every product's computed cost unchanged

The second test is the one that catches a *later* addition. If someone adds a
price field to a product and does not add it to the slot, the "out" test still
passes (the fingerprint ignores it) — so it cannot catch omission by itself.
The pair that does is a fixture listing **every field `pieceCost` reads**, asserted
against the slot's shape: add a field to `pieceCost` without adding it to the
slot, and that assertion fails.

The fixture is built the same way this spec's inventory was: a proxy around a
product that records every property `pieceCost` reads. A test that derives the list
from the code cannot drift from the code.

```js
/* Reads the product through a proxy and returns the property paths pieceCost
   touched, as sorted strings. The slot's shape is asserted against this. */
function propertiesReadByPieceCost(product, rates) { ... }

test("a slot holds every product field the cost reads", () => {
  const read = propertiesReadByPieceCost(FIXTURE_PRODUCT, FIXTURE_RATES);
  const inSlot = Object.keys(productRateSetShape(FIXTURE_PRODUCT));
  assert.deepEqual(read.filter((k) => !IGNORABLE.has(k)).sort(), inSlot.sort());
});
```

Two model tests hold the line, and they are worth more than any enumeration:

- **in**: for each field in a slot's shape, changing it changes `rateSetFingerprint`
- **out**: for each field not in it, changing it leaves `rateSetFingerprint` and
  every product's computed cost unchanged

The second test is the one that catches a *later* addition. If someone adds a
price field to a product and does not add it to the slot, the "out" test still
passes (the fingerprint ignores it) — so it cannot catch omission by itself.
The pair that does is a fixture listing **every field `pieceCost` reads**, asserted
against the slot's shape: add a field to `pieceCost` without adding it to the
slot, and that assertion fails.

### The header — what replaced the draft bar

The bar's job moves into a header above the Calculator, Materials and Products
panels, showing the open slot and the two exits:

```
Rates:  [ Dec2026 ▾ ]        Open…   New rate slot
        ● unsaved changes    [ Revert ]   [ Update Dec2026 ]
```

- **the name is always visible**, because the three tabs are always showing a slot
  (`first_run` guarantees one exists). This is what made `G12` necessary before and
  removes it now.
- **`unsaved changes`** appears when the open slot's figures differ from what is
  stored, using the same comparison `rateInputKey` already performs.
- **`Update <name>`** writes the edits into that slot. It is disabled when nothing
  has changed, so it cannot be pressed to mean nothing.
- **`Revert`** re-reads the slot from the store. It is the old Discard, and it
  cannot lose anything that was `Update`d.

`rateDirtySummary` keeps its value: it names what changed, and it is what
`unsaved changes` expands to on focus. It compares the stored slot against the
open copy, field by field — including products, naming up to two and counting the
rest, because "Labor changed" does not say which of six products.

**Nothing is written until `Update`.** Unlike the old draft bar, this is now true of
the figures themselves, not only of the library entry. The measured behaviour that
made the old section necessary — a keystroke moving the server revision 6884 → 6885
with a draft open — stops being true, because a keystroke writes to the device's
copy of the open slot rather than to `state`.

That is the whole reason `edits_live: on_update` was chosen, and it is the one
place this flow is stricter than the rest of the app, where every field saves on
each keystroke. A rate is shared by every quote costing at it, so it is not an
ordinary field.

### What "nothing is written" now means

Under the old model this section existed to admit a limit: a rate edit wrote to the
server on every keystroke, so Cancel could not undo it. That has changed.

| Thing | When it lands |
|---|---|
| the open slot's edited figures | **only on `Update`** — they live on this device before that |
| the slot every other device sees | **only on `Update`** |
| any quote costing at that slot | **only on `Update`** |
| cost captured onto older orders | on `Update`, never on `Revert` |

So `Revert` is now a complete undo of everything since the last `Update`, and the
measured 6884 → 6885 revision bump no longer happens on a keystroke.

That is a stronger promise than this spec could make before, and it is only
possible because the tabs hold a named slot rather than an ambient live state.

**`Update` still captures costs deliberately.** `snapshotQuoteCosts` fills in the
cost of orders saved before costs were recorded, using the rates in force before the
update. Those figures must be captured while the old rates are still known, and
`Update` is the moment the shop says "these are the rates now". An `Update` that
touches no rate at all captures nothing, because the pre- and post-update figures
are the same.

Saving an updated slot never moves a quote onto it: `snapshotQuoteCosts` fills
gaps and never writes `rateSetId`. Pointing a quote at a slot is a separate act in
that quote's toolbar, behind its own confirm.

That is the difference between "the shop's rates moved" and "this order moved".
The first is bookkeeping; the second is a claim about a sale.

`Revert` does not un-capture a cost either. A capture made by an earlier `Update`
belongs to the orders it was made for; reverting the slot returns the figures, not
the history.

### Walking a slot across tabs — the scenario this is for

The shape the shop actually works in: change electricity on the Calculator, then
go to Materials and change a spool price, then to Products and change a labor
figure and add an other cost — all before pressing `Update` once.

Under this flow that needs nothing special:

- **a tab change never asks.** Every tab is a view of the same open slot, so
  moving between them is moving between parts of one thing.
- the open slot's edits accumulate across tabs, and the header's
  `● unsaved changes` is what says so, on whichever tab you are on.
- one `Update` writes all three tabs' edits at once.

| Step | Tab | Action | Then |
|---|---|---|---|
| 1 | Calculator | kWh changed | header shows unsaved changes |
| 2 | Materials | PLA price changed | still unsaved, both changes pending |
| 3 | Products | labour changed, other line priced | still unsaved, all three pending |
| 4 | any | **Update Dec2026** | all three written together |

That is exactly the "one save covers all three tabs" the shop asked for, and it
needs no merge between steps because the open slot always holds the whole picture.

If the person instead goes 1 → 3 → 2, the answer is the same — the order the tabs
are visited changes nothing, because there is one open slot and one `Update`.

There is also the original walk with a slot already in place: open Dec2026, change
figures on all three tabs, press `Update Dec2026`. Same shape, one fewer step.

### The Saved rates card

A card at the top of the Calculator tab (`#panel-calculator`, beside the existing
`#rateStrip`), listing every slot with `View`, `Open`, `Rename` and `Delete` on
each, and marking the one that is open. It is the place a person looks to answer
"what rates have we saved", so an empty box is never shown — `first_run`
guarantees at least one slot exists.

`Open` behaviour:

- the slot becomes the open slot, and the three tabs show its figures
- if the current slot has edits pending, `Open` goes through the one guard
  (`Update` / `Discard changes` / `Stay`), because opening another slot would
  abandon them
- the toast names what happened: `Opened Dec2026`

### Viewing a slot without opening it

A save-slot screen lets you read a slot before committing to it, and ours must
too, because **Open is not a safe way to look**: it replaces what the three tabs
show. Without a viewer, "check what's in Dec2026" would mean opening it and then
reopening the one you were on, which is a worse answer than not looking.

`View` is a third action on each row, beside `Open` and the manage actions, in both
the dialog and the card. It opens a read-only sheet with everything the slot holds,
grouped by the tab that wrote it.

```
Dec2026 · saved 30 Nov 2026, 1:48 PM
17 saved orders cost at these rates

Calculator
  Electricity         ₱16.00/kWh        Waste / purge      5%
  Failure / reprint   5%               Target margin      70%
  Percentage tax      3%               Platform fee       0% + ₱0
  Promo               0%
  Printers            1 · A1 · 350 W · ₱30,000 · 5,000 h · ₱2/h

Materials                              spool        cost / 100 g
  PLA                                  ₱900         ₱90.00
  PLA+                                 ₱700         ₱70.00
  … and 6 more

Products                               6 · labour, grams and minutes
  Katinko 3g Hinge Type Case - Curve   labour ₱18.00/pc · 16 g · 65 min
  Pop Grip                             labour ₱17.20/pc · 8 g · 40 min
  … and 4 more

                    [ Open this slot ]      [ Close ]
```

Rules:

- **read-only.** No field is an input. Editing happens in the tabs after opening
  the slot, which is what keeps one path for changing figures.
- **the whole slot, not a summary.** A dialog row and a card row show three
  figures, and a slot can be badly wrong about product 4 while looking identical.
  The sheet is where "what's in it" is actually answerable, so it lists every
  spool and every product, collapsing only past a count it states.
- **each group names its tab**, so a reader learns where to go to change it.
- **`Open this slot` is the only action**, and it does exactly what the row's
  `Open` does, including the one confirm when edits are pending. Close writes
  nothing.
- **an older slot with no `products` half** (`G7`) shows that group as
  `Products — not recorded in this slot`, rather than an empty list that reads as
  "no products".

`Compare` is deliberately not built. It answers "which is newer", which the dates
already answer, and a side-by-side of two six-product slots is a screen nobody
reads. If it is asked for later, this sheet is what it would grow from.

### Guards that name the slots

`guardRateDraft` shrinks to one question, asked in three places instead of a whole
save/discard protocol:

**"You have unsaved changes to Dec2026. Update them, discard them, or stay?"**

| Trigger | Why it asks |
|---|---|
| `Open…` a different slot | opening another slot would abandon the edits |
| `New rate slot` | same |
| `beforeunload` | leaving the page would abandon them |

Three answers: `Update Dec2026` / `Discard changes` / `Stay`. It is one dialog and
one function, and it no longer has to explain what "saving rates" means — the
header already named the slot.

Tab switching never asks (see *Walking a slot across tabs*), and `Reset to
defaults` is gone as a separate action: it became the **shop defaults** branch of
`New rate slot`, so producing those figures no longer bypasses the library.

### `Update` is the ordinary save, so there is no overwrite confirm

The old model needed a confirm for overloading a slot, because overloading was
destructive: it replaced a stored basis that saved orders were costed at.

Under this flow, `Update Dec2026` is the *intended* way to change Dec2026 — the
same act as `Update quote` on a saved quotation. There is nothing to warn about,
because the slot being written is the one on screen and it says so in the header.

What is still worth saying, once, at the point of Update, is what changed. So
`Update` reports rather than asks:

- `Updated Dec2026 · 3 rate fields and 2 products` as the toast
- and if any saved order costs at that slot, one line naming how many, because
  those orders' *future* recalculations will use the new figures even though their
  recorded costs do not move

The distinction that keeps this safe: an order's **recorded** cost never changes
on `Update`. Only what it would cost *now* moves. That is already guaranteed by
`costSnapshot`, so no dialog is needed to protect it.

### `rateInputKey` becomes the slot comparison

The baseline is no longer a device-local snapshot of the shop — it is **the stored
slot**. So `rateInputKey()` compares the open slot's edited figures against that
slot's stored figures, over `{ inputs, products }`, and its answer drives:

- whether the header says `● unsaved changes`
- whether `Update` and `Revert` are enabled
- whether opening another slot has to ask

The products half is the costing fields only, in the same normalised form the slot
stores, so renaming a product does not report a change.

`Revert` restores both halves from the stored slot, through the same
`productsWithRateSet` the `Open` path uses — one function, so Revert and Open
cannot come to disagree about what "these figures" means. It then re-renders the
Products tab, because a reverted labor figure is visible there.

## Tests

Model (`tests/shop-model.test.mjs`):

1. an overwrite replaces the figures of the named slot and keeps its id
2. an overwrite moves `at` forward
3. an overwrite with no name keeps the slot's existing name
4. an overwrite with a name renames the slot in the same entry
5. an overwrite naming an unknown id appends a set carrying that id
6. saving without a slot id still appends, and still dedupes identical figures
7. `mergeRateSets` keeps one entry per id
8. `mergeRateSets` still keeps one entry per name + identical figures
9. a rename survives a merge (the failing case measured above)
10. an overwrite survives a merge, with the new figures rather than the old
11. an invalid incoming entry does not displace a valid stored one
12. `rateSetUsage` counts only saved orders, and only those at that slot
13. `inputsWithRateSet` applies the slot's spool prices and leaves an unnamed
    spool at its current price, rather than deleting it
14. `inputsWithRateSet` keeps the palette on a spool it names

Products in a slot:

15. `rateSetProducts` keeps the costing fields and drops name, flags and palettes
16. `rateSetProducts` drops an other line's name but keeps its amount
17. two saves with the same electricity but different labour make two slots
18. a product-only change makes a different fingerprint

Loading products back:

19. `productsWithRateSet` restores labour, grams, minutes, and each other amount
20. it leaves a product the slot does not name at its current figures
21. it does not resurrect a product the shop deleted
22. it leaves a live product's name, `isPrintText`, palette and `roundPrice`
    alone, including when the slot's copy holds different values
23. a part the slot does not name keeps its own minutes
24. an other line the slot does not carry is gone after a load — the list is
    replaced, not merged, because removing a line moves the cost (measured:
    ₱58.05 → ₱48.05)
25. an other line the slot carries that the product does not have is added, with
    the slot's amount and no name
26. loading a slot twice in a row changes nothing the second time

The reported scenario, end to end, as model tests:

27. a slot saved with kWh 17, then loaded, has every product's own figures
    unchanged (saving rates does not alter a product)
28. overwriting a slot with a new spool price keeps one entry and the old
    labour figures for every product
29. overwriting a slot after a new other line is given a cost stores that amount,
    and loading it back restores the line's money
30. an overwrite from a later state replaces the whole description: a figure
    changed in an earlier step is what the slot ends up holding

A quote costs at its slot:

31. `ratesForQuote` returns the named slot's rates, not the live inputs
32. an unsaved live rate change leaves that quote's cost figures identical
33. a new quote is stamped with the newest slot's id, and the picker selects it
34. with no slots in the library, a new quote names none and costs at live rates
35. a quote naming a removed slot costs at its recorded captures, and does not
    silently fall back to the live rates
36. `snapshotQuoteCosts` does not write `rateSetId` onto any quote
37. Recalculate costs on a quote re-costs at the quote's own slot, so pressing it
    after a rate edit leaves the figure unchanged
38. pointing a quote at a different slot does move its recorded cost, and keeps
    the previous figure in history

The gaps, each one a test rather than a promise:

39. a deleted slot stays deleted after a save from a page that still holds it
    (`deletedRateSetIds` is server-owned `G1`)
40. a slot named by a saved quote is not evicted when the cap is reached (`G2`)
41. when the cap is reached and every slot is referenced, the save is refused and
    the library is unchanged (`G2`)
42. a public order is priced from the newest slot, not from live inputs (`G3`)
43. a public order in an empty library is priced from live inputs and names no
    slot (`G3`)
44. an old quote with `rateSetId: ""` keeps its captured cost after a live rate
    change, and is not stamped onto a slot (`G4`)
45. `rateSetInputs` drops `pricePerKg`, and a slot with an empty filaments list
    still prices PLA from its own spool rather than a stale alias (`G10`)
46. two slots with the same figures under different names stay two rows (`G11`)
47. a slot with no `products` half loads without touching any product (`G7`)

Viewing a slot:

48. `rateSetDigest(slot)` returns the figures grouped by tab, and every spool and
    product the slot holds rather than a truncated list
49. the digest of a slot with no `products` half reports the group as not
    recorded, rather than an empty list
50. viewing a slot leaves live `inputs`, every product, and `rateSets` unchanged —
    asserted by deep-equality on all three, because "read-only" is a claim
51. viewing a slot with edits pending changes neither them nor the header, so
    looking can never be mistaken for opening

The flow:

52. a first run with an empty library creates one slot from the current figures,
    opens it, and names it `Rates <date>`
53. opening a slot with no edits pending does not ask anything
54. opening a different slot with edits pending asks, and `Stay` leaves both the
    open slot and its edits untouched
55. `Update` writes the edits into the open slot and clears the unsaved marker
56. `Revert` restores both halves from the stored slot and leaves the library
    otherwise unchanged
57. `New rate slot` starting from shop defaults produces the same figures
    `DEFAULTS` gives, and does not modify the slot it was copied from
58. `New rate slot` starting from a copy carries the open slot's figures, and the
    two slots are independent afterwards
59. editing the open slot does not change the stored slot, any other slot, or any
    quote's cost, until `Update`
60. `writeState` strips `rateDraft` the way it strips `current`, so a write while
    edits are pending stores no draft (`G14`)
61. a write carrying a pending `rateDraft` leaves `state.inputs` at the stored
    figures — the measured trap in `G14`: an incoming `kwh` replaces a stored one,
    so a draft in `state.inputs` would publish itself
62. a pending draft survives a pull, and the header reports that the stored slot
    changed underneath it (`G15`)
63. `Revert` clears the draft, so the tabs show the stored figures again (`G14`)
64. `Update` moves the draft into `state.rateSets` and clears it, in that order, so
    there is no moment where both hold different figures (`G14`)
65. a public order built while a device holds a draft sees the stored slot's
    figures, never the draft's (`G19`)
66. choosing a slot in the quotation toolbar opens that slot, so the header and the
    quote name the same slot (`G16`)
67. `rateSetDigest` on the open slot with a draft reports the **stored** figures and
    marks that edits are pending (`G17`)
68. `Update` on a slot deleted elsewhere re-appends it under its own id and says
    so (`G18`)

Renaming and labels:

69. a rename is pending: after typing one, `rateInputKey` differs from the stored
    slot, and no slot's `label` has changed yet
70. `Update` writes the rename, after which every slot reports the new name —
    asserted on two slots at once, because the request was that a rename reaches
    the others
71. `Revert` after a rename restores the old name, which is only possible because
    the rename was pending rather than applied
72. a slot applied to the live list never adds a product or a row the slot holds
    that the live list does not
73. `productsWithRateSet` never writes a `label` onto a live product
74. `label` is excluded from `rateSetFingerprint`, so a rename is not a rate change
75. a slot whose product was deleted shows the product's stored `label`, not its id
76. a slot saved before this change, with no `label`, falls back to the id rather
    than showing nothing

Deleting a product:

77. deleting a product on the Products tab leaves every slot's product row intact,
    and leaves `rateSets` byte-identical apart from a save that does not touch it
78. applying a slot that names a deleted product skips that row and does not bring
    the product back
79. a product re-created with a tombstoned id is refused, so a slot cannot be used
    to resurrect one
80. applying a slot never removes a `materials` or `parts` row from a live product
81. there is no per-row delete on a slot: `upsertRateSet` never produces a slot with
    a product's rows stripped by an apply

Client behaviour worth a browser test (`e2e/`), because this is the reported bug
and the flow it is replaced by:

82. changing a spool price and pressing nothing leaves the stored slot unchanged —
    read it back from the server and compare
83. pressing `Update Dec2026` writes the figure, and the header's unsaved marker
    clears
84. changing a rate on the Calculator, moving to Materials for a spool price and
    to Products for a labour figure, then pressing `Update` once, writes all three
85. a tab change never asks anything, whatever is pending
86. `View` shows a slot's figures and leaves the open slot, the header and the
    Materials table exactly as they were
87. renaming a product on the Products tab marks unsaved changes, and `View`ing two
    slots still shows the old name in both until `Update` is pressed — then both
    show the new name
88. pressing `Revert` after a rename puts the old name back

Test 82 is the one that replaces the regression guard this spec started with: it
asserts the promise directly against the server, rather than inferring it from the
library's count.

## Verification

Beyond `npm test`, by hand on `npm run pg:dev`:

- the reported sequence: change the PLA price, press nothing, reload the page, and
  confirm the slot still holds the old price — the first time this has been true
- change it again, press `Update Dec2026`, reload, and confirm the new price
- press `Revert` mid-edit and confirm the figures go back and the header marker
  clears
- change a rate on the Calculator, a spool price on Materials, and a labour figure
  on Products, then press `Update` once and confirm all three are stored
- `New rate slot` from shop defaults, and again from a copy of Dec2026, and
  confirm the two starting points differ and neither disturbed Dec2026
- open a saved quote on Dec2026, change the spool price, and confirm the quote's
  figures do not move until `Update`, then move by what the change implies
- `View` a slot with edits pending and confirm the sheet shows the **stored**
  figures, not the pending ones, and that nothing on the tabs changed
- delete the newest slot and confirm the app opens the next newest rather than
  showing nothing
- enter edits, then use a second browser tab to save something unrelated (a quote,
  a product name), and confirm the first tab's stored slot is still the old figures
  and its draft is intact — this is the `G14` trap checked end to end
- enter edits, `Update` in a second tab, and confirm the first tab reports that the
  slot changed underneath it rather than silently keeping stale stored figures
- confirm a public order placed while a draft is pending is priced at the stored
  figures, not the draft's
- rename a product and confirm the header marks unsaved changes, then `Update` and
  confirm the new name appears in `View` for **every** slot
- rename a product, press `Revert`, and confirm the old name is back on the Products
  tab and in every slot
- delete a product, then `View` a slot that holds it and confirm the row still
  shows the product's name rather than a raw id
- delete a product, then `View` both `Dec2026` and `Nov2026` and confirm **both**
  still list it — the delete removes it from the catalogue, not from any slot
- try to re-add a product with the deleted id and confirm the server refuses it,
  so a slot cannot be used to bring it back
- press Recalculate costs on that quote and confirm the figure does not change,
  because it recosted at the quote's own slot
- press New quote and confirm the toolbar reads `Rates: Dec2026` selected, not
  `Not chosen`
- `View` a slot from the card, confirm the sheet lists every spool and product,
  then `Close` and confirm the Calculator's electricity field, the Materials table
  and every product are exactly as they were before
- `View` a slot with edits pending and confirm the sheet shows the stored
  figures, that the header still says `unsaved changes`, and that no dialog
  appeared
