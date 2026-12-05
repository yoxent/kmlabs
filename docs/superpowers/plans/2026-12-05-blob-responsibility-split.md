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
