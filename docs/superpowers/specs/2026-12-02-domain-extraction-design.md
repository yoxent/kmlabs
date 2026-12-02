# Domain extraction (Phase 2 step 4)

Date: 2026-12-02
Status: accepted (incremental)

## Problem

Client handlers both mutate `state` and drive the DOM (`toast`, `render*`).
That blocks unit tests without a browser and blocks peeling rate slots / views
into files. Step 5 already gave `commit(mutate?)`.

## Decision

Extract **pure state transitions** into `lib/domain/*.mjs`:

- Input: `state` (and small plain args).
- Output: a result object (`{ ok, reason, … }` or the mutated fields described).
- No DOM, no `commit`, no `toast`, no `localStorage`.

The client wraps: call domain → on success `commit()` → render/toast.

Shop **rules** stay in `lib/shop-model.mjs`. Domain orchestrates record
mutations that used to live only in the HTML script.

## Landed modules

Flat names (prebuild copies `lib/domain-*.mjs` → `public/`):

1. **`lib/domain-schedule.mjs`** — delivery date application (validation + mutate
   quote / open draft). Client keeps toast/render.
2. **`lib/domain-rate-slots.mjs`** — dirty check, restore working copy from
   stored slot, ensure product baseline, open-slot figure swap (state only).
   Dialogs and `syncRateBar` stay in the client until step 7 finishes the file
   move.
3. **`lib/domain-production-prints.mjs`** — print checkbox sync (completed
   prints ↔ production status ↔ colour-set schedule stamp/clear). Client
   precomputes per-owner keys + minutes; calendar board helpers
   (`setProductionSetDate`, capacity toasts) stay in the client.
4. **`lib/domain-quote-lines.mjs`** — quote line identity (`add` / `remove` /
   `applyLineProduct`). Client builds catalog seeds and fields.
5. **`lib/domain-colorways.mjs`** — colourway add/remove/qty/color +
   materialize/trim. Client resolves stock and supplies `parts` / `newWayId`.
6. **`lib/domain-products.mjs`** — catalog identity (add / insertDuplicate /
   remove) + name helpers (`findCatalogProduct` domain lookup; client
   `findProduct(id)` wrapper). Client builds seeds/`uid`/labor default and
   owns tombstone `localStorage` + `ui.open`. Order-form catalog lookup uses
   `findOrderCatalogProduct` (no collision with domain export). Spec:
   `docs/superpowers/specs/2026-12-02-domain-products-design.md`.
7. **`lib/domain-status.mjs`** — stamp / set track status / override date.
   Spec: `docs/superpowers/specs/2026-12-02-domain-status-design.md`.
   Production-prints imports shared stamp; Done→prints stays
   `completeAllPrints`.
8. **`lib/domain-line-fields.mjs`** — quote line quantity (parse, write,
   settle), the three discount fields (value, mode, scope), print text per
   part, and the line note. Imports `domain-colorways` for the quantity
   trim/overflow rules. Client keeps the caret, row refresh, `commit`,
   render, and the `setPrintTextForPart` name the preset test reads.
   Spec: `docs/superpowers/plans/2026-12-02-phase2-step4-domain-line-fields.md`.
   **This closes step 4.**

## Out of scope

- ~~Moving `sync/` (step 6)~~ **done** — `lib/sync.mjs` / `createSync`. Full `view/` tabs (step 7) still open.
- App Router stage **C** (needs view modules that can mount without the
  monolith)
- OrbynAdmin rebase / Look tokens (optional, separate)

## Verification

- Unit tests import domain modules directly.
- Client still calls the same user-visible paths; existing e2e smoke holds.
- Architecture plan marks step 4 **done** with all eight modules listed; next
  is step 7, not C (step 6 sync landed).
