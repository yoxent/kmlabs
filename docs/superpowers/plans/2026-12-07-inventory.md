# Inventory (weight on hand) Implementation Plan

> **Status:** plan only. No code. D1, D2, D3 and D12 answered by the owner 2026-12-07 (below). Nothing blocks a go.
> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans or subagent-driven-development. Steps use `- [ ]`.

**Goal:** A new `Inventory` shop section: grams on hand per spool color, deducted when a Production print piece is ticked, restored when it is unticked, with receive and count (Adjust) and one shop-wide low-weight threshold.

**Spec:** `docs/superpowers/specs/2026-12-06-inventory-design.md` (owner decisions 1-5 stay as written).
**Counterpart project:** `E:\Projects\Web\orbynadmin`, shape only (`src/app/(app)/inventory/page.tsx`). No mock `@/data`, no toast-only Import/Export, no id-hash reorder point.
**Branch / worktree:** `feat/inventory`, `e:\Projects\Web\kmlabs-inventory`. Never `.env.local`; verify on `pg:dev` / the e2e copy. Do not push `main`.

## 1. What reading the code settled (the spec's "to confirm in the build")

| # | Spec item | Finding | Where |
|---|---|---|---|
| F1 | Requirement join | A Production piece's part key **is** the requirement id: the blob's `lineColorParts` sets `key: req.id \|\| part.id \|\| "p"+i`. Grams = `materialRequirementsFor(product).find(r => r.id === partKey).grams`. Legacy products (no explicit list) get ids from `materialRequirementsFor`, so the same lookup works. | `webapp/index.html` ~11465, `lib/shop-model.mjs` 940 |
| F2 | `colorId` on line-level colors | Yes. `setLineColor` writes `{ part, materialId, colorId, name, hex }`, colorway colors keep `colorId` (`normalizeColorwayColors`), and a public order writes `colorId: chosen.id`. Only the **piece builder drops it**: `one()` returns `hex` and `name` only. | `lib/domain-colorways.mjs` 224-234, `lib/shop-model.mjs` 308, `lib/public-order.mjs` 234, `lib/view-production.mjs` 154 |
| F3 | Print-text pieces | No extra grams exist anywhere: `pieceCost` sums requirements only. A text piece deducts its part's grams, nothing more. | `lib/shop-model.mjs` 2065 |
| F4 | "This batch" grams | A `per_batch` requirement is the slicer total for the run. Production already turns a per-batch figure into a per-piece one with `productionPieceShare(product)` (successful pieces, else planned) for **minutes**. Grams use the same helper: per-piece grams = `per_unit ? g : g / productionPieceShare(product)`. | `lib/shop-model.mjs` 4219, `view-production.mjs` 141 |
| F5 | Piece keys must not change | `piecePrintKey` joins `lineId, wayId, part, hex, color name, materialId, text`. Adding `colorId` to the key would change every stored `completedPrints` key and un-tick finished work. **`colorId` and `partKey` go on the piece, not into the key.** | `lib/view-production.mjs` 204 |
| F6 | Duplicate keys | `linePrintKeys` dedupes pieces that share a key (two parts with the same label, color, material). One tick, so the resolver must **sum grams over every piece that shares the key**, or the second part is never deducted. | `lib/view-production.mjs` 217 |
| F7 | One caller | `applyProductionPrints(state, { checked, today, owners })` is called only from the blob's `setProductionPrints` (~15916), which already computes each owner's `allKeys` and `minutes`. It receives keys only, never grams. | `webapp/index.html` 15916-15940 |
| F8 | No-parts fallback | A line with no product parts (deleted product, custom) yields pieces with `materialId` only: no color, no grams. Those can never be matched (spec G2). | `lib/view-production.mjs` 188 |
| F9 | A conflict replaces a tick | On a 409 the page adopts the server copy; only quotes the server lacks are re-pushed, and only `products`, `inputs` and `current` are re-imposed when dirty. So a tick on a saved record is dropped by adoption. If movements live in the same `state`, they are dropped **by the same adoption**, so tick and movement fall together. Read, not yet run: step 0 probes it. | `lib/sync.mjs` sendState |
| F10 | Completed quotes | `mergeQuoteRecords` re-imposes a completed quote's stored ticks. A global movement list would **keep** a reverse movement the quote record then refuses: stock restored, tick still there. Needs a rule (D6). | spec section 2, `lib/shop-model.mjs` `mergeQuoteRecords` |

