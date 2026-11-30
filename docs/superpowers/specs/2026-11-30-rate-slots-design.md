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

One list of named rate slots that behaves like saved games:

- edit a rate on the Calculator, the Materials tab, **or a product's costing
  fields** and it becomes a draft
- **Save to slot** writes the draft into a slot, new or existing
- **Load** puts a slot's rates back on screen, so a slot can be edited and
  overwritten
- **View** reads a slot without touching anything, so checking one does not mean
  loading it
- **Cancel** at any point writes nothing at all
- a slot's name and figures can be changed without the library ending up with
  two entries that claim to be the same thing
- a slot also carries what each product costs to make, so the suggested selling
  price it restores is the one it saved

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

That is the whole rule, and it is deliberately absolute. An unsaved rate edit
cannot reach a quote — not the displayed figure, not a capture, not a
recalculation. The only way a quote's cost moves is by pointing it at a different
slot, or by editing the slot it names and then pointing it back.

### Why one slot, not one per tab

Three slots — a rates slot, a materials slot, a products slot — was considered and
rejected, because a price is only meaningful against all of them at once:

- a piece's cost needs kWh **and** the spool price **and** labor **and** grams
- loading kWh from one slot with labor from another describes a shop that never
  existed, and the screen would look entirely normal while doing it
- the three-tab walk already treats a slot as one thing: the same Dec2026 is
  overwritten three times

A slot is a moment in the shop's price history. Splitting it by tab would make a
figure nobody can trace back to a day.

### What the live tabs are for

They are the working copy. Their figures are the slot as last saved, plus whatever
has been typed since. They price **new** quotes and nothing else.

Two consequences, stated because both are behaviour changes:

- the live figures and the loaded slot can differ, and that is normal — the draft
  bar is what says so
- a quote whose slot is named never shows a "today" figure taken from the live
  tabs. Where the old line mark said `Cost ₱77.00 when made · today ₱42.00`, the
  comparison is now against **today's rates in the quote's own slot**, or omitted
  when the quote and its slot agree

`lineCostMarkText` and the recovered-figure path both call `compute(state.inputs)`
today (`webapp/index.html`). Both must take the quote's slot instead — one
function, `ratesForQuote(quote)`, so no cost figure on the Quotation tab can read
the live tabs by accident.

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

### G12 — The draft bar does not say which slot is loaded

Once a slot is loaded the bar goes silent, so editing it opens a draft with no
indication that saving will overwrite *that* slot rather than make a new one. That
is the difference between "save these rates somewhere" and "save into the one I am
editing", and it is exactly what your three-step walk needs to be obvious.

Fix: the bar names the loaded slot — `Editing Dec2026 · PLA spool price changed.` —
and the dialog opens with that row highlighted. The loaded slot is tracked in
`currentRateSetId`, held per device like the draft itself, cleared when that slot is
deleted, and left alone by Discard.

### G13 — The 60-slot cap is now wrong arithmetic for the size it implies

`G2` fixes what the cap may delete, but not whether 60 is the right number now that
a slot carries every product. At the measured ~6 KB a slot, 60 slots is ~363 KB,
and `RATE_SET_LIMIT` is a single constant shared by `upsertRateSet` and
`mergeRateSets`.

Left as 60, deliberately, with the eviction rule from `G2` as the safeguard. The
number to revisit is not "how many slots" but "how much of the record a library may
take" — and that is a measurement to take once real data has accumulated, not a
guess to make now.

## Products are part of a rate

The Calculator's own tips say so: "Labor is a cost on each product, per piece or
for the batch." A slot that restores electricity and spool prices but not the
labor basis would restore a suggested price that never existed.

So a slot grows a second half, keyed by product id:

```
slot.products = [
  { id, laborCost, laborBasis, design, hardware, finishing, packaging,
    otherCosts: [ { id, amount } ],          // name is not a rate — see below
    batchQuantity, successfulQuantity,
    materials: [ { id, materialId, grams, basis } ],
    parts:     [ { id, minutes, basis } ] },  // assemblyMin is schedule, not price
  ...
]
```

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

### What a slot does not carry

