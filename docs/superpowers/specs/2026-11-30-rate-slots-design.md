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

- edit a rate on the Calculator **or** the Materials tab and it becomes a draft
- **Save to slot** writes the draft into a slot, new or existing
- **Load** puts a slot's rates back on screen, so a slot can be edited and
  overwritten
- **Cancel** at any point writes nothing at all
- a slot's name and figures can be changed without the library ending up with
  two entries that claim to be the same thing

## Non-goals

- No per-field history for slots. A slot holds one set of figures; overwrite
  replaces them.
- No change to what a quote costs. `recostQuoteAtSet` and the line
  `costSnapshot` are untouched; this only changes how the library is edited.
- No undo stack. Overwrite keeps the previous figures in the confirm dialog's
  wording ("PLA ₱800 → ₱900"), not in storage.
- No change to `state.version`, and no migration. `rateSets` keeps its shape.

## Model changes (`lib/shop-model.mjs`)

### `upsertRateSet` gains an explicit slot

Today it matches on fingerprint, which is right for "save these rates" and wrong
for "overwrite this slot". It gains an optional `slotId`:

```js
upsertRateSet(rateSets, inputs, name, slotId)
```

| Call | Behaviour |
|---|---|
| `slotId` empty | today's behaviour: match identical figures, else append |
| `slotId` names an existing set | **replace that set's `inputs`** (and `name` when one is given), keep its `id` and move `at` to now |
| `slotId` names nothing | append a new set with `slotId` as its id, so an offline overwrite keeps the identity the page intended |

`at` moves to now on overwrite: the set's figures changed, and a date that
stayed put would claim the old figures. `name` is left alone when the caller
passes `""`, because an overwrite should not silently drop a name the shop chose.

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

### The draft bar

`Save rates` becomes `Save to slot…` and opens the dialog. `Discard changes`
stays. `rateDraftBarText` keeps its wording.

**Cancel now means cancel.** Closing the dialog, pressing Escape, or clicking the
backdrop leaves the draft exactly as it was and writes nothing. This is the
defect being fixed, so it is stated as a rule rather than left to the widget: no
code path in the slot dialog calls `rateCommit` or `addRateSet` unless a slot was
specifically chosen.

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

Overwriting a slot whose id is referenced by a saved order is destructive to
history, so it asks first:

| Situation | Dialog |
|---|---|
| no saved order at that slot | `Overwrite <name>?` · body names the figures that change · no warn line |
| N saved orders at that slot | same, plus `N saved orders are recorded at these rates. Their recorded costs do not change, but the old figures will not be recoverable from this slot.` |

The order count is `rateSetUsage(quotes, slotId)`, a small model function so the
number is testable rather than counted in a render pass.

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

Client behaviour worth a browser test (`e2e/`), because it is the reported bug:

15. editing a spool price, pressing Save to slot…, and cancelling writes nothing:
    the live rates keep the edit, the library keeps its count, and the draft bar
    stays up

That test is the regression guard for the defect: it fails against the current
code (measured: library 3 → 4) and passes once the dialog owns the commit.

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