## 2. Decisions to settle (recommendation, Orbyn counterpart, shipped kmlabs pattern)

D1-D3 and D12 change what the owner sees or what the spec says, and **all four are answered**. D4-D11 are engineering and carry my recommendation unless you object.

### D1. What is a row? (changes the spec's `items` list) — **ANSWERED: tracked rows**
- **Owner's words:** "our inventory is mostly composed of filaments, categorized by material (ex. PLA, PLA+), a color, and a weight, maybe add origin or brand (ex. polymaker, makerlab, bambulab etc)." So the table's columns are **Material** (the library spool's name), **Color** and **Weight** (grams on hand). Brand was asked for and then deferred (D12).
- **Checked on the e2e copy:** the library has 8 spools (PLA, PLA+, PLA Matte, PLA Silk, PETG, ...) and **only PLA has colors (16)**; the other 7 have none. So a row can only exist for a color already in Materials: to track PLA+ the owner adds its colors in Materials first. Inventory never creates a library color. The receive dialog says so when a spool has none.
- **Options considered:** (a) one row per library color, always (a derived list); (b) a row exists once the owner has received or counted it ("tracked"); (c) the spec's stored `items` list, with tombstones.
- **Chosen: (b).** Rows = spool colors that have a `receive` or `adjust` movement. No stored `items`, no tombstones, no item merge. Receive's dialog picks from every library color (so nothing is hidden); a color the owner never counted never shows.
  - Against (a): the library has 8 spools and 16 PLA colors alone. Every untracked color reads `Out`, so the tiles say "Out: 90" and the warning means nothing.
  - Against (c): a second stored list to merge and tombstone for a fact the movements already hold; it is the thing G5 says to avoid.
- **Consequence:** a tick on a color nobody tracks writes **no movement** (the same "not deducted" count as G2, label changed to "pieces not deducted"), instead of driving a row negative. A color deleted from Materials after it was counted stays as a muted `Removed color` row (label and hex come from the movement).
- **Orbyn:** rows pre-exist (every SKU is in `initialRows`), and **Add stock** picks any row from a `Select` of all SKUs. So Orbyn's receive-from-a-full-list matches (b)'s dialog; Orbyn has nothing for "untracked".
- **Shipped pattern:** Materials lists the library; Production's "unlisted" fallback already treats an unmatchable piece as a no-op.

### D2. Units on the screen — **ANSWERED: grams**
- **Options considered:** grams everywhere; kg for spools (like the Materials net-mass field); grams stored, kg display above 1000.
- **Chosen: grams everywhere**, integer, thousands separator (`1,000 g`). The threshold is a gram value (owner decision 5: 250 g), consumption is tens of grams, and a count is a scale reading. One unit means no "is that 0.25 or 250?" Materials' kg entry is for the spool's net mass, a different number.
- **Orbyn:** units are bare counts (`stock.toLocaleString()`), with "units" only in the Adjust preview text.

### D3. Movement history — **ANSWERED: a separate submenu, "Inventory History"**
- **Owner's words:** "do A but this is a separate submenu like Inventory History or something, where all the nitty gritty will be displayed. Inventory submenu will only display high level overview."
- **So:** `Inventory` becomes a nested sidebar parent with two children, **Overview** (`/inventory`: tiles, the weight table, Receive, Adjust, the threshold) and **History** (`/inventory/history`: every movement). The overview shows no per-movement detail at all, and carries no history dialog.
- **History page:** a table of every movement, newest first, grouped under day headings: when, spool (material + color), kind (`Receive` / `Count` / `Used` / `Restored`), the grams as a signed figure, the order it came from (buyer and quote number, read from the quote while it exists, else the stored `label`), and who (role). Filters: search, spool, kind, date range. Read-only, no write path, so it adds no merge risk; the movement already stores quote, time, role and label.
- **Shape to copy, not invent:** the nested parent is the **Calculator nest** (`CALCULATOR_NAV_CHILDREN`, `app/(shop)/calculator/[[...kind]]/page.tsx`, `calculatorKindFromPathname` / `sectionFromPathname` in `lib/section-path.mjs`, client path state like `calculatorKind`), minus the role gate (both roles see both children).
- **Orbyn:** two counterparts. (1) `config/nav.ts` nests entries under a parent with `items: [{ title, url }]` (Products: All Products / Storefront / Add Product), which is the sidebar shape. (2) `activity/page.tsx` is the history feed: events grouped today / yesterday / this week, a coloured category dot, icon, actor, target, relative time, plus a search box. Copy the day grouping, the dot (one tone per kind) and the search; not the mock events. Orbyn's inventory page itself has no history.
- **Why a table, not Orbyn's card feed:** the owner asked for "the nitty gritty", which means scanning and filtering many rows by spool and kind; a feed of sentences does not filter well.

### D4. Where the tick gets grams
- **Options:** (a) `applyProductionPrints` resolves pieces itself; (b) the blob resolves and passes data in; (c) a second `applyInventory...` call beside it.
- **Recommendation: (b), data not callbacks.** `setProductionPrints` already builds each owner; it also builds `owner.pieces = piecesForKeys(quote, keys, deps)` (pure, in `lib/domain-inventory.mjs`, deps are the existing `lineColorParts` / `findProduct`). `applyProductionPrints` then appends movements for the keys it actually adds or removes, in the same function that changes `completedPrints`, so there is one entry point and the two cannot drift on a device (spec section 4).
  - Against (a): `domain-production-prints.mjs` has no product or color access today and should stay flat and injectable.
  - Against (c): two calls that must stay paired is the drift the spec rules out.
- **Orbyn:** none (no consumption). The shape to borrow is `setStock(id, next)`: one mutator every UI path goes through.

### D5. Piece to spool match
- **Recommendation:** `colorId` first (carried on the piece, F2/F5), `materialId` + `hex` second (old quotes saved before `colorId`), else unmatched. Renaming or recoloring a library color later must not unmatch it.
- **Orbyn:** none; SKU id is the only key.

### D6. Completed orders
- **Options:** (a) apply the hook to every quote; (b) skip movements for a completed quote; (c) make Production refuse ticking a completed order.
- **Recommendation: (b) now, probe (c) in step 0.** A completed order's ticks are frozen server-side, so its reverse movement must not exist. First prove what a tick on a completed order does today (the Delivered fixture exists, `e2e/delivered-status-correction.spec.mjs`); if Production already refuses, (b) is a guard that never fires and says so in a test.
- **Orbyn:** none.

### D7. Where movements live, and what a 409 does to them
- **Recommendation:** movements stay in `state.inventory.movements` (spec). The 409 retry does **not** re-impose them (unlike `keepUnreadLibraryRows` for the library): adoption drops the tick and its movement together (F9), and the user sees the tick revert and re-ticks. Server merge is a union by `id`, so a behind page can never delete one.
- **Test it, do not assume it:** tick, force a conflict, assert tick and movement are both present or both absent, never one.
- **Orbyn:** none (client-only state).

### D8. Status and tiles
- **Recommendation:** mirror Orbyn's four tiles and three states, in kmlabs words: tiles `Tracked colors`, `In stock`, `Low`, `Out`; status `In stock` / `Low` (0 < g <= `warnGrams`) / `Out` (g <= 0). Same rule as Orbyn's `statusFor(stock, reorderPoint)` (`0` or less is Out, `<=` threshold is Low), with `warnGrams` shop-wide instead of Orbyn's per-row hash-derived reorder point. Tones follow the shop's `on` / `mid` / `off` vocabulary (In stock = on, Low = mid, Out = off), which is Orbyn's emerald / amber / rose in shop terms; do not paste Orbyn's classes. `statusTone` in `lib/status-tone.mjs` cannot be reused as is: it only knows order, payment and production words (`Paid`, `Done`, `Started`, ...) and returns `off` for anything else, so `Low` would read as `Out`. `inventoryStatus` returns its own tone.
- **Orbyn:** `StatTile` (icon chip + label + value) and `statusStyles` in the inventory page. Not `components/stat-card.tsx`: that card is a trend card (`+3.2%`) and inventory has no trend.
- **Shipped pattern:** `MetricCard` in `components/shop/orders-panel.tsx` (~759), the shop's own summary card. Check whether it can be shared before writing a fourth copy.

### D9. Adjust (count) and Receive
- **Recommendation:** Adjust sets an **absolute** weight (a scale reading) and shows the delta, like Orbyn: `-120 g · new weight 880 g`. Drop Orbyn's `-` / `+` steppers (a 1 g step is useless). Receive is a separate dialog: color `Select` (all library colors) + grams, **prefilled with that spool's `netGrams`** so one spool is one click; it creates the row (D1). It says so when the chosen spool has no library colors yet. Both are in-app Dialog/Popover, never `window.confirm` (user preference).
- **Orbyn:** `AdjustStock` (Popover: name, number input, delta line, "Update stock") and the **Add stock** `Dialog` (product `Select` + quantity, Cancel / submit). Both map directly; only the steppers and the units change. Orbyn clamps to `>= 0` and floors to integer; keep both.

### D10. Threshold field and Set
- **Recommendation:** as the spec: text field "Low weight at (g)" + **Set** in the header actions; draft is local panel state; Set is the only write; disabled when empty, not a whole number >= 1, or equal to the saved value. Stored as `state.inventory.warnGrams`; a page with no key keeps the stored value; absent everywhere = 250.
- **Orbyn:** no counterpart. The per-row `reorderPoint` column is the concept we replace with one value, and `PageHeader` children (the right-aligned action slot with `h-9` buttons) is where its Import / Export / Add stock sit. Put threshold + Set + **Receive** there; drop Import and Export.
- **Shipped pattern:** each shop panel owns its header: an `h2 text-lg font-semibold tracking-tight` row inside the panel (`MaterialsPanel`, `OrdersPanel`), not a shared `PageHeader`. Do the same; the threshold, Set and Receive controls sit on that row.

### D11. Section placement and nav (revised for D3)
- **Recommendation:** nested sidebar parent **after Materials** (icon from the shop's Remix set, e.g. `RiStackLine`) with children Overview and History. Because of the child, `/inventory/history` cannot come from the dynamic `[section]` segment alone: add `app/(shop)/inventory/[[...view]]/page.tsx` the way `calculator/[[...kind]]` is done (one segment allowed, anything else `notFound()`, `overview` redirects to `/inventory`), extend `sectionFromPathname` with a `/inventory/history` case, and add `INVENTORY_NAV_CHILDREN` beside `CALCULATOR_NAV_CHILDREN`. Both roles, no role gate.
- **Orbyn:** `config/nav.ts` puts `Inventory` (`IconPackages`) next to the catalog entries (Products / Categories); Materials is our catalog sibling, so adjacent matches that grouping. Nested parents there use `items: [{ title, url }]`.
- **Risk:** the Calculator nest has its own deep-link clamp, soft-nav rule and tests (`calculator-access-nest`); inventory reuses the path helpers but not the role clamp. A test pins `/inventory`, `/inventory/history`, and that `/inventory/x` is not a section.

### D12. Brand — **ANSWERED: removed for v1, revisit in a later version**
- **Owner's words:** "Remove the brands for now. revisit in another version." (Asked for in the first message: "maybe add origin or brand (ex. polymaker, makerlab, bambulab etc)".)
- **So:** no brand column, no brand box in Receive, no brand on a movement, no brand filter. The library has no brand field (spool keys: `id`, `name`, `colors`, `netGrams`, `spoolPrice`) and this plan adds none.
- **Kept open for the later version:** the row key is `materialId` + `colorId` and does not mention brand, so adding it later does not rewrite a stored movement. The one real question to answer then is whether the shop holds the same material and color from two brands at once, because Production cannot tell which brand's spool was loaded: if yes, brand cannot be part of the row's identity without a rule for which row a ticked piece draws from.
- **Orbyn:** the Inventory table has a **Category** column (plain text next to the SKU) and no brand; nothing to copy for v1.

## 3. Hold constants

- `npm test` floor: **1169** (this branch, `c6a3017`). Re-derive; raise only with new coverage.
- Every new test file is named in `package.json` `test:unit`.
- New servable modules go in `PREBUILD_MODULES` only, then `npm run pg:sync` once if `pg:dev` is up. Exports are auto-imported by exact name: check collisions (candidates: `inventoryView`, `onHandGrams`, `piecesForKeys`, `consumeMovements`, `mergeInventory`).
- **Both whitelists** must name `inventory` (`normalizeState` and the per-field normalizer), or the save reply drops it (the categories bug).
- Peel typography: `cardHeadClass` / `fieldLabelClass` from `quotation-panel.tsx`. Panels never import costing or `commit`.
- Test-first, each seen red: break the union, break the idempotent id, break the completed guard, watch each fail.

## 4. File map

| File | Responsibility |
|---|---|
| `lib/domain-inventory.mjs` (new) | `onHandGrams`, `piecesForKeys`, `consumeMovements` / `reverseMovements` (deterministic ids), `inventoryStatus` (status + tone), `trackedRows`. Flat, no DOM. |
| `lib/domain-production-prints.mjs` | `applyProductionPrints` appends movements for the keys it adds / removes; skips completed (D6). |
| `lib/view-production.mjs` | `one()` also returns `partKey` and `colorId` (not in `piecePrintKey`). |
| `lib/shop-model.mjs` | `mergeInventory` (union by id, `warnGrams` rule); `normalizeInventory`; whitelist in `normalizeState`. |
| `lib/state.ts` | `writeState` composes `mergeInventory`. |
| `lib/sync.mjs` | nothing for movements (D7). |
| `lib/view-inventory.mjs` (new) | `inventoryView(state, ui)` snapshot for both pages: overview (tiles, rows, `notDeducted`) and history (day-grouped movements, filters). |
| `components/shop/inventory-panel.tsx`, `inventory-history-panel.tsx` (new) | dumb UI; intents `receive`, `adjust`, `setWarn`, history filters. |
| `app/(shop)/inventory/[[...view]]/page.tsx` (new) | the `/inventory/history` child, modeled on `calculator/[[...kind]]`. |
| `components/shop/shop-shell.tsx`, `kmlabs-shop.ts`, `shop-nav.ts` (`INVENTORY_NAV_CHILDREN`), `app-sidebar.tsx`, `lib/section-path.mjs`, `webapp/index.html` (`TABS`, `setProductionPrints`, intents) | wiring. |
| `scripts/prebuild.mjs`, `package.json` | `PREBUILD_MODULES`, `test:unit`. |
| `docs/superpowers/specs/2026-12-06-inventory-design.md`, `AGENTS.md` | updated in the same commit as the behavior (D1 changes the spec's data model). |

## 5. Tasks (each: red test, see it fail, code, green, `npm test`)

### Task 0: probes (read-only, no code)
- [ ] On the e2e copy: tick then untick a piece on a **completed** order. Record whether Production refuses (D6).
- [ ] On the e2e copy: tick a saved record's piece while a second device writes first. Record whether the tick survives the 409 (F9/D7).
- [ ] Reconcile: for each quote in `test-data/shop-copy.json`, does the sum of `piecesForKeys` grams over all its keys equal the quote's own grams (`quoteGrams` source)? A mismatch is a resolver bug, found before any code writes movements. Prove the check can hit a known case first.

### Task 1: pure rules
- [ ] `piecesForKeys`: per-unit grams x piece qty; `per_batch` via `productionPieceShare` (F4); a color-set piece uses its set's qty; text piece = part grams (F3); duplicate keys summed (F6); no parts / no color / untracked color -> listed as not deducted, no grams (F8, D1).
- [ ] Match `colorId` first, `materialId`+`hex` fallback (D5); renaming a library color still matches.
- [ ] `consumeMovements` / `reverseMovements`: deterministic ids `consume:{quoteId}:{printKey}:{n}` (G8); re-save makes none; untick -> `reverse`; re-tick -> a new `consume`.
- [ ] `onHandGrams`, `inventoryStatus` at exactly `warnGrams` (Low) and `0` (Out); a changed `warnGrams` applies to every row.

### Task 2: merge and normalize
- [ ] `mergeInventory`: movements union by `id`; a stale payload without `inventory` keeps stored; two concurrent sets both survive; `warnGrams` last-write-wins, absent keeps stored.
- [ ] G4: a stale `completedPrints` list from a behind page leaves on-hand unchanged.
- [ ] `inventory` named in both whitelists; a save round-trips it.

### Task 3: the tick hook
- [ ] `piece()` returns `partKey` and `colorId`; assert **no existing `piecePrintKey` changes** (golden keys from the copy).
- [ ] `applyProductionPrints` writes movements with the `completedPrints` change in one call; completed quote -> none (D6).
- [ ] Blob `setProductionPrints` builds `owner.pieces`; paid and unpaid orders both deduct.
- [ ] 409 test (D7): tick and movement stay together.

### Task 4: view-model, panel, wiring
- [ ] `inventoryView(state, ui)` returns `{ page: "overview" | "history", overview, history }` (one export, collisions): overview = tiles, rows (Material, Color, Weight; search and status filter), `notDeducted` count; history = movements newest first with day groups and the filters from D3. Overview carries no movement detail.
- [ ] `InventoryPanel` (overview): header row with threshold + Set + Receive; four tiles; search + status `Select`; table; Adjust popover; Receive dialog. `InventoryHistoryPanel` (history): search, spool / kind / date filters, the day-grouped table. Both tolerate a snapshot from an older blob (default new arrays).
- [ ] Nested wiring (D11): `SHOP_SECTIONS` += `"inventory"`, `INVENTORY_NAV_CHILDREN`, `app/(shop)/inventory/[[...view]]/page.tsx`, `sectionFromPathname` for `/inventory/history`, the sidebar parent, `TABS`, shell mount, bridge; `PREBUILD_MODULES`; `pg:sync`. Test: `/inventory`, `/inventory/history` resolve; `/inventory/x` does not.
- [ ] History tests: includes every kind (receive, count, used, restored); a deleted quote's movement still lists, labelled from the stored `label`; newest first; each filter narrows; empty state.

### Task 5: browser proof (`e2e/inventory.spec.mjs`, own port)
- [ ] Receive a color, tick a color set in Production, see the on-hand drop by the piece grams, reload, still there; untick, restored; Set the threshold and see status flip. Open Inventory > History and see the `Used` then `Restored` rows for that order. Broken deliberately once to watch it fail.
- [ ] Add to `e2e:*` notes in `AGENTS.md`; not in `npm test`.

### Task 6: docs and gap check
- [ ] Update the spec (data model without `items`, D1; units, D2), `AGENTS.md`, `docs/deferred-edit-conflicts.md` (movements union; opposite-direction race, G8).
- [ ] `/gap-check` before anything else starts.

## 6. Risks

| Risk | Handling |
|---|---|
| Resolver grams disagree with the quote's own grams | Task 0 reconcile before code writes movements |
| Tick and movement drift on a conflict or a completed order | D6, D7 tests; both falls are red tests |
| Changing a print key un-ticks finished work | F5; golden-key test |
| Untracked color silently never deducts | `notDeducted` count in the header, named, not hidden |
| Deleting a library color leaves an unnamed row | `Removed color` row from the movement's own label |
| G10 (qty edited after a tick) | left to user discretion, per the spec; fix with Adjust |
| 7 of 8 library spools have no colors, so they cannot be tracked | the Receive dialog names the reason and points to Materials; Inventory never creates a library color |
| The nested route copies the Calculator nest and its clamp rules | reuse the path helpers only; a path test pins `/inventory`, `/inventory/history`, `/inventory/x` |
| Brand is asked for again | deferred (D12); the row key `materialId` + `colorId` is untouched, so a later version can add it |

## 7. Not in this plan

Brand or origin (D12, a later version), purchase orders, supplier data, syncing Materials' per-color in-stock flag, CSV import/export, backfilling past production, a reconcile for G10, any live-shop write.