These are the product's definition, not its rates, and a load must not touch them:

- `name`, `label`, and every part's name
- `isPrintText`, colour palettes, `showInOrderForm`, `roundPrice`
- `packaging`'s wrap description, if one is added later

A slot that stored a product's name would rename products on overwrite. The rule
is stated as a list rather than "everything else" so a later field is a decision
someone makes, not a silent inclusion.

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

- No per-field history for slots. A slot holds one set of figures; overwrite
  replaces them.
- No change to what a quote costs. `recostQuoteAtSet` and the line
  `costSnapshot` are untouched; this only changes how the library is edited.
- No undo stack. Overwrite keeps the previous figures in the confirm dialog's
  wording ("PLA ₱800 → ₱900"), not in storage.
- A slot does not carry what defines a product — names, labels, print-text
  flags, palettes, `showInOrderForm`, `roundPrice` — so loading one never renames
  or reshapes a product. See *What a slot does not carry*.
- No change to `state.version`, and no migration. `rateSets` keeps its shape; a
  set with no `products` half is a slot saved before this change, and loads its
  rates only.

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

plus a **Save as new slot** row at the top and **Cancel**. Every row carries
three actions: `View`, `Load`, `Overwrite` — so looking, applying and replacing
are three distinct acts rather than one button that has to mean all of them.

`mode: "save"` (from the draft bar) leads with `Overwrite` and offers `View`.
`mode: "load"` (from the card) leads with `Load` and offers `View`.
`Overwrite` always goes through the confirm below, whatever row it came from.

It is built as a sibling of `#confirmOverlay` with the same focus trap, Escape
and backdrop-click behaviour, because `modalInit` already holds that logic in one
place and a second copy would drift. It does not type a phrase to confirm; the
only destructive act inside it (overwrite) goes through `openConfirm` with the
order count named.

### What starts a draft — one rule, not a list

Enumerating fields is how a field gets forgotten, and a forgotten field is a wrong
price. So the definition is written once and used in three places:

**A change starts a draft exactly when it changes `rateInputKey()`.**

That single key is already in the spec, and it must be:

- what marks a draft (`RATE_BASE !== rateInputKey()`)
- what a slot stores (`rateSetInputs` + `rateSetProducts`)
- what Discard restores

If those three are the same function, "we forgot to mark this edit" and "we forgot
to save this field" become impossible: a field either enters the key and is
tracked end to end, or does not enter the key and cannot be a rate.

The practical consequence is that the marking is **derived, not wired per
control**. Every entry point — Calculator fields, spool fields, printer fields,
product fields, the Remove buttons, the Add buttons — goes through the same
`save()` path, and `rateMarkEdited()` compares the new key against `RATE_BASE`
instead of being called by hand from each handler.

That replaces a list that was already wrong in this spec: I had excluded removing
a material or part row, and a removal deletes grams or minutes, which moves the
piece cost. Under the key rule it is covered without anyone remembering it.

Which changes are in the key, from the audit above:

| Change | In the key | Draft |
|---|---|---|
| any Calculator scalar that feeds a cost | yes | yes |
| a printer's watts, price, life, maintenance | yes | yes |
| a spool's price or net grams | yes | yes |
| a product's labour, design, hardware, finishing, packaging, other amounts, batch | yes | yes |
| a product's grams, material, minutes, printer | yes | yes |
| **removing** a material or part row from a product | yes — the row is gone | yes |
| **removing** a spool or printer from the library | yes — products re-point | yes |
| **adding** a row that starts at zero grams or minutes | yes, but the cost has not moved | **no**, until a figure is typed |
| renaming anything, `isPrintText`, palettes, `showInOrderForm`, `roundPrice` | no | no |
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

### The draft bar

`Save rates` becomes `Save to slot…` and opens the dialog. `Discard changes`
stays. `rateDraftBarText` keeps its wording except that its summary can name a
product: `Labor on Pop Grip changed. …`, using the product's name, because "Labor
changed" does not say which of six products.

`rateDirtySummary` gains the same treatment for product figures. It compares the
`products` snapshot in `RATE_BASE` against the live list, field by field, and
names up to two products plus a count:
`Labor on Pop Grip, grams on Switch Clicker, and 2 more products changed.`

