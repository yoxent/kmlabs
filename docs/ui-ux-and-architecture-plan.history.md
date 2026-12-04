# UI/UX + architecture — done history

**Load only when verifying what already landed.** Default resume: `docs/ui-ux-and-architecture-plan.md` only.

---

## Done (compact)

| When | What |
|---|---|
| 2026-11-29 P0 | `--accent-ink` oklch (≠`--primary`); More menu (`#tabbarShell`/`#tabbar`, fold≤640); Customers phone cards; h2 help **cancelled** (a11y name ≠ `textContent`) |
| +P0 shop | Palettes alpha+name; quotes newest-first; `state.texts` presets; `.swatch` scoped; PGlite on `globalThis` |
| `c92140c` | Preset delete→`openConfirm`; `DEFAULT_NEW_PRODUCT_LABOR=20`; Products labor chip; deleted-product floor cost via `parseMaterialText` → `recovered` |
| 2026-12-02 P1 | `--text-xs`…`--text-xl`; print inherits accents; `docs/ui-component-vocabulary.md`; Calculator proof |
| P2.1 | `lib/dom.mjs`: `esc`,`money`,`nf`,`pct`,`minutes`,`stamp`,`roundTo` |
| P2.2 | Unbundled; `public/` modules; `type="module"`; d3 closed |
| P2.3 | `lib/presentation-state.mjs`: `createUi`, sort/filter, `productViewSignature`, status lists |
| Stage A | `setTab`↔history; `/{section}`; `/`→`/products` |
| P2.5 | `commit(mutate?)` replaces sync `save()` |
| P2.4 | `domain-{schedule,rate-slots,production-prints,quote-lines,colorways,products,status,line-fields}` — no client-only `state` mutator left |
| 2026-12-02 | `syncFlushOnUnload` posts `baseRevision` (=`sendState`); keep dirty flag |
| 2026-12-03 P2.6 | `lib/sync.mjs` `createSync(deps)` |
| 2026-12-03 P2.7a | `lib/view-rate-slots.mjs` `createRateSlotUi(deps)` — rate-slot chrome/dialogs; persist stays client |
| 2026-12-03 soft-C | `(shop)` layout + Orbyn-shaped sidebar/header; `ShopUI` once; `__kmlabsShop` bridge; `#tabbarShell` hidden under `data-shop-shell` |
| 2026-12-03 hard-C Customers | First peel: `customersView` + React `CustomersPanel`; `__kmlabsShop` view channel; unlock-gated mount in `ShopShell`; project-wide view-model + dumb UI pattern named |
| 2026-12-03 hard-C Production | Second peel: `productionView` + React `ProductionPanel`; Calendar `focusQuoteId`; vanilla board hidden when React active |
| 2026-12-03 hard-C Materials | Third peel: `materialsView` + React `MaterialsPanel`; color modal, kg bounds, and remove-confirm stay blob |
| 2026-12-03 Look chrome | Floating sidebar brand (logo + KMLabs + tagline); `AppHeader` `h-16` with Order form + theme; hide vanilla `header.topbar` under `data-shop-shell` |
| 2026-12-04 hard-C Products | Fourth peel: `productsView` + React `ProductsPanel`; peel-as-today accordion + Texts; Add product page CTA; no Storefront/nested routes |
| 2026-12-04 hard-C Calculator | Fifth peel: `calculatorView` + React `CalculatorPanel`; Machine/Loss/Pricing + printers; rate header/sticky/leave-guard stay blob |
| 2026-12-04 hard-C Calendar | Sixth peel: `calendarView` + React `CalendarPanel` (portal `#calendarReactHost`); DnD + peek stay blob via `data-cal-*` |
| 2026-12-04 hard-C Quotation | Seventh peel: `quotationView` + React `QuotationPanel` (portal `#quotationReactHost`; settings `#quotationPreviewSettingsHost`); `#qPreview` + canvas + line-color + leave-guard stay blob |
| 2026-12-04 #8 quote renderer | `lib/quote-renderer.mjs` `createQuoteRenderer`; dual HTML+canvas paint extracted; blob thin wrappers; content-model parity tests |
| 2026-12-04 Order form URL | Leaving unlocked shop clears `/{section}` to `/` (`clearSectionPath` / `shopPublicPath`); cold deep links kept until unlock; re-entry restores tab path |
| 2026-12-04 Quotation readonly | DP-due showed a text caret: rule was scoped to `#qDownPaymentDue`, which misses the React `#qDownPaymentDueReact`. Rescoped to `.payment-ledger .ctl.money input[readonly]` |
| 2026-12-04 Quotation type | `cardHeadClass` / `fieldLabelClass` in `QuotationPanel`; heads → `.card-h h2` face (12.5px/650 uppercase/muted); one label size (12.5px/500); Notes head regained its lost `.sub` line via a snapshot field. Cause: `.field label` is unlayered and outranks layered `text-xs` **inside a `.field` only** — utilities elsewhere apply normally |
| 2026-12-04 Payments | Migration 007 backfills two rows on legacy `Fully Paid` quotes (DP due + remainder, dated the `Fully Paid` day). Editor guard: confirm on blur when a row is neither DP nor total, revert restores the value captured on focus, one button when there was nothing to revert, balance line beside the rows, Add payment disabled while the last row is blank or the sum covers the total. `[hidden]` loses to `.btn{display:inline-flex}` — id-scoped rule added for Cancel |

---

## Size snapshots (dated; re-derive live)

| Metric | 2026-11-29 | post-step3 `f5b4ec3` | morning `f3e9b4c` |
|---|---|---|---|
| `webapp/index.html` | 17184 (2483/951/13733) | 19089 (2680/1039/15362) | 19202 (2658/1038/15490) |
| 2-space `function` | 588 | 632 +13 async | 647 +13 async |
| `shop-model` exports | 153 | 195 / 4425 L | — |
| `presentation-state` | — | 14 exp / 140 L | — |
| Tests (then) | 446 | 660 | — |
| JS gz (era) | 191KB inlined | ~227KB w/ modules | 223KB served |

**Tests 2026-12-04 (re-derived): 899.** Sequence 660 step3 → 869 Calendar → 883 Quotation peel → 897 quote renderer → **899** after the Quotation type/readonly pass.

Fan-in top `f3e9b4c`: `esc`87 `save`43 `toast`37 `findRecord`32 `money`28. Largest: `wireQuote`726 `drawQuoteCanvas`457 `bootApp`337… Mutual pairs: `flushPush↔handleSyncFailure`, `closeProductPick↔setProductPickOpen` (local → split OK). Classification 2026-11-29 (not re-derived): View DOM 124 / Pure 259 / markup 57 / domain 63 / markup+DOM 20 / infra 40 / presentation 9.

P0 defects fixed: dark price contrast; phone tab overflow; Customers ≤520 cards. Withdrawn: long h2 / triple h1 (measure wrong). Font sizes: 20 distinct (Phase1 contracted tokens).
