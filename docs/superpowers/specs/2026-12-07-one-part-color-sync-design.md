# One-part color picker and the line's stored set

**Status:** implemented 2026-12-07 (`setOnlyPartColor` + the blob's `applySetLineColor`); red-before and red-under-mutation both observed (see Verification). Decision (owner, 2026-12-06): make the one-part picker also update the lone stored colorway set.
**Branch:** `feat/inventory`. Follows the color guard (`b2ae719`), where this was recorded as a known edge.

## The problem

A quote line holds its colors in two places:

- `line.colors`: the plain list. A line on a product with **one** part that can take a color is edited through the one-part picker, which writes only this (`setLineColor`).
- `line.colorways`: stored sets, each `{ id, qty, colors }`. A line from the public order form on a one-part product carries **both**: `colors` and one set (`lib/public-order.mjs`, `colorways: [{ id, qty, colors: colors.slice() }]`).

Who reads which:

| Reader | Reads |
| --- | --- |
| One-part picker, preview chip, `quotationLineColorsSnap` | `line.colors` |
| Production pieces (`lineColorPieces`, `colorwaySetsFor`) | the stored set when there is one, else `line.colors` |
| Save guard (`quoteColorGaps`, one set) | the set |

So on a one-part public-order line, today:

1. **A color changed in the picker never reaches Production.** The board keeps printing the buyer's original color while the quote screen shows the new one.
2. **A color cleared in the picker is not seen by the guard.** The set still holds its color, so an uncolored line saves.
3. **A set with no color can never be fixed with the picker** (the pick lands on `line.colors`, the guard keeps reading the empty set): Save refuses for good. Not reachable from the public form today (it records a set only when every part got a color), but reachable from any older record or hand-edit.

Only lines of this kind are affected. The model's own rule (`removeColorway`) is that a **single** set collapses back onto `line.colors` and `colorways` is dropped, so the public form's "one set plus `colors`" is the odd one out.

## Evidence

- Code reads: `lineColorPieces` (`webapp/index.html`) uses `colorwaySetsFor(line, parts).sets`, which returns stored sets whenever any exist; `setLineColor` (`lib/domain-colorways.mjs`) touches only `line.colors`.
- Red tests, written first and run against today's code:
  - `tests/one-part-color-sync.test.mjs`, 9 tests. Against today's behavior (the plain `setLineColor` standing in) 5 fail on real assertions (set not updated, clear not seen by the guard, set with no color not fixable, shared object, entry kept) and 4 pass: the "leave it alone" cases, which must hold before and after.
  - `e2e/one-part-color-sync.spec.mjs`, 2 tests, built from the real `buildPublicOrder` and written through the state API. On today's code: the picker moves `line.colors` and the set keeps the old color; after "No color" **Update quote** still saves ("Updated KM00020").
- In the e2e copy's seed there is **no** one-part line at all (80 lines checked: all on products with two or more colorable parts, or with no product), so no real-looking data exercised this.

## Decision

`setOnlyPartColor(line, partKey, color, parts)` in `lib/domain-colorways.mjs`:

1. Does what `setLineColor` does.
2. If the product has exactly one colorable part (`parts.length === 1`) and the line holds **exactly one** stored set, applies the same pick to that set (`setColorwayColor`: an empty `color` leaves an entry with empty fields, which `missingPartLabels` already counts as missing). The set's `id` and `qty` are untouched. The set gets its own copy of the color, never the same object.
3. Anything else is the plain write: no stored set (and none is created), two or more parts, or two or more sets.

The blob's `applySetLineColor` calls it with `lineColorParts(line)` instead of `setLineColor`. Nothing else changes: the guard, Production and the readers already agree once the two copies agree.

### Rejected

- **Collapse the lone set onto `line.colors`** (the `removeColorway` invariant). Cleaner, but it deletes the set's id, and Production's piece key contains `wayId`, so every existing completed tick on a public-order one-part line would be orphaned. Too risky for a live shop.
- **Make every reader prefer the set.** Five readers (`quotationLineColorsSnap` two branches, `lineColorModalChosen`, the guard hint, `lineColorPieces`) and a snapshot shape the React peel must tolerate. Larger than the bug.

## Edge cases

| Case | Behavior |
| --- | --- |
| One part, one stored set, pick | Both copies change. |
| One part, one stored set, "No color" | `line.colors` loses the entry; the set's entry is emptied; the guard asks. |
| One part, no stored set | As today. No set is created. |
| Several parts | Plain write only. A set there is edited through its own picker. |
| One part, **two or more** sets | Plain write only; the sets are left alone, because which one a pick means is unknowable. Cannot be made through the UI (a set needs two parts); known limit, no data seen. |
| A set entry for a part the product no longer has | Kept as it was. |
| Completed order | The row's rule is the line's, not the status's: a color pick writes the line wherever the editor allows it, and since 2026-12-13 that includes a closed order (`mergeQuoteRecords` keeps the write's record). Nothing in this design depended on the lock. |
| Production ticks | A changed color changes the piece's key (hex and color name are in it), so a tick on the old color no longer counts for the new one. That is correct (a new color is a new piece to print) and is how a multi-part set already behaves. |
| Out-of-stock color | `resolveLineColor` still refuses it before the write, as now. |

## Not fixed here (open, recorded)

- **Lines already diverged.** A one-part public-order line whose picker color already differs from its set keeps differing until its next pick. How many exist is unknown; it needs a read-only server-side query on the live data, not the page.
- **Does a live public order carry a set at all?** `buildLines` prices from the newest **rate slot's** copy of the inputs, and in the e2e copy that library has no palette, so such an order records no color and no set. Whether the live slot library carries colors decides how common this is. Same read-only check.
- Reading side stays split (see Rejected). A later change can make one helper own "which copy is the line's color".

## Verification

1. `node --test tests/one-part-color-sync.test.mjs` goes green; `npm test` stays green.
2. `npx playwright test e2e/one-part-color-sync.spec.mjs` goes green on the e2e copy, with a port of its own.
3. Each is shown red again by removing the set write (mutation), not only red-before.
4. Production side by measurement, not by reading code: after a pick on a seeded one-part order, the Production board (narrowed to that buyer) shows the new color's name and not the old one. This is the e2e test "the Production board shows the color the picker chose". Done: red with the blob back on the plain `setLineColor` (all three e2e tests failed), green with the fix.
5. Re-run `e2e/quote-color-guard.spec.mjs` and `e2e/customer-pick.spec.mjs` in the same run.

Not part of `npm test` (the e2e specs); AGENTS.md's guard bullet loses its "known edge" sentence in the same commit as the fix.
