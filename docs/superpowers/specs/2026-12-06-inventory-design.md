# Inventory (weight on hand) — design

**Status:** merged, and inventory work keeps landing on `refactor/blob-responsibility-split` — `feat/inventory` and its worktree are deleted (owner, 2026-12-07). See the plan for what shipped and the small deviations: Receive is a Sheet and Adjust an inline row, not a dialog and popover. All owner decisions settled 2026-12-06 and 2026-12-07 (incl. the "not deducted" count, G2); Task 0 probes run 2026-12-07; gap-check (modes A+B) fixes folded in as revision 5.
**Revision 5 (2026-12-07, gap-check):** consume and skip are no-ops while an active one exists (stale tab cannot double-deduct, G3/G4); reverse always honors an active consume even if the quote has since become a test quote; one rounding point; one completed-quote predicate; corrected line counts; three piece builders named with a parity test; completed-lock described as a plan, not as done.
**Revision 4 (2026-12-07):** folds in the 2026-12-07 owner decisions and Task 0 findings — tracked rows derived from movements (no stored `items` list), integer grams everywhere, nested `Inventory` (`Overview` + `History`), no brand in v1, `Done` status dropdown deducts newly-ticked pieces, `isTest` quotes skipped, completed orders refused.
**Plan:** `docs/superpowers/plans/2026-12-07-inventory.md`.
**Related:** `2026-12-03-hard-c-production-design.md` (peel pattern), `2026-12-05-calculator-access-nest-design.md` (nested sidebar routes & roles), AGENTS.md "Shared data and concurrent edits" and "Quote cost is written once".

---

## 1. Decisions (from the shop owner, 2026-12-06 & 2026-12-07)

| # | Question | Decision |
|---|---|---|
| 1 | Separate section or fold into Materials? | **Separate nested `Inventory` section** after Materials, with two children: **Overview** (`/inventory`) and **History** (`/inventory/history`). Materials stays the costing catalog (AGENTS.md). |
| 2 | Who sees it? | **Both roles** (`kmlabs`, `eddyb`), both children, no role gate. |
| 3 | Link to Materials' per-color in-stock flag? | **No.** Keep separate in v1. |
| 4 | What is a row? | **Tracked spool colors only** (`materialId` + `colorId` with at least one `receive` or `adjust` movement). No stored `items` list. Receive picks only from colors already in Materials; Inventory never creates library colors. |
| 5 | Units | **Integer grams everywhere** (`1,000 g`). No kg display or entry in Inventory. |
| 6 | Brand / origin | **Out of v1.** No brand field, column, dialog input, or filter; revisit in a later version. |
| 7 | Consumption | **Based on Production, per piece.** Ticking a print piece's checkbox deducts that piece's grams; unticking restores the active deduction. Setting an order's Production status to **Done** (in Production, or in Quotation followed by Save / Update quote) also deducts any remaining unchecked pieces so `Done` and checkboxes never diverge. **No payment gate** — paid and unpaid orders both deduct. **No manual override** on consumption; shelf corrections use **Adjust (count)**. |
| 8 | Test & completed quotes | **Skip `isTest` quotes** (`KT` codes never alter real shelf weight): a test quote writes no new `consume` or `skip`, but an untick still writes the `reverse`/`unskip` for a movement that is already active (the quote may have been flipped to a test after ticking; stock must not stay stranded). **Refuse completed orders** (server locks `completedPrints`; Production checkboxes and status select will be disabled on completed orders and write no movements). |
| 9 | Low-weight warning | **One shop-wide threshold:** a text field labelled `"Low weight at (g)"` with a **Set** button in the Overview header. Applies to every tracked spool color. **Default 250 g.** Typing changes nothing; only pressing **Set** writes it. |

---

## 2. What the code gives us (verified against `test-data/shop-copy.json`, 2026-12-07)

