# Inventory (weight on hand) — design

**Status:** draft for review. Not built. Branch `feat/inventory`, worktree `e:\Projects\Web\kmlabs-inventory`, base `89b4953` on `refactor/blob-responsibility-split`.
**Revision 3 (2026-12-06):** consumption keys off **Production** (rev 2), now with no override, a shop-wide low-weight warning, and no payment gate. The DP-based version is gone.
**Related:** `2026-12-03-hard-c-production-design.md` (peel pattern), `2026-12-05-calculator-access-nest-design.md` (roles), AGENTS.md "Shared data and concurrent edits" and "Quote cost is written once".

---

## 1. Decisions (from the shop owner, 2026-12-06)

| # | Question | Decision |
|---|---|---|
| 1 | Separate section or fold into Materials? | **Separate `Inventory` section.** Materials stays the costing catalog (AGENTS.md). Inventory rows link to Materials by `materialId` + `colorId`. |
| 2 | Who sees it? | **Both roles** (`kmlabs`, `eddyb`), like Materials. |
| 3 | Link to Materials' per-color in-stock flag? | **No.** Keep separate in v1. |
| 4 | Consumption | **Based on Production, per piece.** Ticking a print piece's checkbox deducts that piece's grams; unticking puts them back. **No payment gate** — a ticked piece deducts whether or not the order is paid. **No manual override**: the checkbox is the only deduction path. |
| 5 | Low-weight warning | **One shop-wide threshold: a text field with a Set button at the top of Inventory.** Applies to every spool. **Default 250 g remaining.** Typing changes nothing; only pressing **Set** applies it. |

Row = one spool color: `materialId` + `colorId`. Starting weight and corrections are set with receive / count (Adjust), which are stock-taking, not deduction.

---

## 2. What the code already gives us (checked, not assumed)

- **A production "print" is one piece of one color set.** `piecePrintKey` (`lib/view-production.mjs` ~204) joins `lineId`, `wayId` (the colorway), `part`, `hex`, color name, `materialId` and print text. `lineColorPieces` (~148) builds those pieces, each with a `qty`.
- **Ticking is already an intent with one entry point.** `applyProductionPrints` (`lib/domain-production-prints.mjs`) adds or removes keys in `quote.completedPrints`. One tick starts the order, all ticks finish it, unticking a finished order returns it to Started. The Production tab ticks a whole color set at once (`printKeys`, "Mark color set complete").
- **Grams per part** come from the product: `materialRequirementsFor(product)` → `{ id, label, grams, materialId }`; per-piece grams scale with qty, "This batch" does not. Piece parts carry `key` = `req-<requirement id>`, so the join is requirement id. **To confirm in the build:** the exact join, and the grams for print-text pieces.
- **A piece names its color by `hex` + `name`, but the stored record has `colorId`.** `normalizeColorwayColors` (`lib/shop-model.mjs` ~305) keeps `{ part, materialId, colorId, name, hex }` per colorway part, and `findColorwayColor` / `lineColorFor` return that record. The piece builder (`lineColorPieces` `one()`) drops `colorId`. Plan: carry `colorId` onto the piece and match a Materials color by **`colorId` first, `materialId` + `hex` as fallback**, so renaming or recoloring a library color later does not break matching. **To confirm in the build:** that line-level colors (no colorway) also carry `colorId`.
- **The code allows a part with no color.** `normalizeColorwayColors` states a record with no `hex` "has to survive so the quote still knows the part exists and the shop can see it is unset", and `piecePrintKey` falls back to `"unlisted"` when a piece has no `materialId`. In practice the shop settles colors on the quotation before the invoice goes out, so this is a safety net, not a workflow.
- **`completedPrints` is not merged specially.** `shop-model.mjs` and `state.ts` never name it. An open quote's record is whatever the page sends, guarded only by `baseRevision` (409, re-fetch, retry once). So a behind page can re-send an older tick list. This decides the design in §4.
- **Production is not gated by payment.** `calendarPayRank` (`view-production.mjs` ~414) only colors a chip. Filament is used when the piece prints, whether or not the DP is in.
- **Not usable as grams:** `costSnapshot.basis.perGram` is the ₱/g rate.
- **Completed quotes are locked.** `mergeQuoteRecords` re-imposes a completed quote's stored record, so ticks on a completed quote cannot reach the server anyway.

---

## 3. Gaps and the answer proposed for each

