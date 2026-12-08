# Blob responsibility split

**Default read = this file only.** Done log (slices 1–3, 4.1, seam map):
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.history.md` — open
**only** if verifying what already landed.

| | |
|---|---|
| Last sync | **2026-12-08** (tree check) |
| Status | Slices **1–3 + 4.1 shipped**. Open: **4.2–4.4** (serve `quote-print`, extract `quote-model` + tests, docs). Then stop. |
| Pattern | `docs/react-and-agent-guidelines.md` §3 — blob owns effects; pure → `lib/*.mjs` |
| Rejected | Notion `webapp/scripts/{tab}.js` (UI/UX plan Not doing) |

**Goal:** move remaining *pure* responsibilities out of `webapp/index.html` with
no behaviour change. Effects stay in the blob.

**Why staged:** one closure shares `state`/`ui`/DOM — classify before moving:
**pure** | **ctx** (pass state view) | **effects** (stay).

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

## NEXT — Slice 4.2–4.4 (quotation model remainder)

Still in blob (`webapp/index.html`, ~4277–4610): `todayISO`, `normalizeQuoteLine`,
cost/basis/history normalizers, **local copies of** `normalizePrintTexts` /
`migrateLegacyPrintText`, `normalizeQtyOverflow`, `normalizeLineColors`,
`normalizeQuote`, `lineDiscountText`.

| Kind | Still in blob | Notes |
|---|---|---|
| pure, id-free | normalizers above | 4.1 number helpers already gone from this block |
| pure, id-making | `normalizeQuote`, `normalizeQuoteLine` | take `uid` when extracted |
| state-bound | `nextSeriesNumber` wrapper, `nextQuoteNumber`, `rehomeTestQuoteNumbers`, `quoteDisplayNumber`, `newQuote`, `ensureCurrentQuote`, `suggestedUnitPrice`, totals helpers | **stay** |

`lib/quote-print.mjs` + `tests/quote-print.test.mjs` already exist (server/unit).
**Not** in `PREBUILD_MODULES` / `buildApp` — blob still duplicates the two print
helpers. No `lib/quote-model.mjs`, no `tests/quote-model.test.mjs`. Direct
`normalizeQuote` coverage is still only via effects (`hard-c-quotation`, sync
stubs).

### Remaining steps

1. ~~Number helpers → `shop-model`~~ (shipped → history)
2. Serve `quote-print.mjs` (prebuild list + `buildApp` block + client-modules
   pin); delete blob copies; print-text parity matrix
3. Add `lib/quote-model.mjs` — `todayISO`, cost/colour/overflow normalizers,
   `lineDiscountText`, `normalizeQuote(q, uid)`, `normalizeQuoteLine(l, uid)`;
   ~15 call sites pass `uid`; `createSync` gets `q => normalizeQuote(q, uid)`;
   `tests/quote-model.test.mjs` (key list, legacy migrations, malformed,
   stubbed `uid`)
4. Docs: `AGENTS.md` module list (incl. `quotation-social` / `quote-print` /
   `quote-model` as served); close this plan into history

Do **not** export `normalizePrintTexts` from `quote-model` (name collision with
`quote-print`). Gate: hashed prebuild write, rewrite guards, `npm test`, live
`pg:dev` :3999. Parity: stub `uid` + fixed `todayISO`, diff vs HEAD over
`test-data/shop-copy.json` + legacy matrix (rush fees, missing `payments`,
socials, malformed lines, cost shapes, qty overflow, colourways, print texts,
status migrations, pinned DP). `rehomeQuoteNumbers` mutates in place — wrappers
pass live objects.

Pay-off left: **`normalizeQuote` schema tests**. Relocation alone has one
consumer.

### Where the peel stops

After 4.4, **do not continue mechanically.** Rate slots, preset texts,
production/calendar scaffolding, quote-records (`findRecord` cluster) stay in
the blob unless a concrete bug or second consumer appears.
