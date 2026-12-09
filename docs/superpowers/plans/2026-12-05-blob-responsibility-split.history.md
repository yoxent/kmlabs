# Blob responsibility split — done history

**Load only when verifying what already landed.** Shipped status (complete):
`docs/superpowers/plans/2026-12-05-blob-responsibility-split.md`.

---

## Done (compact)

| When | What |
|---|---|
| Slice 1 | `lib/quotation-social.mjs` — `SOCIAL_PLATFORMS`, `quoteSocialList`, `quoteSocialFilled`, `socialPlatformIconSvg`, `customerSocialCell` |
| Slice 1b | Views share social helper; `blankWhenEmpty: false` for Customers search; `socialRowsComplete` gates Add |
| Slice 2 | `lib/display-format.mjs` — `moneyOrDash`, `cents`, `displayedLines`, `gramsLoose`, `quoteGrams`, `quoteMinutes`, `tightUnits`, `hoursShort`; dropped unused `pctOrDash`/`nnum`; views + quote-renderer import shared module |
| Slice 3 | `lib/view-product-breakdown.mjs` (`breakdownRowsFor`, `productDisplayTotals`) + `lib/status-tone.mjs`; view copies deleted |
| Slice 4.1 | Quote number helpers exported from `shop-model.mjs` (`formatQuoteNumber`, `migrateQuoteNumber`, `quoteNumberValue`, `nextSeriesNumberFor`); five view copies + blob locals deleted. Blob keeps `nextSeriesNumber(test, exceptId)` → `nextSeriesNumberFor(state.quotes, …)`. Verified in tree 2026-12-08. |
| Slice 4.2 | Served `lib/quote-print.mjs` (`normalizePrintTexts`, `migrateLegacyPrintText`); blob mirrors deleted; client auto-import via `%%MODULE_IMPORTS%%`. 2026-12-10. |
| Slice 4.3 | Served `lib/quote-model.mjs` (`todayISO`, cost/colour/overflow helpers, `normalizeQuote`/`normalizeQuoteLine` with `uid`, `lineDiscountText`); blob copies deleted; `createSync` wraps `normalizeQuote(q, uid)`; pins `tests/quote-model.test.mjs`. 2026-12-10. |
| Slice 4.4 | Docs close: `AGENTS.md` names `quote-model` + print-helper collision rule + peel stop; plan marked complete; deferred open-work drops the open 4.4 ticket. 2026-12-10. |

### Why slice 4 was narrowed (kept with 4.1)

Moving the whole quotation-model block was ~2% of the blob with one consumer.
What paid: six drifted number-helper copies → one `shop-model` export (4.1);
then `normalizeQuote` schema suite on `quote-model` (4.3). Factory wrapping for
`uid` was rejected — pass `uid` at call sites instead.

---

## Seam map (line counts from `webapp/index.html` @ 2026-12-05, script 3861–19081)

| Banner | Lines | Size | Class | Target module |
|---|---|---|---|---|
| formatting | 3950–3990 | 40 | pure | `display-format.mjs` (done) |
| shared pricing | 3990–4001 | 11 | pure | (already `shop-model`) |
| state | 4001–4202 | 201 | ctx | `client-state.mjs` (last; not pursued) |
| quotation model | 4202–4725 | 523 | ctx (3 functions) | slice 4 → `quote-model.mjs` / `shop-model` |
| customer orders | 4725–5063 | 338 | ctx | `quote-records.mjs` (out of scope after slice 4 stop) |
| cross-device sync | 5063–5134 | 71 | effects | `lib/sync.mjs` extension |
| rate slots | 5134–5705 | 571 | ctx | stays (stop rule) |
| customers refresh | 5705–5880 | 175 | effects | stays |
| tab switching | 5897–7978 | 2081 | effects | stays |
| input rendering | 7978–8588 | 610 | effects | stays |
| material color modal | 8588–8997 | 409 | effects | stays |
| product math | 9040–9135 | 95 | pure | `view-product-breakdown.mjs` (done) |
| preset printed texts | 9135–9789 | 654 | ctx + effects | stays (stop rule) |
| product event handling | 9789–10784 | 995 | effects | stays |
| quotation preview | 10889–12060 | 1171 | pure-ish (canvas) | `quote-renderer.mjs` (done elsewhere) |
| line colour picker | 12060–12999 | 939 | effects | stays |
| quotation image | 12999–13174 | 175 | effects | stays |
| quotation wiring | 13174–14305 | 1131 | effects | stays |
| production line | 14483–16215 | 1732 | effects | stays |
| delivery calendar | 16215–16616 | 401 | effects | stays |
| drag chip | 16616–17552 | 936 | effects | stays |
| confirm modal | 17552–17782 | 230 | effects | stays |
| rate-slots dialog/guard | 17782–17850 | 68 | effects | stays |
| access gate | 17787–18178 | 391 | effects | stays |
| order item colour picker | 18178–18723 | 545 | effects | stays |
| init | 18723–19081 | 358 | effects | stays |