| # | Gap | Proposed answer |
|---|---|---|
| G1 | The product (and so the grams) can change after a print is ticked. | The **movement stores its own `deltaGrams`**, computed at the tick. Later product edits never change a recorded movement. No separate capture field on the quote. |
| G2 | Safety net only: a ticked piece whose color cannot be matched (part saved with no color, or the library color was deleted after the quote). The owner says this should not happen because the quotation settles every piece. Prerequisite built on this branch: Quotation refuses Save / Update while any line has a pickable part with no color (`quoteColorGaps`), so only quotes saved before the guard, or a library color deleted later, can reach this case. | The tick still works and the order still progresses. **No movement, no guess**, so no spool is wrongly reduced. Surfaced as a small count in Inventory (no new Production UI, no new workflow). If it never appears, it costs nothing. |
| G3 | Untick. | A `reverse` movement for that piece, not a deletion. Re-ticking makes a new `consume`. |
| G4 | A stale page re-sending an old `completedPrints` list. | **Never derive stock from a diff of tick lists.** The tick intent writes the movement; the list is not read back to infer stock. A stale list cannot reverse stock. |
| G5 | Two devices on one spool's weight. | **Store movements, derive on-hand** = sum of `deltaGrams` per item. Movements merge as a union by `id`, so concurrent writes never cancel. |
| G6 | Work ticked before this ships. | No backfill needed: movements exist only for ticks made after go-live. Starting weight is set by **receive / count**. |
| G7 | A failed print, or weight that drifts from the shelf. | No override. The shop corrects with **Adjust (count)**, which records the new weight as an `adjust` movement with `role` and `at`. |
| G8 | Two devices tick the same piece. | Movement `id` is deterministic: `consume:{quoteId}:{printKey}:{n}` / `reverse:…:{n}`, `n` = prior consumes of that key. The same intent from two devices collapses to one movement. An opposite-direction race can drop one; accepted, presence is a warning not a lock. |
| G9 | Quote deleted after consuming. | Movements stay (the filament is gone). The quote link is just a label. |
| G10 | **Open, not addressed in v1.** A piece's quantity is edited after it was ticked (×3 → ×4 or ×3 → ×2). `piecePrintKey` excludes qty, so the tick stays and Production shows no change; the movement keeps the grams from the tick. | **Left to user discretion**: a raise leaves the extra piece undeducted, a cut leaves the old amount deducted, and the shop fixes the spool with **Adjust (count)** (G7). Decided 2026-12-06 not to build a reconcile now. Candidate for later: on Update quote, write one `adjust` movement for the difference per ticked piece. Rejected for now: unticking on any qty change (forces a re-tick of work already printed and resets the Production status). |

---

## 4. Data model

```
state.inventory = {
  warnGrams: 250,                                                         // shop-wide low-weight threshold
  items:     [{ id, materialId, colorId, tombstoned? }],                  // one per spool color
  movements: [{ id, itemId, deltaGrams, kind, quoteId?, printKey?, label?, role, at }]
}
```

- `kind`: `receive` | `adjust` (count) | `consume` | `reverse`.
- **Status per item:** `Out` when on-hand ≤ 0; `Low` when 0 < on-hand ≤ `warnGrams`; else `In stock`. Same three states as the Orbyn tiles.
- `deltaGrams` integer grams (matches `netGrams`); kg is display only, like Materials.
- `onHandGrams(item)` = sum of `deltaGrams`. Pure function.
- A piece's grams = requirement grams (per piece) × the piece's `qty`, resolved at the tick.
- `warnGrams` is the only stored scalar the shop edits; last-write-wins like other shared scalars (`docs/deferred-edit-conflicts.md`). A page that sends no `warnGrams` keeps the stored value; absent everywhere means 250. The field holds a draft locally; **Set** is the only write (no write on typing, blur or Enter). Set is disabled while the draft is empty, not a whole number ≥ 1 g, or equal to the saved value.
- The tick writes the movement in the **same commit** as the `completedPrints` change, so the two cannot drift apart on one device.

---

## 5. Where the work lives

| Piece | File | Notes |
|---|---|---|
| Pure rules: on-hand sum, piece → (item, grams) resolver, consume/reverse movement builders, deterministic ids | `lib/domain-inventory.mjs` (new, flat, unbundled) | No DOM. Reads requirements and colorways through existing `shop-model` functions; no new costing math. |
| Merge: movements union by `id`; items keep unless tombstoned; a page without `inventory` keeps stored | `lib/shop-model.mjs` (`mergeInventory`) + `lib/state.ts` `writeState` | Same family as `mergeSharedFilaments`. Test with a stale payload. |
| Tick hook: `applyProductionPrints` appends the movements for the keys it adds or removes | `lib/domain-production-prints.mjs` | Production tab path stays the single entry point; the blob only commits and renders. |
| View-model snapshot | `lib/view-inventory.mjs` (new; add to `PREBUILD_MODULES` only) | Descriptors, not HTML. Pre-formats `g` / `kg`. |
| React painter | `components/shop/inventory-panel.tsx` | Dumb UI; intents via `getKmlabsShop()`. Receive / Adjust use in-app popover or Dialog, never `window.confirm`. Threshold field + Set button sit in the page header (draft state is local to the panel). |
| Section wiring | `lib/section-path.mjs` (`SHOP_SECTIONS` += `"inventory"`), `components/shop/shop-nav.ts`, `webapp/index.html` `TABS`; route is the dynamic `app/(shop)/[section]` | No new route file. |
| Access | both roles; `lib/access-role.mjs` unchanged | |