**Cancel now means cancel.** Closing the dialog, pressing Escape, or clicking the
backdrop leaves the draft exactly as it was and writes nothing. This is the
defect being fixed, so it is stated as a rule rather than left to the widget: no
code path in the slot dialog calls `rateCommit` or `addRateSet` unless a slot was
specifically chosen.

### What "nothing is written" does and does not cover

It cannot cover the live rates, and it does not pretend to. A rate edit calls
`save()` on every keystroke, so by the time the bar is up the new figures are
already the shop's figures on every device. Measured: changing the PLA spool
price from 900 to 950 moved the server revision 6884 → 6885 with the draft still
open. Cancelling the slot dialog cannot undo that, and offering a button that
implied it could would be a lie.

So the rule is stated in terms of what the button owns:

| Thing | When it lands | Cancel's effect |
|---|---|---|
| the live rates | on each keystroke, before the dialog | unchanged — cancel does not revert them |
| the saved slot | only when a slot is chosen | **nothing is written** |
| cost captured onto older orders | when a slot is chosen | **nothing is captured** |

The third row is a decision, not a side effect. `snapshotQuoteCosts` fills in the
cost of orders saved before costs were recorded, using the rates in force before
the edit. Those figures must be captured while the old rates are still known, so
"after a slot is chosen" is the last moment that works — but it is still the
right moment, because a capture is history the shop asked for by keeping the
slot, and an abandoned draft should not quietly rewrite 72 orders.

**Saving a slot never moves a quote onto it.** `rateCommit` today calls
`snapshotQuoteCosts` over `state.quotes`, which can change what a saved order is
recorded as having cost. Under *A quote costs at the slot it names*, a save is an
edit to the library, and pointing a quote at a slot is a separate, deliberate act
in that quote's toolbar.

So `snapshotQuoteCosts` keeps its one job: filling the gaps on orders that have no
capture of their own, which is what `estimated` marks. It must not touch a line
that already has a capture, and it must not write `rateSetId` onto any quote. An
order's basis changes only from its own toolbar, which is already behind a confirm.

That is the difference between "the shop's rates moved" and "this order moved".
The first is bookkeeping; the second is a claim about a sale.

Discard keeps its current meaning and scope: it puts the pre-edit rates back.
It does not delete a slot, and it does not un-capture a cost.

### Walking a slot across tabs — the scenario this is for

The shape the shop actually works in: change electricity on the Calculator, save
a slot, then go to Materials and save that same slot again with a new spool price,
then to Products and save it a third time with new labor and a new other cost.

Today that is impossible, because `guardRateDraft` asks before a tab change
(`webapp/index.html`, the `[data-tab-btn]` handler). Every move from Materials to
Products would force a decision about the draft.

The bar is that a draft is not a property of a tab. It is one set of pending
figures, and the tabs are places to change different parts of it. So:

- **a tab change no longer asks.** The draft survives it, and the bar travels
  with it, because the bar already sits outside every panel.
- the guards that remain are the ones that would genuinely lose work: leaving the
  app (`beforeunload`), and **Reset to defaults**. Those keep `guardRateDraft`.
- `rateDraftBarText` names what is pending across all three, so a person returning
  to the Calculator sees `Materials changed, and Labor on Katinko 3g Hinge Type
  Case - Curve.` rather than only the last tab's edits.

That makes the three-step save one draft with one exit:

| Step | Tab | Action | Slot after |
|---|---|---|---|
| 1 | Calculator | kWh changed → Save to slot… → **New slot** "Dec2026" | kWh 17, every product's figures as they were |
| 2 | Materials | PLA price changed → Save to slot… → **Overwrite** Dec2026 | + the new spool price, labour figures carried through untouched |
| 3 | Products | labour changed, other line priced → Save to slot… → **Overwrite** Dec2026 | + the labour and the other amount |

Each overwrite replaces the slot's whole description, so step 2's slot keeps the
product figures step 1 stored — an overwrite *is* the whole state, taken at the
moment it is saved. Nothing has to be merged between steps because the live shop
already holds all three changes.

