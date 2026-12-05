# Blob responsibility split

**Goal:** move the remaining responsibilities out of the `webapp/index.html`
script into flat `lib/*.mjs` modules, following the peel pattern already in
`docs/react-and-agent-guidelines.md` §3. No behaviour change: same functions,
same call order, same output.

**Source of the requirement:** the KMLabs Notion engineering guidelines, §3
("Project structure: the peel pattern") — the blob owns effects; everything
pure belongs in a module. The Notion "`webapp/scripts/{tab}.js`" shape is still
rejected by `docs/ui-ux-and-architecture-plan.md` (Not doing) and is not used
here.

## Why this is staged, not a file move

The script is one closure: 651 top-level functions share `state`, `ui`, the DOM
refs and roughly 40 free helpers. A cut-and-paste of any cluster that touches
`state` would either duplicate the state object or need it injected. Each slice
below is therefore classified as:

- **pure** — takes arguments, returns values, no `state`/DOM (safe to move as-is);
- **ctx** — needs `state` (or a small `{ quotes, current }` view of it) passed in;
- **effects** — needs DOM, listeners, timers, or the network; stays last.

## Seam map (line counts from `webapp/index.html` @ 2026-12-05, script 3861–19081)

| Banner | Lines | Size | Class | Target module |
|---|---|---|---|---|
| formatting | 3950–3990 | 40 | pure | `display-format.mjs` |
| shared pricing | 3990–4001 | 11 | pure | (already `shop-model`) |
| state | 4001–4202 | 201 | ctx | `client-state.mjs` (last) |
| quotation model | 4202–4725 | 523 | ctx (3 functions) | `quotation-model.mjs` |
| customer orders | 4725–5063 | 338 | ctx | `quote-records.mjs` |
| cross-device sync | 5063–5134 | 71 | effects | `lib/sync.mjs` extension |
| rate slots | 5134–5705 | 571 | ctx | `rate-slots-client.mjs` |
| customers refresh | 5705–5880 | 175 | effects | stays |
| tab switching | 5897–7978 | 2081 | effects | stays |
| input rendering | 7978–8588 | 610 | effects | stays |
| material color modal | 8588–8997 | 409 | effects | stays |
| product math | 9040–9135 | 95 | pure | `view-product-breakdown.mjs` |
| preset printed texts | 9135–9789 | 654 | ctx + effects | `preset-texts.mjs` |
| product event handling | 9789–10784 | 995 | effects | stays |
| quotation preview | 10889–12060 | 1171 | pure-ish (canvas) | `quote-renderer.mjs` |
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

## Order

1. **quotation socials** — `lib/quotation-social.mjs` (done in this change).
   Pure; `esc` is the only dependency.
2. **display formatting** — `cents`, `displayedLines`, `gramsLoose`,
   `quoteGrams`, `quoteMinutes`, `tightUnits`, `hoursShort`, `moneyOrDash`
   → `lib/display-format.mjs` (pure; done in this change). `pctOrDash` and
   `nnum` were moved with the rest and then deleted: no module or call site
   used them.
3. **product breakdown** — `breakdownRowsFor`, `statusTone`,
   `productDisplayTotals` → `lib/view-product-breakdown.mjs` (pure; done in this
   change), leaving the HTML builders in the blob.
4. **quotation model** — `normalizeQuote*`, `quoteSocial*` consumers, number
   helpers. Requires a context argument for `state.quotes`/`state.current`;
   do it only after steps 2–3 prove the wiring.
5. **quote records** — `findRecord`, `savedQuotes`, sort/search helpers, with
   `quotes` passed in.
6. Effects clusters (tab switching, production, quotation wiring, drag,
   calendar) are **not** in scope: they are the blob's job per §3.

Each slice: new module in `PREBUILD_MODULES`, a `lib/*.test.mjs` file added to
`scripts["test:unit"]`, deletion of the moved bodies from the blob, then
`npm test` (prebuild → typecheck → unit) and one live page load on `pg:dev`
:3999.

## Slice 4 — quotation model (narrowed after review)

Status: step 1 (shared number helpers) done; steps 2–3 not started. Scope
narrowed: number helpers dedupe, schema tests; the rest of the peel stops here.

The block (`webapp/index.html` §quotation model, 4162–4614) holds 453 lines and
three kinds of function:

| Kind | Functions | What it needs |
|---|---|---|
| pure, id-free | `todayISO`, `normalizeCostSnapshot`, `normalizeCostBasis`, `normalizeCostHistory`, `normalizeLineColors`, `normalizeQtyOverflow`, `lineDiscountText`, `formatQuoteNumber`, `migrateQuoteNumber`, `quoteNumberValue`, `nextSeriesNumber` core | arguments only |
| pure, id-making | `normalizeQuote`, `normalizeQuoteLine` | `uid` for missing ids and special-request ids |
| state-bound | `nextSeriesNumber` wrapper, `nextQuoteNumber`, `rehomeTestQuoteNumbers`, `quoteDisplayNumber`, `newQuote`, `ensureCurrentQuote`, `suggestedUnitPrice` | `state.quotes`, `state.current`, `newestRateSetId()` |

`normalizePrintTexts` and `migrateLegacyPrintText` are already in
`lib/quote-print.mjs` (pure, tested, currently server-only); the blob keeps a
copy under a "keep in step" comment. Slice 4 serves that module and deletes the
copy rather than exporting a second definition.

### Why the review narrowed it

Moving 453 lines out of an 18,943-line file is a 2.4% size change with one
consumer: nothing outside the blob calls these functions, so relocation alone
buys no reuse. The parts that do buy something:

