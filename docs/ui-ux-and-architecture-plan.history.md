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
| 2026-12-05 Typography & cascade | Shop sheet wrapped in `@layer components` by `prebuild.mjs` (`webapp/index.html` stays a plain `<style>` block). 42 redundant `!` escapes removed — 32 bare, plus 10 that the plan initially missed because they sit inside arbitrary variants (`[&_td]:!px-2`) and the guard's `startsWith("!")` check skipped them. Weight and letter-spacing named 1:1 (8 + 11 tokens); a round-trip expansion of every `var()` back to its literal proved no value moved. `text-md` mapped in `@theme inline` with `@source inline("text-md")` so it emits before any component uses it. Canvas `qImgFont` reads `--font-sans` (cached once; 39 calls per render). Guard: `e2e/cascade.spec.mjs`, 7 tests. |
| 2026-12-05 Cascade regressions | Two regressions the layering itself introduced, both caught in final review, neither visible in a screen-only snapshot. **(1) Print-from-dark:** the shop's `@media print { html.dark { … } }` override beat the shell's `.dark` on specificity while both were unlayered; once layered, the shell's still-unlayered `.dark` won and printing from dark mode produced white text on a dark block. Fixed by moving the shell's theme tokens (`:root`, `.dark`) into `@layer base` in `styles/shadcn.css`. **(2) Dense labels:** `.litem .field label` / `.prod-extras .field label` intend `--text-xs` (11px) but the peels put `text-sm` on the same labels, and a utilities-layer class beats every component-layer rule regardless of specificity — confirmed, `.field.field` doubling did not help. Rules moved into `@layer utilities` so specificity decides again. Both guarded and proven non-vacuous against the broken cascade. |
| 2026-12-05 Safety rails | `file-safety.mdc` already banned `git checkout -- .` and it was never loaded, so the mechanical bans became hooks: `guard-destructive-git` (whole-tree checkout/restore/reset --hard/clean/stash drop, dirty tree only) and `guard-junction-delete` (recursive delete over a directory containing a junction; depth<=2, <=2000 entries, <=1.5s, allows its own recommended unlink-first fix). Both allow what they cannot parse. `pglite-dev --fresh` unlinks the junction first — hygiene, not a proven fix: `fs.rm`, `Remove-Item -Recurse` and `cmd rmdir /s` each preserved a junction target when tested, so the deny messages say "not proven safe" rather than asserting a mechanism. `guard:test` covered one hook of four and now names all four. The 4-cell theme matrix compares only the tokens the print block restates (`--line` derives from `--border`, which print-dark does not reset). 944 tests pass. |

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

**Tests 2026-12-05 (re-derived): 926.** Sequence 660 step3 → 869 Calendar → 883 Quotation peel → 897 quote renderer → 899 Quotation type/readonly → 913 payment rules → 917 layering → 919 escapes (incl. arbitrary-variant follow-up) → 922 type tokens → 923 canvas font → 925 (behavioral qImgFont tests) → **926** (`text-md` probe).

Fan-in top `f3e9b4c`: `esc`87 `save`43 `toast`37 `findRecord`32 `money`28. Largest: `wireQuote`726 `drawQuoteCanvas`457 `bootApp`337… Mutual pairs: `flushPush↔handleSyncFailure`, `closeProductPick↔setProductPickOpen` (local → split OK). Classification 2026-11-29 (not re-derived): View DOM 124 / Pure 259 / markup 57 / domain 63 / markup+DOM 20 / infra 40 / presentation 9.

P0 defects fixed: dark price contrast; phone tab overflow; Customers ≤520 cards. Withdrawn: long h2 / triple h1 (measure wrong). Font sizes: 20 distinct (Phase1 contracted tokens).

---

## Typography & cascade — full detail (2026-12-05)

Compressed out of the ledger; kept here because these are the facts a future
verification pass would want.

**What the layering did.** `prebuild.mjs` wraps the whole injected payload in
`@layer components`. Tailwind v4 declares `theme, base, components, utilities`, so
shop rules beat preflight and lose to utilities. Layer order — not specificity —
decides across layers, which is why `!` was the peels' only lever before and is now
redundant.

**Numbers, measured rather than recalled:** 32 escaped utilities (17 distinct) in
three files (customers 2, materials 14, quotation 16) plus 2 inline `!important`
strings in `quotation-panel.tsx`; a further 10 escapes sat inside arbitrary variants
and were missed on the first pass. Shop sheet: 162,718 chars, 1,150 top-level rules;
34 `!important` (21 screen surface-hiders, 13 inside the single `@media print`).
Weight tokens: 400/500/550/600/650/680/700/750. Tracking: `0` plus ten em values.

**Browser verification (before/after, all seven panels + the public order form):**
zero differences in fontSize, fontWeight, letterSpacing, lineHeight, color or width,
except one sub-pixel h2 width (369.4 → 369.8px, a flex rounding shift). Custom
properties intact: `--text-xs: 11px`, `--text-sm: 12.5px`, `--text-md: 14px`.
Run-to-run noise on the same build: 0.

**Canvas font.** `qImgFont` was called 39 times per render, so the family is read
once from `getComputedStyle(document.documentElement).getPropertyValue("--font-sans")`
and cached; `resetFontCache()` on the factory clears it. Browser-verified to return
exactly the page's stack (`"Geist", "Geist Fallback", ui-sans-serif, …`).

**Measured panel headings** (the values `e2e/cascade.spec.mjs` pins): customers /
production / materials / products / calendar 16px/600; quotation 12.5px/650;
calculator 14px/400 (its probe lands on a card-toggle label, not a heading).

**`.field` reality check.** No React peel renders a `.field` *label* via
`fieldLabelClass` in a `.litem` — but the quotation panel does render 11 `.field`
wrappers, which is why the dense-label regression was live.

## Payment ledger — full detail (2026-12-04)

**`migrations/007_backfill_payment_ledger.sql`** gives every `Fully Paid` quote with
no `payments` key the two rows it would have had. Split B: row 1 = the DP actually
due (half the goods), row 2 = the rest of the grand total; both dated the `Fully Paid`
day. Two halves of the grand total were rejected — that overstates the DP whenever
fees exist and row 1 would stop matching the DP printed on the quote. `payStatus`,
status dates and prices untouched; `payments: []` left alone.

- SQL, not a state write: `mergeQuoteRecords` re-imposes any completed record, so `/api/state/write` silently drops these.
- **`pg:dev` caveat:** migrations run at startup, then `loadSeed` overwrites `payload`. A migration is invisible on `pg:dev` until the seed itself contains it — apply with `scripts/migrate-seed.mjs` (keeps a `.before`; `test-data/` is gitignored, so that copy is the only undo) and restart.
- Verified by `scripts/check-payment-backfill.mjs`: runs the SQL against the real payload in throwaway PGlite and compares every figure to the model. `scripts/audit-payment-rows.mjs` re-checks stored rows against the editor rules.
- On seed data: `No DP date` 5 → 2, November 12 → 15.

**Editor guard.** `paymentAmountCheck` asks on blur when a row is neither the DP nor
the full total — over-total outranks ambiguous, so one number never raises two
questions. Wording states the difference; it never calls the figure wrong, because
paying above the DP is ordinary. Cancel reverts to the value captured **on focus**.
`canAddPayment` blocks a second row while the last is blank or the sum covers the
total. Balance line uses `quotePaymentSummary`.