If the person instead goes 1 → 3 → 2, the answer is the same: whichever tab they
are on when they save, the slot records what the shop currently costs. That is
the simplest rule that matches "save these rates", and it avoids a slot that
remembers a figure the shop no longer shows.

### The Saved rates card

A card at the top of the Calculator tab (`#panel-calculator`, beside the existing
`#rateStrip`), listing the same rows with `View`, `Load` and `Rename` / `Delete`
on each. It is the place a person looks to answer "what rates have we saved", so an
empty library says so rather than rendering an empty box.

`Load` behaviour:

- if there is no draft open, load and open a draft immediately, and say so in the
  bar: `Loaded Rates 30 Nov 2026. Change a figure, then Save to slot… to keep it.`
- if a draft is already open, `Load` goes through `openConfirm` first, because it
  would throw away the edits in the draft. The same three-way choice
  `guardRateDraft` offers (Save / Put back old rates / Stay) is the right one, so
  `guardRateDraft` is reused rather than a fourth dialog invented.

### Viewing a slot without loading it

A save-slot screen lets you read a slot before committing to it, and ours must
too, because **Load is not a safe way to look**: it overwrites the working copy in
all three tabs and opens a draft. Without a viewer, "check what's in Dec2026" would
mean loading it and then discarding, which is a worse answer than not looking.

`View` is a third action on each row, beside `Load` and `Overwrite`, in both the
dialog and the card. It opens a read-only sheet with everything the slot holds,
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

                    [ Load this slot ]      [ Close ]