- **Number helpers are duplicated five times.** `formatRealQuoteCode` and
  `migrateQuoteNumber` are copied in `lib/view-calendar.mjs`,
  `lib/view-customers.mjs`, `lib/view-production.mjs`,
  `lib/view-quotation.mjs`, and privately in `lib/shop-model.mjs` (which already
  owns `quoteNumberOf`, `quoteNumberRank`, `lowestFreeQuoteNumber`). The blob
  holds a sixth copy plus `quoteNumberValue` and the series scan. Exporting one
  implementation from `shop-model.mjs` and pointing the six copies at it removes
  a real drift risk.
- **`normalizeQuote` is the record schema and has no direct test.** Every save,
  merge, and conflict path runs it; nothing asserts its key list, its legacy
  migrations (rush fee lift, legacy print text, missing `payments`), or that it
  drops unknown fields. The 1,061-test gate only reaches it through effects. One
  focused suite over the seed plus a malformed matrix is the part of this slice
  that pays for itself.

What does not pay: wrapping the id-making functions in a factory. Passing `uid`
as an explicit second argument at the 15 call sites (`normalizeQuote`,
`normalizeQuoteLine`) and binding it once for `createSync` is plainer than a
closure that hides which functions generate ids, and it keeps the save path free
of one more indirection. `rehomeQuoteNumbers(quotes, current)` and
`nextSeriesNumberFor(records, test, exceptId)` still take their state explicitly.

### Shape

1. `lib/shop-model.mjs` gains the number helpers (`formatQuoteNumber`,
   `migrateQuoteNumber`, `quoteNumberValue`) and `nextSeriesNumberFor`, plus the
   series scan; the five copies in views and the blob's local definitions are
   deleted. No new module; no call-site renames in the blob because prebuild
   auto-imports by exact name (`nextSeriesNumber` keeps a one-line wrapper that
   passes `state.quotes`).
2. `lib/quote-print.mjs` is served; the blob's two copies are deleted.
3. `lib/quote-model.mjs` — `todayISO`, the cost/colour/overflow normalizers,
   `lineDiscountText`, `normalizeQuote(q, uid)`, `normalizeQuoteLine(l, uid)`.
   The 15 blob call sites pass `uid`; `createSync` gets
   `function (q) { return normalizeQuote(q, uid); }`. Tests pass a counter as
   `uid`, which makes records byte-comparable.
4. `tests/quote-model.test.mjs`: key list, legacy migrations, malformed input,
   id determinism under a stubbed `uid`; `tests/quote-numbers.test.mjs` or the
   existing `shop-model` suite for the series scan and formatting.

Stays in the blob: `newQuote`, `nextQuoteNumber`, `nextSeriesNumber` wrapper,
`quoteDisplayNumber`, `rehomeTestQuoteNumbers` wrapper, `ensureCurrentQuote`
(119 call sites), `suggestedUnitPrice`, `quoteFileName`, `lineDiscountValue`,
`lineTotal`, `quoteTotal`, `quotePreviewCharges`, `quotePaidGroup`.

### Order

1. Number helpers: export from `shop-model.mjs`, delete the five view copies and
   the blob's, gate.
2. Serve `quote-print.mjs`; delete the blob's copies; parity on a print-text
   matrix.
3. `quote-model.mjs`; delete the normalizer core; parity over every seed record
   and a malformed matrix; gate.
4. Docs: `AGENTS.md` module list, this doc.

Each step uses `PREBUILD_MODULES` where a new module is involved, hashed write,
import rewrites with guards.

### Why this is safe

- Prebuild auto-imports each export by exact name, so deleting a pure function
  body from the blob needs no call-site change; the only naming work is the
  wrapper names above. Exporting `normalizePrintTexts` from the new module would
  collide with `quote-print.mjs` and must not happen.
- Equality is provable offline: extract the HEAD block into a temp harness (as
  slices 1–3 did), stub `uid` with a counter and `todayISO` with a fixed date,
  then diff old against new over every quote in `test-data/shop-copy.json` and a
  crafted matrix (legacy rush fees, missing `payments`, legacy `socials`,
  malformed lines, cost snapshot/basis/history, qty overflow, colourways, print
  texts, status migrations, pinned DP).
- For the number helpers the proof is stronger than parity: the five copies are
  byte-identical in behaviour today (`Number(n) || 1` vs `num(n, 1)` differ only
  for a string like `"KM00003"`), and the seed records show which inputs are
  live.

Residual risks: `createSync` must receive a bound `normalizeQuote`; the
normalizer's key list is what drops unknown fields, so the parity matrix must
include the legacy shapes the key list was written for; and `rehomeQuoteNumbers`
mutates the records and `current` it is given, so the wrapper has to pass the
live objects deliberately.

### Where the peel stops

After slice 4, do not continue mechanically. The remaining clusters
(`rate slots`, `preset texts`, production/calendar scaffolding) are
state-plus-effects: they mutate `state`, call `commit`, or own modals and
canvases, which §3 keeps in the blob. Moving them adds context plumbing and
prebuild wiring for no second consumer and no test that the effects don't
already cover. Resume peeling only where a concrete bug or a new consumer makes
one of them worth it.

## Slice 3 — product breakdown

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

## Slice 2 — display formatting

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

## Slice 1 — quotation socials

Moved `SOCIAL_PLATFORMS`, `quoteSocialList`, `quoteSocialFilled`,
`socialPlatformIconSvg`, `customerSocialCell` to `lib/quotation-social.mjs`.

## Slice 1b — views share the social helper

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
