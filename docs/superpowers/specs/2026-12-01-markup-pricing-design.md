# Target markup instead of target margin

Date: 2026-12-01
Status: approved design

## Problem

The Calculator’s **Target margin** field is gross margin on selling price:

```
requiredNet = unitCost / (1 − margin%/100)
price      = (requiredNet + fixedFee) / retained
```

where `retained` still folds promo, tax, and platform fee the way `priceFromUnit`
already does.

Operators often treat the same box as **markup on cost** (`price = cost ×
(1 + %)`). Typing 55 expecting “add 55% to cost” instead forces the price to
cover cost in only 45% of the selling price, so the listed price jumps far more
than the typed delta suggests (e.g. ₱84.97 → ₱189 at 55%, → ₱340 at 75%).

Notion `05 — Pricing, Selling Costs & Quotations` already distinguishes the two
and records that this app uses margin. This change switches the **editable
target** to markup while keeping every existing listed price the same when the
stored percentage is converted once.

## Decision

Use **approach 2**: real markup formula, one editable dial, auto-convert stored
values once via a renamed key.

- **Keep** today’s selling prices for a converted shop (55% margin ↔ ~122.22%
  markup; 75% margin ↔ 300% markup).
- **Replace** the editable Target margin with Target markup.
- **Do not** keep a second editable margin field.
- **Keep** read-only **actual margin** in breakdowns (profit ÷ net sales after
  fees), where that figure already exists — that is a result, not a target.
- **Do not** rewrite saved quote `unitPrice` values; they stay buyer snapshots.

## Formula

In `priceFromUnit` (`lib/shop-model.mjs`):

1. `requiredNet = unitCost × (1 + markup%/100)` when markup% ≥ 0.
2. Unchanged: `(requiredNet + fixedFee) / retained`, with
   `retained = (1 − promo%/100) × (1 − (tax% + fee%)/100)`.
3. Unchanged: promo / platform fee / tax amounts, net, profit, **actualMargin**,
   wholesale path, and product `roundPrice` / selling-price rounding rules.

Identity used for migration and tests (fee/tax/promo/fixed held constant):

```
cost / (1 − margin/100)  =  cost × (1 + markup/100)
markup% = margin% / (100 − margin%) × 100
margin% = markup% / (100 + markup%) × 100
```

Verified on 2026-12-01 against `priceFromUnit` for several cost and fee
combinations: converted markup reproduces the same `priceAtMargin`.

## Storage and one-shot convert

Rename the scalar:

| Before | After |
| --- | --- |
| `inputs.targetMarginPct` | `inputs.targetMarkupPct` |

**Normalize on read** (live Calculator inputs and every `rateSets[].inputs`):

- If `targetMarkupPct` is already present, use it. Do **not** look at a leftover
  `targetMarginPct` for conversion (prevents double-convert).
- Else if `targetMarginPct` is present and `< 100`, set
  `targetMarkupPct = targetMarginPct / (100 − targetMarginPct) × 100` and drop
  the old key from the normalized object.
- Else (missing both): use the new default (below).

`deriveRates` reads `targetMarkupPct` and passes it into `priceFromUnit` as
`markupPct` (call sites stop using `marginPct` for the **target**). Return
objects may still expose `actualMargin` as today’s computed margin.

`rateSetDigest`, View-sheet tiles, fingerprints, tests, and UI field metadata
follow the new key. After convert, a slot that matched live inputs still matches:
both sides convert the same way, so `rateSetFingerprint` stays consistent across
live inputs and that slot.

### Double-convert guard

Applying the margin→markup map twice is destructive (55 → ~122 → nonsense). The
renamed key is the guard: conversion runs only when the old key is present and
the new key is absent. No separate schema version flag is required.

## Defaults and UI

| Surface | Change |
| --- | --- |
| Calculator Pricing card | Label **Target markup**, suffix `%` |
| Field bounds | `min` 0; **max 999** (122 and 300 are valid; 99 is not a ceiling) |
| Default for new empty state | **122** (equivalent to the shop’s current live 55% margin), not 70→233, so a fresh install matches today’s working price level unless the shop changes it |
| Impossible-price warning | `priceImpossible` when `retained ≤ 0` only (tax+fee ≥ 100, or promo leaves nothing). Markup size alone never makes a price impossible. Reword copy that currently says “Target margin … + platform fee …” |
| Thin-take warning | Redefine: `thinTake` when not impossible and `(taxPct + feePct) ≥ 90`. Do not add markup into that sum |
| Rate-set View tile | Show **Markup** with the stored markup % |

## What is not migrated

- Quote `lines[].unitPrice` — unchanged.
- Quote `lines[].costSnapshot` / cost history — unchanged (manufacturing cost, not
  the pricing dial).
- Rate set **ids** and names — unchanged; only the scalar inside `inputs`.
- Notion hub pages — update when the shop accepts this as built; not a code
  blocker for the first implementation.

## Data shape in the verified copy

Measured on `test-data/shop-copy.json` (PGlite seed), not assumed:

- Live `targetMarginPct`: **55**
- Rate sets: **3** (two at 55, one named “Markup Update” at **75**) — not a
  single slot
- Quotes with `rateSetId`: **1** (test quote `KT00001` → Initial Rate)

Auto-convert remains price-safe when **every** old margin scalar (live + all
sets) converts once. Slot count does not change the math; it only means the 75%
set becomes 300% markup and must not be left as a raw “75” under the new key.

## Safety

Safe when:

1. Code and data convert together (deploy that understands `targetMarkupPct`
   before/with the first write that persists the new key).
2. Convert is one-shot via key rename.
3. All rate-set copies convert, not only live inputs.

Not safe when:

- Old code reads a new `targetMarkupPct` of 122 as if it were margin → prices
  explode.
- Convert runs again on an already-markup number mistaken for margin.
- Only live inputs convert and a quote is recosted from an unconverted set (or
  the reverse).

Locked and unlocked quote **selling** prices are unaffected by the dial rename
itself; only **suggested** product prices and any future recost/derive path that
reads the converted rates stay equivalent if conversion is correct.

## Tests (acceptance)

1. `requiredNet` / `priceAtMargin` identity: for representative costs and
   fee/tax/promo/fixed tuples, margin `m` and markup `m/(100−m)×100` produce the
   same listed price under the new formula vs today’s formula.
2. Normalize: `{ targetMarginPct: 55 }` → `{ targetMarkupPct: ≈122.222… }` and no
   old key; already-markup input is unchanged if re-normalized.
3. Normalize refuses double-convert: object that still somehow has both keys
   prefers `targetMarkupPct`.
4. Rate-set digest / fingerprint: converting live inputs and a matching set
   keeps them fingerprint-equal.
5. UI field metadata: markup label, default 122, max allows >99.
6. A product that priced at ₱189 under margin 55 still suggests ₱189 under
   markup ≈122.22 with the same other rates (fixture aligned to that cost).

## Out of scope

- Per-product markup overrides.
- Editable margin alongside markup.
- Rewriting historical quote prices or cost snapshots.
- Changing tax/fee/promo semantics beyond warning copy.
