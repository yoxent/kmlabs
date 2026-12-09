# Deferred open work (gathered 2026-12-09)

Still-valid leftovers after syncing against shipped code on
`refactor/blob-responsibility-split`. Not accepted product decisions until acted
on. Sources folded here: Quotation session follow-ups, unanswered first-order
items, blob split slices 4.2–4.4, and the edit-conflict reopen list.

Living merge / gap **reference** stays in `docs/deferred-edit-conflicts.md`
(AGENTS cites it). Built first-order behaviour stays in
`docs/superpowers/specs/2026-12-08-first-order-flow-tightening.md`. Blob done
log stays in
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.history.md`.

---

## Shop / Quotation

### Live migrate `009_file_name_customers.sql`

Dry-run / PGlite path done. **Live** migrate needs explicit `KMLABS_LIVE=1`.
Check first: `scripts/check-file-name-customers.mjs`.

### Calendar peel chip doubles

Still open. Products `#pn-*` fixed 2026-12-09 (visible React keeps `pn-<id>`;
`#plist` cleared under the peel). Calendar chips still exist twice
(`data-cal-*` on React grid + hidden vanilla `#calGrid`). Specs scope to
`[data-calendar-panel]`. Detail:
`docs/bugs/2026-12-08-products-peel-duplicate-ids.md`.

### Payments frozen after Quote Sent

Intentional after the paper-half freeze. Recording DP after send needs
reopen → Pending first. Revisit only if that friction is wrong for the shop.

### Paper → own invoice menu

The paper stays beside the Quotation editor. Moving it into its own invoice
menu needs a **new go-ahead** — do not start from this list alone.

### Optional: `impeccable detect` / shot

Quotation critique closed 2026-12-09 after `pg:dev` looks. A fresh detect/shot
is optional, not required to keep the critique closed.

### App version update banner (related, not Quotation)

`AppScript` reload-on-`clientSrc` is the built answer to
`docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md`. The
banner / `appVersion` stamp were never built; that spec stays open only if a
prompt is wanted instead of a reload.

---

## First-order / Calculator (accepted deferrals — not build tickets)

From `2026-12-08-first-order-flow-tightening.md` close-out / Notion page 02.
Reopen only on the trigger named.

1. **Monthly kWh total** — wait for a real electricity bill (or a tariff change
   that makes the comparison worth redoing). Measured draw + product-card kWh
   stay as built.
2. **Ads on the Orders screen** — ledger + share stay on the Calculator Ads
   card only. Reopen if the shop looks for ad spend while working an order.
3. **§5.2 note** — file `docs/bugs/` only if `onHandGrams` reads null for a
   colour the ledger has tracked. Not observed.

---

## Edit conflicts / concurrency

Living gap text: `docs/deferred-edit-conflicts.md`. Mechanism confirmed;
product `rev` **not** built. **Deferred again 2026-12-08** until two people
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

Shipped merges the living doc does not yet name in "What protects edits today":

- `mergeCategories` (write-list-wins)
- `mergeCustomerNames` / `mergeCustomerAliases` (Customers directory)
- `mergeAdWeeks` (`lib/domain-ads.mjs`; keep unread weeks)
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

## Blob responsibility split — slices 4.2–4.4

Verified 2026-12-09: slices **1–3 + 4.1 shipped**; `lib/quote-print.mjs`
exists but is **not** in `PREBUILD_MODULES` / `buildApp`; blob still has local
`normalizePrintTexts` / `migrateLegacyPrintText` / `normalizeQuote` (~4378+);
no `lib/quote-model.mjs`. Plan stub:
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.md`.

1. **4.2** Serve `quote-print.mjs` (prebuild + `buildApp` + client-modules pin);
   delete blob copies; print-text parity matrix. Do **not** export
   `normalizePrintTexts` from `quote-model` (name collision with `quote-print`).
2. **4.3** Add `lib/quote-model.mjs` — `todayISO`, cost/colour/overflow
   normalizers, `lineDiscountText`, `normalizeQuote(q, uid)`,
   `normalizeQuoteLine(l, uid)`; call sites pass `uid`; `createSync` gets
   `q => normalizeQuote(q, uid)`; `tests/quote-model.test.mjs`.
3. **4.4** Docs: AGENTS module list; close plan into history.

**Stop after 4.4.** Rate slots, preset texts, production/calendar scaffolding,
quote-records stay in the blob unless a concrete bug or second consumer
appears.

Gate: hashed prebuild write, rewrite guards, `npm test`, live `pg:dev` :3999.
Parity: stub `uid` + fixed `todayISO`, diff vs HEAD over
`test-data/shop-copy.json` + legacy matrix. Pay-off left: **`normalizeQuote`
schema tests**.
