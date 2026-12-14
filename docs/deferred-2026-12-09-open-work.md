# Deferred open work

Re-synced **2026-12-10** against the shipped tree (HEAD includes blob 4.4,
rate-bar portals, print-energy scrub). Not accepted product decisions until
acted on. Sources: Quotation session follow-ups, first-order close-out,
edit-conflict reopen list.

Living merge / gap **reference**: `docs/deferred-edit-conflicts.md` (AGENTS
cites it). Built first-order behaviour:
`docs/superpowers/specs/2026-12-08-first-order-flow-tightening.md`. Blob status:
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.md` (complete;
stop rule there). Architecture ledger (roadmap closed):
`docs/ui-ux-and-architecture-plan.md`.

---

## Shop / Quotation

### `migrations/010_custom_print_fee.sql` — needs owner approve before live migrate

Merge to `main` stays blocked until the owner approves this migration: a deploy
runs `migrate.mjs` **before** `next build`. Measured on a throwaway PGlite from
live revision 8876: **no quote's fee rises**, two fall (KM00012 ₱90→₱0,
KM00011 ₱45→₱15), book −₱120. Both were presets charged as custom; both were
fully paid at the higher figure, so after the run they read overpaid by ₱90 and
₱15. No invoices on either server. The four early-phase quotes written
`customFee: 0` do not move. UI verify for the related print-fold / Overview work
finished 2026-12-14 (`docs/pending-2026-12-14-overview-ui-verify.md` deleted).

### Payments frozen after Quote Sent — closed 2026-12-13

Closed 2026-12-13: every saved quote is editable in every status, and a write's
record wins the merge (`tests/shop-model.test.mjs`, `tests/sync-controller.test.mjs`).
The Pending confirm that outlived the freeze was cut the same day: no guard answers
anything but false, so a Quote Sent order going back to Pending moves with no
question, and `quoteSentFrozen` (its only reader) went with it. Copy and Download
never consulted it — they put the file out and change nothing. The old freeze test
and its browser spec were deleted with the rule.

### Paper → own invoice menu — hybrid built 2026-12-10

Built: the **Invoices** section lists issued bills (`state.invoices`, frozen at
issue, `INV` series) and hands out a read-only copy with Print. Spec:
`docs/superpowers/specs/2026-12-10-invoices-section.md`.

Still deferred: **moving** the paper out of Quotation. The paper stays beside
the editor. That move needs a **new go-ahead** — do not start from this list
alone.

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
Shipped and staying: measured draw + product-card kWh (`printerDrawWatts`);
weekly ads ledger on the Calculator Ads card (`lib/domain-ads.mjs` /
`mergeAdWeeks`). A Calculator **monthly print-kWh** readout was tried and
**fully removed** 2026-12-10 (helpers + UI + tests) — do not rebuild from this
list. Reopen only on the trigger named.

1. **Ads on the Orders screen** — ledger + share stay on Calculator only
   (no Orders surface). Reopen if the shop looks for ad spend while working an
   order.
2. **§5.2 note** — file `docs/bugs/` only if `onHandGrams` reads null for a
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

### Doc sync on `deferred-edit-conflicts.md` — merge names done 2026-12-10

"What protects edits today" now names `mergeCategories`,
`mergeCustomerNames` / `mergeCustomerAliases`, and `mergeAdWeeks`. The quote
cost/status helpers and the inventory pairing notes were already there. Nothing
else is owed here: the token-size estimates this item used to ask for were
removed from that file in the 2026-12-09 prune, so there is nothing to refresh.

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
`is-draggable` + peel `#calGrid` clear; Products + Calculator peels portal under
`#rateHeader` like Materials (`#productsReactHost` / `#calculatorReactHost`);
monthly print-kWh helpers removed.