```

Rules:

- **read-only.** No field is an input. Editing happens in the tabs after a Load,
  which is what keeps one path for changing figures and one place that decides
  whether a draft is open.
- **the whole slot, not a summary.** A dialog row and a card row show three
  figures, and a slot can be badly wrong about product 4 while looking identical.
  The sheet is where "what's in it" is actually answerable, so it lists every
  spool and every product, collapsing only past a count it states.
- **each group names its tab**, so a reader learns where to go to change it.
- **`Load this slot` is the only action**, and it does exactly what the row's Load
  does, guard included. Close writes nothing.
- **an older slot with no `products` half** (`G7`) shows that group as
  `Products — not recorded in this slot`, rather than an empty list that reads as
  "no products".

`Compare` is deliberately not built. It answers "which is newer", which the dates
already answer, and a side-by-side of two six-product slots is a screen nobody
reads. If it is asked for later, this sheet is what it would grow from.

### Guards that name the slots

`guardRateDraft` currently offers Save / Put back / Stay. Its Save becomes **Save
to slot…**: it opens the slot dialog and runs `onLeave` only once a slot was
chosen. Backing out of the dialog returns the person to the guard's decision
rather than dropping them somewhere unexpected.

It is reached from two places only: **Reset to defaults**, and `beforeunload`.
Tab switching no longer asks (see *Walking a slot across tabs*), so the tab rail's
click and arrow-key handlers drop their `guardRateDraft` call and call `setTab`
directly. There is still exactly one function that decides what happens to a
draft it is asked about; it is simply no longer asked about moving between tabs.

### The overwrite confirm

Overwriting a slot reverts two things at once — the shop rates and every
product's costing figures — so it asks first and names both counts:

| Situation | Dialog |
|---|---|
| nothing depends on the slot | `Overwrite <name>?` · body lists the figures that change · no warn line |
| N saved orders at that slot | same, plus `N saved orders are recorded at these rates. Their recorded costs do not change, but the old figures will not be recoverable from this slot.` |
| M products' figures would change | same, plus `M products return to the figures this slot saved.` |

The counts are `rateSetUsage(quotes, slotId)` and `rateSetProductChanges(products, slot)`,
both small model functions so the numbers are tested rather than counted in a
render pass. `rateSetProductChanges` compares only the costing fields a slot
carries, so a product whose name was edited is not counted as changed.

### `rateInputKey` has to include products

`RATE_BASE` is the draft's baseline — what Discard returns to and what the draft
is compared against. It is built by `rateInputKey()`, which today returns
`{ inputs }`. If products are part of a rate, the baseline must be `{ inputs,
products }` or:

- Discard would put the spool prices back and leave every product edit standing,
  which is the worst of both
- a product-only edit would never open a draft at all, because the bar is shown
  when `RATE_BASE !== rateInputKey()`

The products half of the key is the costing fields only, in the same normalised
form the slot stores, so a rename does not open a draft.

**`rateDiscard` has to restore both halves.** Today it does
`state.inputs = before` and re-renders. With products in the baseline it must also
put every product's costing fields back, through the same `productsWithRateSet`
the Load path uses — one function, so Discard and Load cannot come to disagree
about what "these figures" means. Then it re-renders the Products tab, because a
reverted labor figure is visible there.

Discard deliberately still does **not** undo the live rates' prior history: it
restores the baseline figures and leaves any slot library entry alone. A slot was
chosen deliberately; unsaving it is the slot dialog's job, not a side effect of
Discard.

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
51. viewing a slot with a draft open changes neither the draft nor the bar, so
    looking can never be mistaken for loading

Client behaviour worth a browser tests (`e2e/`), because it is the reported bug
and the new boundary:

52. editing a spool price, pressing Save to slot…, and cancelling writes nothing:
    the live rates keep the edit, the library keeps its count, and the draft bar
    stays up
53. editing a product's labour cost opens the draft bar; editing its name does not
54. cancelling the slot dialog captures no cost onto a saved order that had none,
    and choosing a slot does — the two paths differ by exactly that write
55. adding an Other line at ₱0 does not open a draft; typing a cost into it does;
    removing a line that had a cost does too
56. the three-tab scenario: change a rate on the Calculator, move to Materials and
    change a spool price, move to Products and change a labor figure, and confirm
    the draft bar is still up at the end and one save writes all three
57. a tab change with a draft open does not ask anything, and the bar is still
    visible on the new tab
58. pressing View on a slot shows its figures and leaves the Calculator's
    electricity field and the Materials table exactly as they were

The first test is the regression guard for the defect: it fails against the
current code (measured: library 3 → 4) and passes once the dialog owns the
commit. The fourth test exists because "writes nothing" is only true if it is
checked; it is the difference between the two ways out of the dialog.

## Verification

Beyond `npm test`, by hand on `npm run pg:dev`:

- the reported sequence, with Cancel, and confirm nothing was written
- Calculator edit → Save to slot… → new slot → appears in the card and the quote
  picker
- Materials edit → Save to slot… → overwrite the slot loaded earlier → the card
  shows one row with the new figures, and the quote picker lists it once
- reload, and confirm the overwritten figures are still the ones on screen (this
  is what `mergeRateSets` gets wrong today)
- Load a slot, confirm the Materials spool palettes are still there
- change a product's labor, press Save to slot…, Load that slot from the card,
  and confirm the labor figure and the suggested selling price are both back
- rename a product and edit its grams, then Load a slot: the grams revert, the
  name stays, and the product card's heading is unchanged
- overwrite a slot and confirm the dialog names both the orders and the products
  it affects, rather than only the orders
- cancel the slot dialog and confirm an order that had no recorded cost still has
  none, then choose a slot and confirm it now has one
- walk the three-step scenario for real: kWh on Calculator → New slot "Dec2026" →
  Materials PLA price → Overwrite → Products labor and a new Other cost →
  Overwrite → reload the page and confirm Dec2026 holds all three, then Load it
  and confirm the figures come back on all three tabs
- open a saved quote on Dec2026, go to Materials and change the spool price
  without saving, and confirm the quote's cost figures do not move while the
  Products tab's suggested price does
- press Recalculate costs on that quote and confirm the figure does not change,
  because it recosted at the quote's own slot
- press New quote and confirm the toolbar reads `Rates: Dec2026` selected, not
  `Not chosen`
- press View on a slot from the card, confirm the sheet lists every spool and
  product, then Close and confirm the Calculator's electricity field, the
  Materials table and every product are exactly as they were before
- press View with a draft open and confirm the draft bar is untouched and no
  confirm dialog appears
