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
- **Cancel** at any point writes nothing at all
- a slot's name and figures can be changed without the library ending up with
  two entries that claim to be the same thing
- a slot also carries what each product costs to make, so the suggested selling
  price it restores is the one it saved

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
    parts:     [ { id, minutes, assemblyMin, basis } ] },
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
reads `name` — a slot carrying names would be bytes that decide nothing, and it
would rename the shop's lines on a load.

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
that already reaches ~2.2 MB at 1000 orders. The cap stays at 60: this is linear,
bounded, and not the largest thing in the row.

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

Name, labels, flags, palettes and `roundPrice` on the live product are untouched,
always.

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

plus a **Save as new slot** row at the top and **Cancel**.

`mode: "save"` (from the draft bar) offers `Overwrite` on each row.
`mode: "load"` (from the card) offers `Load`.

It is built as a sibling of `#confirmOverlay` with the same focus trap, Escape
and backdrop-click behaviour, because `modalInit` already holds that logic in one
place and a second copy would drift. It does not type a phrase to confirm; the
only destructive act inside it (overwrite) goes through `openConfirm` with the
order count named.

### What starts a draft

Today only the Calculator and Materials fields call `rateMarkEdited()`. With
products in scope, the Products tab has to join them, or a product edit would be
saved silently and "include products" would be true of the slot and false of the
draft.

The boundary is the costing fields listed above, not the whole product. These
call `rateMarkEdited()`:

| Location | Fields |
|---|---|
| Products tab, product card | labor cost and basis, design, hardware, finishing, packaging, any other line's amount, batch and successful quantity |
| Products tab, material row | grams, material, per-piece / this-batch basis |
| Products tab, part row | minutes, assembly minutes, and their basis, printer |

These do not, because a slot does not carry them: name, labels, `isPrintText`,
colour palettes, `showInOrderForm`, `roundPrice`, adding or removing a product,
adding or removing a material or part row.

Adding a row is a deliberate structural edit whose figures default to zero, and a
slot can only describe rows it saved; marking it would open a draft that could
not be saved without inventing figures. Removing a product is likewise a
deletion, not a rate.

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

Discard keeps its current meaning and scope: it puts the pre-edit rates back.
It does not delete a slot, and it does not un-capture a cost.

### The Saved rates card

A card at the top of the Calculator tab (`#panel-calculator`, beside the existing
`#rateStrip`), listing the same rows with `Load` on each. It is the place a
person looks to answer "what rates have we saved", so an empty library says so
rather than rendering an empty box.

`Load` behaviour:

- if there is no draft open, load and open a draft immediately, and say so in the
  bar: `Loaded Rates 30 Nov 2026. Change a figure, then Save to slot… to keep it.`
- if a draft is already open, `Load` goes through `openConfirm` first, because it
  would throw away the edits in the draft. The same three-way choice
  `guardRateDraft` offers (Save / Put back old rates / Stay) is the right one, so
  `guardRateDraft` is reused rather than a fourth dialog invented.

### Guards that name the slots

`guardRateDraft` currently offers Save / Put back / Stay. Its Save becomes **Save
to slot…**: it opens the slot dialog and runs `onLeave` only once a slot was
chosen. Backing out of the dialog returns the person to the guard's decision
rather than dropping them somewhere unexpected.

Tab switching, the tab rail's arrow keys, Reset to defaults and `beforeunload`
all keep going through `guardRateDraft`, so there is still exactly one place that
decides what happens to a draft.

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

Client behaviour worth a browser tests (`e2e/`), because it is the reported bug
and the new boundary:

25. editing a spool price, pressing Save to slot…, and cancelling writes nothing:
    the live rates keep the edit, the library keeps its count, and the draft bar
    stays up
26. editing a product's labour cost opens the draft bar; editing its name does not
27. cancelling the slot dialog captures no cost onto a saved order that had none,
    and choosing a slot does — the two paths differ by exactly that write

That first test is the regression guard for the defect: it fails against the
current code (measured: library 3 → 4) and passes once the dialog owns the
commit. The third test exists because "writes nothing" is only true if it is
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