- **A production "print" is one piece of one color set.** `piecePrintKey` (`lib/view-production.mjs`) joins `lineId`, `wayId`, `part`, `hex`, color name, `materialId`, and print text. `lineColorPieces` builds those pieces, each with `qty`. `partKey` and `colorId` are added to the piece object only — **never** to `piecePrintKey`, so stored `completedPrints` keys stay identical.
- **There are three piece builders, not one.** `lib/view-production.mjs` (`one()`, feeds the Production tab), the blob (`webapp/index.html` `lineColorPieces` ~14942 and `piecePrintKey` ~15874, feeds `setProductionPrints`, `setProductionStatus` and `saveQuote`), and `lib/view-calendar.mjs` (its own `piecePrintKey`, ~102, key only). The tick path runs on the blob's builder, so the blob's builder needs `partKey`/`colorId` too, and the two key sets must match on every quote or a deduction silently finds no pieces. A parity test pins that (Task 3). These names are private in all three files and must stay unexported (see §5).
- **Grams per part** come from `materialRequirementsFor(product)` (`{ id, label, grams, materialId, measurementBasis }`), joined by `req.id === piece.partKey`. `per_unit` scales by `piece.qty`; `per_batch` divides by `productionPieceShare(product)` before multiplying by `piece.qty` (same divisor Production uses for minutes). Print-text pieces carry no extra grams beyond their part's requirement. Duplicate pieces sharing one `piecePrintKey` sum their grams on that key.
- **Reconcile on `test-data/shop-copy.json`:** a re-count on 2026-12-07 gives `19` quotes / `80` lines: `18` real quotes with `76` lines (`73` on a live catalog product, `3` on a deleted product → not deducted) and `1` test quote `KT00001` with `4` lines (`2` of them with partial colorway quantities `5/5000` and `20/2000`, skipped by Decision 8 anyway). The first Task 0 probe reported `0` mismatches, `199` pieces matched by `colorId`, `0` needing the `materialId + hex` fallback and `1` pre-guard piece with no color, but quoted `75` catalog lines against this re-count's `73`, so that figure is **not trusted until Task 1 re-runs it as a committed test** (a `×2` control must flag it red first).
- **Color matching:** `colorId` first, `materialId` + case-insensitive `hex` second (legacy quotes), else unmatched. Renaming or recoloring a library color later still matches by `colorId`.
- **`completedPrints` and `409` conflicts:** verified on `createSync.sendState` (`dirty: false` and `dirty: true`) — on a `409`, `adoptServerState` replaces saved quotes and `inventory` together, so a conflicting tick and its `consume`/`reverse` movement drop together. Standalone `receive`/`adjust` movements have no quote tick coupled to them and are re-carried by `id` on the `409` retry so shelf stock-taking is not lost.
- **Completed orders (`KM00018` probe):** today `productionView` renders an enabled checkbox on completed orders (`buildCheck` has no `disabled` field) and `applyProductionPrints` mutates `completedPrints` locally before `mergeQuoteRecords` reverts it on save. **Not yet fixed:** the plan makes `applyProductionPrints` / `setProductionStatus` refuse completed orders, adds `disabled` to the check and status nodes in `view-production.mjs`, and adds the `disabled` attribute to the Production status `<select>` (`production-panel.tsx` ~301, which has none today; the per-set date input at ~531 already shows the pattern).
- **"Completed" has one rule in three live places** (`lib/shop-model.mjs` exported `quoteIsCompleted`, the blob's `isCompleted` with `quoteIsLocked` delegating to it, and `lib/view-orders.mjs`). All three read the **stored** `payStatus`, not the derived one: a short ledger does not reopen a closed order, and the money is settled in the payments box. `domain-production-prints.mjs`, `domain-inventory.mjs` and `domain-schedule.mjs` import `quoteIsCompleted` (the schedule keeps no copy of its own); the blob has no `quoteIsCompleted`, so no collision. `lib/record.ts`'s copy was cut — it ran on no route. `view-calendar.mjs` has a different, delivery-only `isCompleted` that must not be used here. The derived word (`effectivePayStatus`) is the Orders pay badge only, never this rule.

---

## 3. Edge cases and rules

| # | Case | Rule |
|---|---|---|
| G1 | Product grams edited after a print was ticked. | Each movement stores its own integer `deltaGrams` at tick time. Later product edits never rewrite recorded movements. |
| G2 | Ticked piece whose color cannot be deducted (untracked color, no color picked on a pre-guard quote, library color deleted before tracking, or deleted product). | The tick still works and the order still progresses. **No movement, no guess.** Recorded in `state.inventory.skipped` (`skip:{quoteId}:{printKey}:{n}`, paired with `unskip:…:{n}` on untick / Inventory resolve, same active rule as G3) so Overview can show a small `"N pieces not deducted"` count for post-go-live ticks without counting pre-go-live orders (G6). **Owner revision (2026-12-14):** Inventory clears a row by **Deduct** (`deductSkipped`: consume + unskip when the colour is now tracked) or **Dismiss** (`dismissSkipped`: unskip only; tick and shelf unchanged). Untick in Production still clears too. No auto-clear on Receive/Adjust (Receive-time prompt deferred). Fold starts collapsed; rows show live grams and `canDeduct`. A quote the page no longer holds reads as "Order no longer saved" and a key with no readable fields as "Piece not named". History stays movement rows only (a skip is not a movement). |
| G3 | Tick and untick are idempotent on the active movement. | **Tick:** emits a `consume` (or `skip`) only when there is no active one for `(quoteId, printKey)`; active means `consumes > reverses` (`skips > unskips`). If one is already active (a stale tab erased the tick but not the movement) the tick writes nothing, so a piece can never be deducted twice. **Untick:** emits a `reverse` only when an active `consume` exists, negating that `consume`'s stored `deltaGrams` on the same `(materialId, colorId)`. Re-ticking after a clean untick mints the next `consume` index. A piece whose rounded grams are `0` writes no movement and no `skip`. |
| G4 | Behind page re-sending an older `completedPrints` list. | Stock is never derived by diffing `completedPrints` on the server. Movements are written only by explicit intents and merged by `id` union. A tick and its consume travel together: the 409 merge keeps a stored tick this page has no unsent reverse for (`keepUnreversedTicks`), and carries the movement that matches the record it resends — the reverse only while that record no longer shows the key ticked, the consume only while it does (`carryUnsentInventory`) — so the record and the ledger cannot disagree. A click the record wins against is dropped from the ledger and reported (`lost`, toasted by the retry) instead of being repainted away in silence. The not-deducted entries follow the same pairing: a `skip` rides with a tick the resend still shows, and its `unskip` travels only with that skip — carried alone it would cancel the next tick's skip, since a key is skipped only while `skips` outnumber `unskips`. The count therefore describes ticks the record actually claims. No case is left open here. Should a tick ever be erased without its reverse, the tick still writes nothing (G3) and the next untick reverses it, so no second deduction happens. |
| G5 | Concurrent writes to shelf weight. | Store movements, derive `onHandGrams` = sum of `deltaGrams` per `(materialId, colorId)`. Movements merge as a union by `id`. |
| G6 | Work ticked before Inventory ships. | No backfill. Starting weight comes from **Receive** / **Adjust (count)**. Unticking a pre-go-live piece sees `priorConsumes === 0` and writes no `reverse` movement (cannot invent stock). |
| G7 | Failed print, waste, or shelf drift. | Correct with **Adjust (count)**, which records an `adjust` movement for `nextGrams - currentOnHandGrams` with `role` and `at`. |
| G8 | Two devices tick (or untick) the same piece concurrently. | Deterministic `id`: `consume:{quoteId}:{printKey}:{n}` and `reverse:{quoteId}:{printKey}:{n}` where `n` is the active consume slot (`priorConsumes` on consume, `priorConsumes - 1` on reverse). Same-direction races collapse to one movement on union (a repeated tick is also a no-op by G3). Opposite-direction races at the exact same revision can drop one; accepted (presence is a warning, not a lock). |
| G9 | Quote deleted after consuming, or library color removed after tracking. | Movements stay. Deleted quotes display their stored `label` (`"KM00012 · Buyer"`). Deleted library colors stay visible as a muted `Removed color` row using the movement's captured `materialName`, `colorName`, and `hex`. |
| G12 | A tick whose tracked colour cannot cover the piece's grams. | **Warn, never block.** The tick happens and deducts in full, exactly as with an emptier shelf, and the page then opens the same stock dialog a Low colour gets (`noteLowStock`, spec `2026-12-08-first-order-flow-tightening.md` §5.2) naming the colour with both figures ("Black: this takes 40 g and the shelf had 12 g") plus any further colours. The dialog reads the `consume` rows the write appended and asks `onHandGrams` / `inventoryStatus` for the figures (tracked pairs only — an untracked colour is G2's skip, not a shortage); `stockShortfalls` still holds this rule and its tests but is no longer the page's source, so a board grouped by material or owner warns the same way. The board snapshot carries `stock.onHand` and `stock.warnGrams` so a reader does not have to touch the ledger. No movement, no rule, and no audit input is added by the warning.
| G11 | A silent tick — a ticked piece with no consume. | Decidable per key from `printsAt[key]`, the ISO time the stock writer stamped when that key was ticked and deleted when it was unticked (`applyStockChange`; a test quote's practice tick is not stamped because it writes no weight). The ledger audit flags a stamped tick with no net consume, except a skipped key, which is G2's own record. A tick with no stamp — every blob written before the stamp existed, and every pre-go-live tick (G6) — is counted in `unstamped` and not flagged: with no time of its own a silent tick is not evidence. `normalizeQuote` names `printsAt` or the first open-and-save drops it, and a 409 merge keeps a kept tick's stored stamp.
| G10 | **Deferred (not in v1):** line or colorway qty edited after a piece was ticked (`×3 → ×4` or `×3 → ×2`). | `piecePrintKey` excludes qty, so the tick and recorded movement stay as captured; the shop corrects shelf weight with **Adjust (count)** if needed. |

---

## 4. Data model

```js
state.inventory = {
  warnGrams: 250, // shop-wide integer >= 1 low-weight threshold
  movements: [
    {
      id,            // "mv-..." (receive/adjust) | "consume:..." | "reverse:..."
      materialId,    // filament spool id in inputs.filaments
      colorId,       // color id in spool.colors
      materialName,  // captured fallback if spool is later removed
      colorName,     // captured fallback if color is later removed
      hex,           // captured "#rrggbb" fallback if color is later removed
      deltaGrams,    // signed integer grams (receive > 0, adjust any int, consume < 0, reverse > 0)
      kind,          // "receive" | "adjust" | "consume" | "reverse"
      quoteId,       // optional: consume / reverse
      printKey,      // optional: consume / reverse
      label,         // optional: e.g. "KM00012 · Jane Doe" on consume / reverse
      role,          // "kmlabs" | "eddyb"
      at,            // ISO timestamp
    },
  ],
  skipped: [
    // deterministic strings "skip:{quoteId}:{printKey}:{n}" | "unskip:{quoteId}:{printKey}:{n}"
  ],
}
```

- **Tracked rows:** distinct `(materialId, colorId)` pairs that have at least one `receive` or `adjust` movement. Live `materialName`, `colorName`, and `hex` come from `inputs.filaments` when still present, else from the newest movement for that pair (flagged `removedColor: true`).
- **Status per tracked row:** `Out` when `onHandGrams <= 0` (`tone: "off"`); `Low` when `0 < onHandGrams <= warnGrams` (`tone: "mid"`); `In stock` when `onHandGrams > warnGrams` (`tone: "on"`).
- **Units:** integer grams everywhere. Rounding happens **once per `printKey`**: sum the unrounded grams of every piece sharing the key, then `Math.round` that total (never round per piece or per part). Whole numbers `>= 1` on Receive and threshold; whole numbers `>= 0` on Adjust target weight. The Adjust box takes digits, `+` and `-` only and evaluates the sum left to right (`500-25` is 475, `1+1+1-2` is 1, via `evaluateGramsSum`); a sum that lands below zero is refused, and no sign, decimal or other operator is accepted. Receive and the threshold stay plain digits.
- **`warnGrams`:** last-write-wins scalar; a payload omitting `inventory` or `warnGrams` keeps the stored value; absent everywhere defaults to `250`. **Set** is disabled while the draft is empty, not a whole number `>= 1`, or equal to the saved value.
- **Atomicity:** every tick, `Done` status change, or Quotation `Done` save writes its movements in the **same `commit()`** as the quote change.

---

## 5. Architecture and UI

| Piece | File | Notes |
|---|---|---|
| Pure domain | `lib/domain-inventory.mjs` | `onHandGrams`, `trackedInventoryRows`, `inventoryStatus`, `matchLibraryColor`, `piecesForKeys`, `consumeMovements`, `reverseMovements`, `receiveMovement`, `adjustMovement`, `activeSkippedCount`. Flat, unbundled, no DOM. Imports `shop-model.mjs` only (so prebuild must rewrite that import with `?v=`). |
| Merge & normalize | `lib/shop-model.mjs` + `lib/state.ts` + `webapp/index.html` | `normalizeInventory`, `mergeInventory` (movements & `skipped` union; `warnGrams` scalar rule), `DEFAULT_WARN_GRAMS`, and the exported `quoteIsCompleted` live in `shop-model.mjs` only (the server imports them from there; prebuild forbids re-exports). Whitelisted in `normalizeState` and `writeState`. |
| Sync retry | `lib/sync.mjs` | `consume`/`reverse`/`skipped` adopt with `quotes`; unsent `receive`/`adjust` movements carry across a `409` retry by `id`. |
| Tick & Done hooks | `lib/domain-production-prints.mjs`, `lib/view-production.mjs`, `webapp/index.html` | `applyProductionPrints` refuses completed quotes, writes no new `consume`/`skip` for `isTest` quotes (a `reverse`/`unskip` of an active one still goes through), and appends movements + `skipped` entries. `setProductionStatus("Done")` and `saveQuote` (when Quotation marked Production `Done`; diffs the draft's `completedPrints` against the stored record, symmetric so a ticks-removed draft reverses too) deduct newly-ticked keys through the same movement builder. Completed orders disable print checkboxes and the Production status select. The blob's `lineColorPieces` gains `partKey`/`colorId` (as `one()` does); neither builder nor `piecePrintKey` is exported. |
| View-model | `lib/view-inventory.mjs` | `buildInventoryView(state, ui, opts)` returning `{ view: "overview" \| "history", overview, history }`. Descriptors only; pre-formats `"1,000 g"`, signed deltas, and day headings. |
| React peels | `components/shop/inventory-panel.tsx`, `components/shop/inventory-history-panel.tsx` | **Overview** (`/inventory`): header (`Low weight at (g)` + `Set` + `Receive`), 4 stat tiles (`Tracked colors`, `In stock`, `Low`, `Out`), `notDeducted` note when `> 0`, search + status `Select`, table (`Material`, `Color`, `Weight`, `Status`, `Adjust` popover), `Receive` dialog (prefills spool `netGrams`, explains if a spool has no colors in Materials). **History** (`/inventory/history`): search, spool / kind / date-range filters, day-grouped table (`When`, `Spool`, `Kind` with tone dot, `Change`, `Order`, `Role`). |
| Nested routing & nav | `lib/section-path.mjs`, `app/(shop)/inventory/[[...view]]/page.tsx`, `components/shop/shop-nav.ts`, `components/shop/app-sidebar.tsx`, `components/shop/shop-shell.tsx`, `components/shop/kmlabs-shop.ts`, `webapp/index.html`, `scripts/prebuild.mjs`, `.gitignore`, `tests/client-modules.test.mjs`, `tests/section-path.test.mjs` | A new module is wired by hand in `prebuild.mjs` `buildApp` (source read, hash, `moduleImportBlock`, `rewriteShopModelImport` plus a `?v=` rewrite and `process.exit(1)` guard per sibling import, `writeFile("public/…")`), not by `PREBUILD_MODULES` alone; `client-modules.test.mjs` pins each module's `public/` file and import regex, and `section-path.test.mjs:16-19` pins the exact `SHOP_SECTIONS` list (also read by `soft-c-shell.test.mjs:80-87`, which needs `id: "inventory"` in `shop-nav.ts`). Sidebar parent `Inventory` after `Materials` with children `Overview` (`/inventory`) and `History` (`/inventory/history`); `/inventory/overview` redirects to `/inventory`; unknown child `notFound()`. |

---

## 6. Verification plan

- **Unit (`npm test`):** `trackedInventoryRows` (untracked hidden, removed library color kept as `Removed color`); `onHandGrams`; `piecesForKeys` (`per_unit`, `per_batch`, color-set qty, print-text, duplicate keys summed, missing/untracked color → `skipped`); `colorId` match + `materialId + hex` fallback; `consumeMovements` / `reverseMovements` (idempotent, active-consume guard for pre-go-live G6 and post-tick product edits G1, re-tick increments slot; **tick with an active consume is a no-op**, so stale-erase-then-retick deducts once; once-per-key rounding; `0 g` piece writes nothing); `isTest` writes no new consume/skip but still reverses an active one; completed order refused; **builder parity**: the blob's `lineColorPieces`/`piecePrintKey` (extracted with the `derived-unit-price.test.mjs` approach, or moved to one shared module if extraction proves infeasible) and `view-production`'s give identical key sets on every quote in the copy plus synthetic fixtures; reconcile test re-running the `×2` control red first; `Done` status deducts only unchecked keys; `inventoryStatus` boundaries (`0` → `Out`, `warnGrams` → `Low`, `> warnGrams` → `In stock`); `mergeInventory` union + stale payload + G4 stale `completedPrints`; `409` sync test (tick + `consume` drop together; `receive`/`adjust` survive retry); `ledgerDisagreements` (a tick with its consume agrees; a consume with no tick is flagged, including on an order that ticks another piece; a reverse with no consume is flagged; a matched pair and an untick-then-retick net to nothing; a stamped tick with no consume is flagged and an unstamped one is counted instead; a skipped stamped tick is not flagged and an undone skip makes it one again; a deleted order is skipped; reading mutates nothing), run over the seed copy with two controls on one real key — a real order stripped of a ticked key plus that key's consume, and a reverse alone; `normalizePrintStamps` (drops a leftover stamp for an unticked key and a blank value); `applyStockChange`'s stamp (written on tick with the write's `at`, deleted on untick, new after a re-tick, kept by a skipped tick, absent for a test quote); `stockShortfalls` (names the colour and both figures when short, silent on an exact cover and on an untracked colour, sums keys sharing a colour); `productionView`'s `stock.onHand` (material + hex → grams from the ledger); the blob warns before the tick and never between the warning and the write; path & route tests (`/inventory`, `/inventory/history`, `/inventory/overview`, `/inventory/x`); `buildInventoryView` overview & history filters; existing `section-path` and `client-modules` tests updated for the new section and modules. Every load-bearing check seen red first.
- **Browser (`e2e/inventory.spec.mjs` on isolated port, never `.env.local`):** Receive a library color, tick a color set in Production, verify on-hand weight drops by piece grams and persists across reload, untick and verify restored, change threshold via **Set** and verify status flips, open `/inventory/history` and verify `Receive` / `Used` / `Restored` rows; tick a second order colored with a library color never received, see the count and one not-deducted row naming that order and color, untick, and see both gone with a `skip`/`unskip` pair on the ledger. Seen red once before trusting.
- **Post-build:** `/gap-check` before merge.

---

## 7. Not in v1

- Brand / origin tracking (revisit in v2; see history note below on multi-brand same-color identity).
- Purchase orders, supplier records, CSV import/export.
- Syncing Materials' per-color `inStock` flag.
- Backfilling production ticked before go-live.
- Automatic qty-edit reconciliation on already-ticked pieces (G10; use Adjust).

---

<!-- skip: done/history — do not reread every turn -->
## 8. Decision & verification history

- **2026-12-06 (rev 1–3):** separated `Inventory` from `Materials`; switched consumption from DP-paid to Production checkboxes with no payment gate and no manual override; set one shop-wide low-weight threshold defaulting to `250 g` applied only via **Set**.
- **2026-12-07 (rev 4, owner answers & Task 0):**
  - Dropped stored `items` in favor of tracked rows (`receive`/`adjust` movements) because `7` of `8` spools on the copy have `0` colors and `16` uncounted PLA colors would otherwise read `Out` on day one.
  - Standardized on integer grams everywhere (`1,000 g`) and split UI into nested `Overview` (`/inventory`) + `History` (`/inventory/history`).
  - Deferred brand to v2 (note for v2: if two brands share a `materialId + colorId`, Production cannot know which spool was loaded without a draw rule).
  - Settled `Done` status dropdown (`setProductionStatus` and Quotation `Done` + Save/Update) to deduct remaining unchecked pieces, and excluded `isTest` (`KT`) quotes from inventory movements.
  - Ran Task 0 read-only probes on `test-data/shop-copy.json` (`KM00018` completed-order drift hazard confirmed; `createSync` `409` adoption confirmed; the "`0` gram mismatches" figure is pending a committed re-run because its `75`-line count did not reproduce, see §2).
- **2026-12-07 (rev 5, gap-check):** idempotent tick on an active consume (stale tab double-deduct), reverse honored for quotes flipped to test, single rounding point, exported `quoteIsCompleted`, three piece builders + parity test, hand-wired prebuild and the two pinned section tests added to the plan, `75 → 73 / 76` line count corrected, unified names (`trackedInventoryRows`, `buildInventoryView`). Owner then: `skipped` clears only by unticking (audit trail).
- **2026-12-14 (rev 6):** G2 revised — Inventory **Deduct** / **Dismiss** clear not-deducted rows (`deductSkipped` / `dismissSkipped`); fold collapsed by default; open flag resets when the count hits zero; Receive-time prompt deferred.
