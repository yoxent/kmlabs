# Blob responsibility split

**Default read = this file only for shipped status.** Done log (slices 1–3,
4.1, seam map):
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.history.md` —
open **only** if verifying what already landed.

| | |
|---|---|
| Last sync | **2026-12-10** (slice 4.2) |
| Status | Slices **1–3 + 4.1 + 4.2 shipped**. Open **4.3–4.4** in `docs/deferred-2026-12-09-open-work.md`. |
| Pattern | `docs/react-and-agent-guidelines.md` §3 — blob owns effects; pure → `lib/*.mjs` |
| Rejected | Notion `webapp/scripts/{tab}.js` (UI/UX plan Not doing) |

**Goal:** move remaining *pure* responsibilities out of `webapp/index.html` with
no behaviour change. Effects stay in the blob.

---

## Shipped (verified in tree)

| Slice | Module / seam | Evidence |
|---|---|---|
| 1 / 1b | `lib/quotation-social.mjs` | in `PREBUILD_MODULES` + `buildApp`; `tests/quotation-social.test.mjs`; views import shared helpers |
| 2 | `lib/display-format.mjs` | prebuild + `tests/display-format.test.mjs`; named in `AGENTS.md` shop-client list |
| 3 | `lib/view-product-breakdown.mjs`, `lib/status-tone.mjs` | prebuild + unit tests; in `AGENTS.md` |
| 4.1 | number helpers on `shop-model` | exports `formatQuoteNumber`, `quoteNumberValue`, `migrateQuoteNumber`, `nextSeriesNumberFor`; blob keeps `nextSeriesNumber(test, exceptId)` wrapper only; views import `migrateQuoteNumber` — no local copies |
| 4.2 | `lib/quote-print.mjs` | in `PREBUILD_MODULES` + `buildApp`; blob copies deleted; client auto-imports `normalizePrintTexts` / `migrateLegacyPrintText`; pins `tests/quote-print.test.mjs`, `tests/custom-print-fee.test.mjs` |

Detail → history.

---

## Open — Slice 4.3–4.4

**Moved** to `docs/deferred-2026-12-09-open-work.md` (extract `quote-model` +
tests, docs, stop rule). Blob still has `normalizeQuote`; no
`lib/quote-model.mjs`. Do not re-export `normalizePrintTexts` from
`quote-model`.

### Where the peel stops

After 4.4, **do not continue mechanically.** Rate slots, preset texts,
production/calendar scaffolding, quote-records (`findRecord` cluster) stay in
the blob unless a concrete bug or second consumer appears.
