# Blob responsibility split

**Default read = this file only for shipped status.** Done log (slices 1–3,
4.1–4.4, seam map):
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.history.md` —
open **only** if verifying what already landed.

| | |
|---|---|
| Last sync | **2026-12-10** (slice 4.4 — closed) |
| Status | **Complete.** Slices **1–3 + 4.1–4.4 shipped**. Do not continue mechanically. |
| Pattern | `docs/react-and-agent-guidelines.md` §3 — blob owns effects; pure → `lib/*.mjs` |
| Rejected | Notion `webapp/scripts/{tab}.js` (UI/UX plan Not doing) |

**Goal (met):** move remaining *pure* responsibilities out of `webapp/index.html`
with no behaviour change. Effects stay in the blob.

---

## Shipped (verified in tree)

| Slice | Module / seam | Evidence |
|---|---|---|
| 1 / 1b | `lib/quotation-social.mjs` | in `PREBUILD_MODULES` + `buildApp`; `tests/quotation-social.test.mjs`; views import shared helpers |
| 2 | `lib/display-format.mjs` | prebuild + `tests/display-format.test.mjs`; named in `AGENTS.md` shop-client list |
| 3 | `lib/view-product-breakdown.mjs`, `lib/status-tone.mjs` | prebuild + unit tests; in `AGENTS.md` |
| 4.1 | number helpers on `shop-model` | exports `formatQuoteNumber`, `quoteNumberValue`, `migrateQuoteNumber`, `nextSeriesNumberFor`; blob keeps `nextSeriesNumber(test, exceptId)` wrapper only; views import `migrateQuoteNumber` — no local copies |
| 4.2 | `lib/quote-print.mjs` | in `PREBUILD_MODULES` + `buildApp`; blob copies deleted; client auto-imports `normalizePrintTexts` / `migrateLegacyPrintText`; pins `tests/quote-print.test.mjs`, `tests/custom-print-fee.test.mjs` |
| 4.3 | `lib/quote-model.mjs` | in `PREBUILD_MODULES` + `buildApp`; blob copies deleted; call sites pass `uid`; `createSync` wraps `normalizeQuote(q, uid)`; pins `tests/quote-model.test.mjs`; no `normalizePrintTexts` re-export |
| 4.4 | docs close | `AGENTS.md` shop-client list names `quote-model` + collision/stop rules; plan marked complete; history + deferred open-work updated 2026-12-10 |

Detail → history.

---

## Where the peel stops

**Do not continue mechanically.** Rate slots, preset texts, production/calendar
scaffolding, quote-records (`findRecord` cluster) stay in the blob unless a
concrete bug or second consumer appears.