**Orbyn shape only** (`orbynadmin/src/app/(app)/inventory/page.tsx`): header, 4 stat tiles, search + status filter, table, Adjust popover. No mock `productList`, no toast-only Import/Export, no id-hash reorder point.

---

## 6. Open questions for the owner

Resolved by the owner on 2026-12-06: each piece deducts when ticked; no override; one shop-wide threshold as a text field + Set button defaulting to 250 g (nothing applies until Set is pressed); no payment gate; unmatched pieces are a safety net, not a workflow (G2).

Still open:

1. **Safety-net count (G2).** Decided 2026-12-06: keep the small count in Inventory (it is one number).
2. **Threshold wording.** Decided 2026-12-06: the field is in grams (whole number ≥ 1), labelled "Low weight at (g)", with the Set button beside it.

Nothing else is open for the owner. Open for the build, not the owner: G10 (qty edited after a tick) is left to user discretion in v1.

---

## 7. Verification plan

- **Unit (`npm test`):** on-hand sum; tick → one `consume` per piece with the right grams (per-piece and "This batch"); re-save → no second movement; untick → `reverse`, total restored; re-tick → new `consume`; piece with no color → no movement and listed; paid and unpaid orders both deduct; status flips at exactly `warnGrams` (Low) and at 0 (Out); a changed `warnGrams` applies to every spool.
- **Merge:** a stale page payload without `inventory` keeps stored movements; two concurrent movement sets both survive; **a stale `completedPrints` list sent by a behind page does not change on-hand** (the G4 case). Each test is seen red first (break the union, break the idempotent id, watch it fail).
- **Browser (`e2e/`, not in `npm test`):** on a `pg:dev` copy in this worktree on its own port, tick a color set in Production, confirm the movements and the Inventory total, reload, confirm they persist. Never `.env.local`.
- Typecheck alone does not prove the deduction or the merge.

---

## 8. Not in v1

- Purchase orders, receiving workflow, supplier data.
- Syncing Materials' color in-stock flag.
- CSV import/export (Orbyn's are mock).
- Reprint / waste tracking beyond the override.
- Backfilling any past production.

---

## 9. Punchlist (before build)

Owner decisions from 2026-12-07 are recorded here. Sections 1-8 above are not yet rewritten to match; the items below say what to change.

**Settled by the owner (2026-12-07)**
- [ ] §4 data model: drop the stored `items` list. A row is a spool color that has at least one receive or count movement (tracked rows, plan D1). Receive picks only from library colors.
- [ ] §4 units: grams everywhere, integer (D2). Replace the kg wording.
- [ ] §5 and §1: Inventory is a nested sidebar parent with two children. Overview at `/inventory` shows the high-level tiles, the weight table, Receive, Adjust and the threshold. History at `/inventory/history` shows every movement with filters (D3, D11).
- [ ] Brand is out of v1 (D12). Do not add a brand field, column or filter now. Revisit in a later version.
- [ ] §8: delete "reprint / waste tracking beyond the override". The override was removed in revision 3.
- [ ] §6: replace "Nothing else is open for the owner" with the open items below.

**Still to verify in the build (plan Task 0 and section 1)**
- [ ] Tick then untick a piece on a completed order: does Production refuse it? If it does not, a completed order must not write movements (D6).
- [ ] A tick on a saved quote that meets a 409 conflict: do the tick and its movement stay together? (D7)
- [ ] For each quote in the e2e copy, the grams from the resolver equal the quote's own grams. Run this before any code writes movements.
- [ ] A piece's join key is its requirement id, and `colorId` must reach the piece builder. The read-only findings are in the plan, section 1 (F1, F2). Confirm by running them.

**Known limits, not built in v1**
- [ ] G10: a quantity edited after a tick is not reconciled. Left to the owner; fix with Adjust.
- [ ] G8: two devices ticking opposite directions at once can drop one movement.
- [ ] Most library spools have no colors (7 of 8 on the e2e copy), so they cannot be tracked until colors are added in Materials.

**Process**
- [ ] `/gap-check` after the build, before merge (plan Task 6). The conflict-retry fix in `c6a3017` is a separate, earlier candidate for `/gap-check`; it has not been run.
