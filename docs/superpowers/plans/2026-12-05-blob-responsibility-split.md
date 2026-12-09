# Blob responsibility split

**Default read = this file only for shipped status.** Done log (slices 1–3,
4.1, seam map):
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.history.md` —
open **only** if verifying what already landed.

| | |
|---|---|
| Last sync | **2026-12-09** (tree check) |
| Status | Slices **1–3 + 4.1 shipped**. Open **4.2–4.4** moved to `docs/deferred-2026-12-09-open-work.md`. |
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

Detail → history.

---

## Open — Slice 4.2–4.4

**Moved** to `docs/deferred-2026-12-09-open-work.md` (serve `quote-print`,
extract `quote-model` + tests, docs, stop rule). Tree check 2026-12-09:
`lib/quote-print.mjs` exists but is not in `PREBUILD_MODULES`; blob still
duplicates print helpers and `normalizeQuote`; no `lib/quote-model.mjs`.

### Where the peel stops

After 4.4, **do not continue mechanically.** Rate slots, preset texts,
production/calendar scaffolding, quote-records (`findRecord` cluster) stay in
the blob unless a concrete bug or second consumer appears.