Original order: socials → display formatting → product breakdown → quotation model → quote records → effects not in scope.

Each slice: `PREBUILD_MODULES`, unit test in `scripts["test:unit"]`, delete blob bodies, `npm test`, live load on `pg:dev` :3999.

---

## Slice 3 — product breakdown (detail)

Moved `breakdownRowsFor` and `productDisplayTotals` to
`lib/view-product-breakdown.mjs` (imports `cents`/`displayedLines` from
`display-format.mjs`), and `statusTone` to `lib/status-tone.mjs`. The review
split `statusTone` out because the Customers and Production views would
otherwise import a "product breakdown" module for a badge tone; the plan's
seam map grouped the three only because they sat next to each other in the
blob. `lib/view-products.mjs` had its own copy of the two breakdown helpers and
both `view-customers.mjs` and `view-production.mjs` had their own `statusTone`;
all four copies are gone. Prebuild serves both modules and rewrites the blob,
Products, Customers and Production imports to versioned URLs, failing the build
if a rewrite does not land.

`productDisplayTotals` returns `rows` as well as `lines`/`total`: the view model
pairs each amount with its label, and the blob only reads `lines`/`total`, so
one shape serves both without changing a printed value. Output was compared
against the pre-move bodies across normal, loss, named-other and rounding cases.

---

## Slice 2 — display formatting (detail)

Moved `moneyOrDash`, `cents`, `displayedLines`, `pctOrDash`, `gramsLoose`,
`quoteGrams`, `quoteMinutes`, `tightUnits`, `hoursShort`, `nnum` to
`lib/display-format.mjs`, bodies unchanged; `dom.mjs` is the only import.
`pctOrDash` and `nnum` were then removed from the module and its tests — a
search of `lib/`, `webapp/`, `components/`, `app/` and `tests/` found no
caller, so they would only have been dead exports in the client import block.
`lib/view-products.mjs` and `lib/view-production.mjs` dropped their local
copies and import the shared module, so the same name cannot drift between the
blob and a view. Prebuild serves the module and rewrites both view imports to a
versioned URL, failing the build if either rewrite does not land.
`lib/quote-renderer.mjs` used to receive `tightUnits` through its dependency
bag because the blob owned it; it now imports it from the module, so the blob,
the renderer and the renderer test no longer carry that parameter. Every output
string was compared against the pre-move bodies across a numeric grid before
the blob copy was deleted.

---

## Slice 1 — quotation socials (detail)

Moved `SOCIAL_PLATFORMS`, `quoteSocialList`, `quoteSocialFilled`,
`socialPlatformIconSvg`, `customerSocialCell` to `lib/quotation-social.mjs`.

### Slice 1b — views share the social helper

`lib/view-customers.mjs` and `lib/view-quotation.mjs` now import
`SOCIAL_PLATFORMS` / `quoteSocialList` from `lib/quotation-social.mjs`; their
local copies are gone. Prebuild rewrites that import to a versioned URL in both
served modules and fails the build if the rewrite does not land.

One option was added rather than two behaviours kept: `quoteSocialList(q, {
blankWhenEmpty: false })`. The Customers table passes it because it never had a
blank fallback, and inventing one there would make its search match the word
"Facebook" for every quote with no socials. The editor keeps the default blank
row so there is always a field to type in.

`socialRowsComplete(list)` in the same module gates the Add control while any
row has an empty handle: the quotation card (blob and React panel both), plus
the public order form's Add. The blob handlers re-check it, so a stale button
cannot append a blank row. Removing a row stays allowed.

Before/after snapshot across nine quote shapes (no `socials` key, empty list,
empty list plus legacy handle, legacy handle only, one row, unknown platform,
string entry, blank row, three rows) differed only on two shapes the normalizer
cannot produce: a string entry, and `socials: []` with a legacy `socialHandle`.
Both now read the way the stored record would after `normalizeQuote`.
