# Deferred open work

Re-synced **2026-12-10** against the shipped tree (branch
`ops/live-migrate-009`; blob split plan complete through 4.4). Not accepted
product decisions until acted on. Sources: Quotation session follow-ups,
first-order close-out, edit-conflict reopen list.

Living merge / gap **reference**: `docs/deferred-edit-conflicts.md` (AGENTS
cites it). Built first-order behaviour:
`docs/superpowers/specs/2026-12-08-first-order-flow-tightening.md`. Blob status:
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.md` (complete;
stop rule there).

---

## Shop / Quotation

### Payments frozen after Quote Sent

Still true in code: `quoteSentFrozen` / `sentQuoteBlocksEdit` lock fees,
specials, and payments with the paper half (`tests/commercial-freeze.test.mjs`,
`e2e/commercial-freeze.spec.mjs`). Recording DP after send needs reopen →
Pending first. Revisit only if that friction is wrong for the shop.

### Paper → own invoice menu

Not built. The paper stays beside the Quotation editor. Moving it into its own
invoice menu needs a **new go-ahead** — do not start from this list alone.

### Optional: `impeccable detect` / shot

Quotation critique closed 2026-12-09 after `pg:dev` looks. A fresh detect/shot
is optional, not required to keep the critique closed.

### App version update banner (related, not Quotation)

Still not built. `AppScript` reload-on-`clientSrc` remains the shipped answer to
`docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md`. The
banner / `appVersion` stamp exist only in that spec — reopen only if a prompt
is wanted instead of a reload.

---

## First-order / Calculator (accepted deferrals — not build tickets)

From `2026-12-08-first-order-flow-tightening.md` close-out / Notion page 02.
Shipped and staying: measured draw + product-card kWh; weekly ads ledger on the
Calculator Ads card (`lib/domain-ads.mjs` / `mergeAdWeeks`). Reopen only on the
trigger named.

1. **Monthly print kWh** — formula shipped as `printEnergyByMonth` /
   `printEnergyKwh` in `shop-model` (logged `production[].minutes` ×
   `printerDrawWatts` → kWh only; no tariff). **Not painted** on Calculator
   (UI removed 2026-12-10 — not needed on Machine). Costing stays Machine
   **₱/kWh** (`inputs.kwh`). Reopen UI only if the shop asks for an on-screen
   month total again.

2. **Ads on the Orders screen** — ledger + share stay on Calculator only.
   Reopen if the shop looks for ad spend while working an order.
3. **§5.2 note** — file `docs/bugs/` only if `onHandGrams` reads null for a
   colour the ledger has tracked. Still not observed; no bug file.

---

## Edit conflicts / concurrency

Living gap text: `docs/deferred-edit-conflicts.md`. Mechanism confirmed in
`writeState` / `createSync`; product field `rev` **not** built (no product
`rev` field in `shop-model`). **Deferred again 2026-12-08** until two people
edit products in the same week or a loss is reported.

### Product field-level concurrency (`rev`) — decisions before any code

1. **Collision UX.** Reject and show both values, take newer silently, or ask?
2. **Granularity.** Per product (cheap, coarse) or per field (expensive:
   quote / preview / canvas)?
3. **Backfill.** Existing products have no `rev`. What value, and is backfill
   safe while the app is running?
4. **Failure path.** A refused save must not lose typed work (`dirty` /
   `pullIsSafe`).

**Before building:** prove it happens in the shop (revision when someone says
"my change didn't stick"; check whether another device saved in between).

### Doc sync on `deferred-edit-conflicts.md` (still valid)

Shipped merges the living doc's "What protects edits today" still does not name
(verified present in code / `lib/state.ts` write path):

- `mergeCategories` (write-list-wins) — `shop-model.mjs`
- `mergeCustomerNames` / `mergeCustomerAliases` — `shop-model.mjs`
- `mergeAdWeeks` — `lib/domain-ads.mjs` (keep unread weeks)
- Quote helpers already used in AGENTS: `mergeQuoteCostSnapshots`,
  `mergeStatusDates`, and the inventory pairing notes

Also refresh the cost-estimate token sizes (blob / `shop-model` grew since
2026-11-19). Do this when next touching that file — not a product change.

### Accepted gaps (reopen only if shop loss) — stay documented in living doc

Filament/printer stale-delete resurrection; inventory `warnGrams` LWW;
Production tick/`savedAt` opposite-direction race; inventory payload growth
trigger (~1 MB). Preset-text resurrection already **accepted no fix**
(2026-12-07).

---

## Blob responsibility split — closed

Slices **1–3 + 4.1–4.4** shipped 2026-12-10 (4.4 = docs close). Living status +
stop rule:
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.md`. Done log:
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.history.md`.

**Do not reopen from this list.** Rate slots, preset texts, production/calendar
scaffolding, and quote-records stay in the blob unless a concrete bug or second
consumer appears.

Also shipped this arc (not open work): Inventory nav label **Stock**; shared
`RowActionsMenu` kebabs; Add Customer field chrome; calendar grab only when
`is-draggable` + peel `#calGrid` clear.
