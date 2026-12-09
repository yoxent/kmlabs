# First-order flow tightening

**Status:** closed 2026-12-08 — §1–§11 shipped; owed browser specs green and in
`e2e:quotation`; Notion hub marks measured draw + kWh, weekly ads, and
ads-vs-sales share built (page 02 §2 / §6); the three “waiting on a fact”
items are **accepted deferrals** (same date), not open build tickets.
`customers-sort` joined the job 2026-12-09 after owner green. See
**Unanswered decisions at end of session** for the deferral wording.

**New.** No prior owner for “first closed order” playbook tightening. Touches
existing seams: Quotation print fold + special requests, color/print save
guards, Production stock cues (`stock.onHand`, `stockShortfalls`, G12 in
`docs/superpowers/specs/2026-12-06-inventory-design.md`), per-set production
dates (`docs/superpowers/specs/2026-12-02-per-color-set-production-dates-design.md`),
completion lock (`docs/superpowers/specs/2026-12-02-quote-status-milestone-dates-design.md`).

## Context

Practice run: blank shop → Materials / Products / Texts / Inventory already
filled → after a meeting, enter ~50 pcs of **Katinko 3g Hinge Type Case** as
several lines (varying qty / colorways / print text), then walk payment →
production → delivery until the order closes.

Goal of this doc: turn what the practice exposed into concrete product
tightening, without inventing a second workflow.

---

## Practice playbook (revised #2 print rules)

Use when walking the first real order. Same product, multiple lines summing to
the meeting qty (example 50).

| Line | Qty | Color shape | Print text | Custom fee |
| --- | --- | --- | --- | --- |
| A | 20 | All parts same color | Preset on every print-enabled part | none |
| B | 12 | Mixed parts | Custom string on at least one print-enabled part | ₱15 default (editable) |
| C | 10 | Two color sets (pieces add to 10) | Preset and/or custom per set’s parts | fee only on custom rows |
| D | 5 | Another mixed | Preset only | none |
| E | 3 | Same colors as A + discount | Preset | none |

Rules:

- Print text is **typed text only** (never a logo / image).
- Every **print-enabled** part on a line that makes pieces (qty > 0): **non-blank**.
- Preset pick → no custom-print fee.
- **Custom text** (preset select empty) → fee field under that part, default
  **₱15**, required while custom; rolls into the quote total (see §1).
- Quote-level **Special requests** fold stays for non-print charges (rush packing
  notes, odd packing, etc.).

---

## 5.2 Production stock awareness

### Observed

- Hover grams on a Production color name are **not reliably visible** to the
  shop (native `title` on the color label). Treat as a UX defect: either the
  title never appears (touch / overlay / `onHandGrams` null for untracked) or
  it is too easy to miss. Do not count “hover title” as the Low signal.
- Shortfall **toast is too fast** for a tick that leaves the shelf Low or short.

### Decision — hybrid feedback

| Tick outcome | Feedback |
| --- | --- |
| No inventory issue (tracked color stays above warn after deduct, or untracked → existing skip path) | Keep a short **toast** (success / skip as today). |
| Tick leaves that color **Low** (`onHand <= warnGrams`) or the tick was a **shortfall** (G12: takes more than on hand) | **Modal** (in-app `openConfirm`-style), not a toast. Tick still commits (G12: warn, never block). |

Modal copy names the color and both figures (need / on hand, or on hand / warn).
Primary: **OK** (dismiss). No undo in the modal — untick remains the reverse.

### Mute for the day

Checkbox on that modal:

> **Mute low-stock warnings until tomorrow**

(Device-local; calendar day in the shop’s local timezone; clears after local
midnight. Does **not** mute skip / not-deducted toasts. Does **not** hide a
visible Low chip if we add one.)

Rejected phrases: “Don’t show again” (permanent-sounding), “Don’t show again
today” (vague about what).

### Visible Low on the board (with the modal)

**Revision** of “hover grams only.”

On each Production color-panel summary (beside the color name):

- When `onHandGrams` is known and status is Low or Out: a muted chip **Low** or
  **Out** (same tones as Inventory).
- Optional: show `N g` as plain text next to the chip (not hover-only), so touch
  users see it.

Inventory remains the place to **Receive**, **Adjust**, and **Set** the warn
threshold. Production answers “is this spool in trouble for the work I’m
ticking?”

### Seams

- `stockShortfalls` / `inventoryStatus` / `warnGrams` — already exist.
- Blob Production tick path that toasts G12 — branch to modal when Low or short.
- Mute key: device-local storage, not `app_state`.
- Fix or replace the unused hover `title` when the chip/`N g` ships.

---

## Gap decisions and proposals

### 1. Custom print text fee — **Decision**

When the part’s preset select is **Custom text** (`presetId === ""`):

1. Show a money field under the textarea: label **Custom print fee**, default
   **₱15**. An emptied box is **refused**, not read as ₱0: the fee the row already
   holds stays, and the box shows it again (snap-back, as built 2026-12-08). Once
   the save normalizes a missing fee to 15 (below), a refused empty box and a
   snap-back store the same number, so the difference is only whether the shop sees
   the 15 or only learns it after the write.
2. Changing to a preset **clears** that part’s custom fee (no leftover ₱15).
3. Changing back to Custom text **re-defaults to ₱15** (not the previous custom
   amount), unless we later decide to remember per-part — start simple.
4. Quote **goods** total includes Σ custom-print fees (same family as charged
   special requests: in the goods half for DP display).
5. Buyer paper: list each custom fee with the part name + a short text peek
   (or “Custom print — Case”), not only a naked amount.
6. **Special requests** fold at the bottom is unchanged for non-print charges.
   Do **not** auto-insert rows there for custom print (avoids double count and
   keeps print fees editable next to the text).

Storage sketch: extend each `printTexts[]` row with optional `customFee`
(number; present only when custom / non-preset). Normalize: preset selected →
drop fee; custom → `max(0, fee)` with UI default 15.

The row only holds that fee if the writer stops rebuilding it:
`setLinePrintText` (`lib/domain-line-fields.mjs`) maps every matching row to
`{ part, text }` on each keystroke, so a key added beside them is erased by the
next character typed. It becomes `Object.assign({}, row, { part, text })`, and
keeps the existing filter that drops a row whose text is blank — which takes the
fee with it, consistent with step 3 (returning to Custom re-defaults to 15). No
second `line.customPrintFees` map: a map keyed by part name would be a second
structure to prune whenever a part is renamed or its row is cleared. The fee's
arithmetic belongs to `lib/shop-model.mjs` beside `quoteLineTotal`, not to the
writer.

Save/Update: a custom part with no fee does **not** block the save — normalize it
instead. A `custom` row stored without one becomes `max(0, Number(fee) || 15)`,
so the total never loses the fee and there is no gap branch to be unreachable.
The UI writes the default on the mode switch, so only a stale tab or a payload
built outside the form could arrive without one. (Decided 2026-12-08.) §2 stays
the one blocking print rule.

Shop-wide **₱15** is the default for every product, not only Katinko-class text
parts (decided 2026-12-08). A per-product override is the shape it would take
later — `product.customPrintFee` as the fallback when the line carries none, so
`|| 15` becomes `|| product.customPrintFee || 15` — which is why the fee lives on
the line and no stored row changes when that arrives.

### 2. Blank print text blocks Save — **Decision**

Mirror the **color guard** UX:

- Pure rule (extend or sibling of `missingPrintTextLabels` / `quoteIssues`): any
  print-enabled part **on a line with qty > 0** whose text is blank is a gap.
  Print text is stored on the line, not on a colour set — `missingPrintTextLabels`
  reads `line.printTexts`, and `quoteIssues` calls it once per line before the
  colour-set branch — so “a set that makes pieces” is the line's quantity, not a
  per-set check. A set that makes no pieces is already excluded by qty.
- **Save / Update / Duplicate** refuse; open the offending line(s) and the
  **Print text** fold; scroll to the first gap; toast the first message (+N more).
- Same “only the button asks” posture as colors unless we later harden the
  server (out of scope here).

Color guard stays as today for unpicked colors.

### 3. Quote-time stock preflight — **Built 2026-12-08**

**Built as:** the pure rule `stockPreflight(lines, ctx)` in
`lib/domain-inventory.mjs`. It runs the pieces Production ticks
(`stockPiecesForLine`, passed in as `piecesOf`), turns them into grams with
`piecesForKeys`, keeps tracked colours only, and judges the shelf at
`inventoryStatus`' boundary — so a post-order `0` is **Out**, a post-order at or
under `warnGrams` is **Low**, and there is no second threshold anywhere.
`buildQuotationShopView` sets `snap.stockWarn` for an open, non-test quote, and
`quotation-panel.tsx` shows one muted strip under the lines with **Open
Inventory** (`openSection("inventory")`).

- Wording names the worst colour with both figures, Out before Low then the
  larger need: **“Black would go Low — needs 80 g and 100 g is on hand.”** The
  rest fold into `+N more` rather than a second banner.
- An **untracked** colour is silent: that is G2's skip and Inventory's
  not-deducted count, not an empty shelf. A **test quote** is silent too (it
  moves no weight), as is a completed order (it already took its grams).
- **Save is still allowed.** First-order practice and live meetings must record
  the promise; blocking creates shadow orders off-app.
- Still open (deliberately): the optional short-only confirm modal. Not built —
  the strip is the whole of v1.

Tests: `tests/quote-stock-preflight.test.mjs` (boundary, Out vs Low, untracked
silence, multi-colour order and `+N more`, lines summing, no-threshold guard);
source pins for the blob wiring in `tests/first-order-flow-cues.test.mjs`.

### 4. Capacity / multi-day schedule for large qty — **Built 2026-12-08**

**Built as:** `buildQuotationShopView` reads the answer the scheduler already
computes — `productionNeed(q).minutes`, `capacityMinutes()`, the day load of every
**other** open order (`scheduleMinutesByDate(productionOrders()` minus this quote`)`)
— and calls `latestStartFor(need, deliveryDate, load, cap, today, lastProductionDate(...))`.
A returned day prints **“Start by <date> to make <delivery date>.”** under the
lines with **Open Calendar** (`openSection("calendar")`). Nothing new is stored:
`capacityHoursPerDay` and `productionSoonDays` are existing Machine-card inputs.

- Only after the first **Save / Update** — an unsaved draft promises nothing.
- Not “needs ~N days”: a day count cannot say the days before it are booked, and
  `latestStartFor` already accounts for that load.
- Correction to the proposal: **no delivery date shows nothing here.**
  `quoteIssues` is read by the Orders and Production lists, not by the quotation
  editor, so it was never the callout this section claimed. The Delivery date box
  in the same card is the prompt.
- `latestStartFor` returning no day (the job can no longer finish against the
  booked load) shows nothing in v1. Recorded as a gap: a “cannot finish in time”
  strip is a second wording that was not decided.
- Do **not** auto-split dates across days in v1 (wrong guesses anger the board).
  Auto-suggest split is a later proposal.

Practice: for ~50 Katinko pcs, expect the callout and manually date sets across
days before promising delivery.

### 5. Delivery ladder (Booking / In transit) — **Accepted as optional**

Usually handled off-app. Controls stay for the rare in-app use. No redesign.
Playbook: may jump **Pending → Delivered** when courier tracking lives elsewhere.

### 6. Commercial freeze at Quote Sent — **Built 2026-12-08**

**Recommendation:** soft freeze of **buyer-facing content** when order status is
**Quote Sent**; money and fulfillment keep moving.

| Still editable after Quote Sent | Frozen until status returns to Pending (with confirm) |
| --- | --- |
| Pay / delivery / production status + dates | Lines (product, qty, discount) |
| Production ticks | Colors, print text, custom-print fees |
| Buyer notes | Rate slot, buyer pick |
| Calendar delivery chip | Packing / rush / shipping, special requests, payments |
| | Copy image / Download PNG: confirm, file the paper, then Quote Sent + today |

- UI: frozen fields disabled with a one-line note: **“Quote sent — click a
  locked field to reopen and edit.”** A click on a locked field (or Quote Sent
  → Pending) opens the same confirm.
- Reopen confirm: **“Edit a sent quote?”** / customer may still have the old
  version / **Reopen and edit**.
- Completion lock (Quote Sent + Fully Paid + Delivered) still wins over this —
  completed stays fully locked as today.

**Built as:** `quoteSentFrozen(q)` in `lib/shop-model.mjs` (false for a completed
order, whose lock is stricter and has no reopen path). The blob's
`sentQuoteBlocksEdit()` reads the **stored** record, like the completed lock, so a
stale draft cannot rewrite a paper the buyer holds; it opens the reopen confirm
(*“Edit a sent quote?”*) and refuses the write until Pending. Writers covered:
`quotationSetLineField` (qty, unit price, discount, and line notes, since they
ride the same writer), `setLineProduct`, the five colour writers, the print
preset / text / fee writers, `setRateSet`, `pickCustomer`, and add / remove line.
Payments, production ticks and status, delivery status and dates, packing / rush
/ shipping and special requests keep their writes. `buildQuotationShopView` sets
`snap.frozen`, and the panel disables exactly the paper's half (rate slot, buyer
pick, line product / qty / unit price / discount, colours, print text and fee)
with one line above the lines: **“Quote sent — click a locked field to reopen
and edit.”** Choosing Pending while frozen, or clicking a locked field, opens
`openConfirm` — *“Edit a sent quote?”* / confirm **Reopen and edit** — and the
status write lives in that callback, so Cancel leaves Quote Sent and the freeze
in place. Gap, accepted: the server checks neither
field, so a page running an older blob can still write a sent quote's lines; the
guard is the same client-side posture as the colour and print guards. Tests:
`tests/commercial-freeze.test.mjs`.

### 7. Preset vs custom in the line table / fold — **Built 2026-12-08** (ties to §1)

**Recommendation:** Print fold summary chip states the mode per part:

- Preset: show preset text peek (as today).
- Custom: show **Custom · ₱15** (live fee) in the summary so a collapsed line
  still reveals unpaid custom work.

Collapsed `.litem-peek` print summary includes the fee total for that line’s
custom parts.

**Built as:** `linePrintFoldSummary` in the blob feeds both the line peek and the
collapsed Print head. Preset words stay as they were, custom parts add up to one
`Custom · ₱N`, and a flagged part with **no words** now leads the string with
`Needs text · <part>` (several: `Case + Curve`) instead of contributing nothing —
the blank was the one state that blocks Save (§2) while the collapsed line looked
complete. The buyer paper does not read this string. Tests:
`tests/quote-print-guard.test.mjs` (the blank branch, pinned on the blob).

### 8. Which parts demand print text — **Built 2026-12-08**

**Recommendation:** Products editor already has Print text per part — make the
consequence obvious on Quotation:

- Print fold lists **only** print-enabled parts (already).
- If the product has **zero** print-enabled parts, hide the Print fold (or show
  a single muted “No print text on this product”).
- Products: when enabling Print text on a part, helper text: **“Quotes will
  require text on this part before Save.”** once §2 ships.
- Playbook / Katinko: name the enabled parts in the product setup step before
  the meeting quote (e.g. Case + Curve on, Flat off) so “cannot be blank” has a
  fixed target.

No new data model — `isPrintText` remains the single switch.

### 9. Packing / rush / shipping on first quote — **Removed 2026-12-09**

The dismissible zero-fee hint is gone. Empty fee boxes (no leading 0) are
enough; inventing packing still trains the wrong total.

### 10. Done vs completed — **Built 2026-12-08**

**Recommendation:** before allowing **Delivery → Delivered** (dropdown or
calendar-driven equivalent), if any production piece on the quote is still
unticked **or** production status is not **Done**:

- Confirm modal: **“Production still has open pieces (N left). Mark delivered
  anyway?”** Buttons: **Mark delivered** / **Cancel**.
- Optional stronger variant later: block Delivered until Done — **not** v1;
  off-app courier reality (§5) means the shop sometimes delivers while a reprint
  is open.

As built: Delivered ticks nothing and strikes nothing through. The confirm's
count is `openPrintPieces`, and the Calendar chip's strike-through follows the
chip's own track — a delivery chip is done on **Delivered**, a gear chip only on
production **Done** — so delivering with a reprint open leaves the gear chip
open. The Production board still files a delivered order under its completed
partition (`productionBoardFinished`: it no longer holds a printer), which is a
separate rule from the ticks.

Orders list / completion: unchanged rules (Quote Sent + Fully Paid + Delivered).
Add a Production column cue or issue chip when delivery is Delivered but
production is not Done (quoteIssues already a place for soft issues).

### 11. Product rename stale on quotes / preview / calendar — **Built 2026-12-08**

Bug note: [`docs/bugs/2026-12-08-product-rename-stale-on-quotes.md`](../../bugs/2026-12-08-product-rename-stale-on-quotes.md).

**Observed.** Renaming a catalog product leaves the old title on existing quote
lines, the invoice / quote preview image, and Calendar peeks. Those surfaces
read stored `line.name`, not live `product.name`.

**Expected.** A Products rename shows the new title everywhere that line is
named for that `productId`: Quotation editor, buyer preview (HTML + canvas),
Calendar, and any Production row still keyed off `line.name`.

**Recommendation (revised 2026-12-08) — display resolve only; no rename rewrite.**

1. **Display resolve** (one helper, `lineProductLabel(line, findProduct)` in
   `lib/shop-model.mjs`): `findProduct(line.productId)?.name` trimmed, else
   `line.name`, else `""` — a caller that prints a row supplies its own
   placeholder (`"Item"` on the paper and the calendar). Read it from Quotation
   snapshots,
   `lib/quote-renderer.mjs` (HTML and canvas), `lib/view-calendar.mjs`, and the
   Production paths that print `line.name`. `view-production.mjs` already carries
   a local `productLabel` doing the same resolve, and it **stays**: its
   “Unlisted product” value is a production-board sort sentinel, not only a label
   — the grouped rows sort on `a.name === "Unlisted product"` to put those last
   (`lib/view-production.mjs`, mirrored in the blob's vanilla board), so handing
   it `lineProductLabel`'s `"Item"` fallback would quietly reorder the board.
   The shared helper is for the surfaces that still print the stored copy;
   `productLabel` keeps its own fallback until that ordering is changed on
   purpose.
2. **Deleting the blob's copy is part of the change, not a tidy-up.**
   `scripts/prebuild.mjs` injects every export of `shop-model.mjs` into the blob by
   exact name (`exportNames(modelSource)`), so a second `lineProductLabel` there is
   a redeclaration and the whole client stops booting. The blob's local function
   goes in the same edit, and its two call sites pass `findProduct`.
3. **No rewrite of `line.name` on rename.** Every surface resolves from
   `productId` at read time, so a rename needs no write at all. A rewrite would
   fail silently under concurrent edits: a 409 retry keeps the reply's copy for
   any quote this device did not save, so the rename would vanish from exactly the
   quote another device is editing. Live resolve has no such failure mode.
4. Deleted product: fall back to stored `line.name` (today’s snapshot becomes
   the memorial title).
5. Soft freeze (§6): renaming the catalog is a Products action, not a quote
   edit; live resolve still updates Quote Sent papers. That matches “the
   catalog is the name of record.”

Out of scope for this bug: renaming only inside one quote line without changing
the catalog; public order form copy (verify in the same PR if cheap).

---

## Build order (recommended)

1. **§11 product rename label** — **built**; browser spec green and in
   `e2e:quotation` (two-part seed, React date box, name box scoped to
   `[data-products-panel]`, calendar chip to `[data-calendar-panel]` +
   `data-cal-kind`).
2. §2 blank print guard (mirror colors) — **built** (unit-pinned; no browser
   spec).
3. §1 custom-print fee field + totals + paper — **built** (unit-pinned; no
   browser spec).
4. §5.2 Production Low chip + `N g` + hybrid dialog + mute — **built**
   (unit-pinned; no browser spec).
5. §6 commercial freeze — **built**; the table is as written (packing, rush,
   shipping, payments and production stay editable after Quote Sent). Spec
   `e2e/commercial-freeze.spec.mjs` is green and in `e2e:quotation`.
6. §3 quote stock banner; §4 capacity callout — **built** (unit-pinned +
   source pins in `tests/first-order-flow-cues.test.mjs`; no browser spec).
7. §7 print fold summary; §8 Print text helper; §9 zero-fee hint; §10 Delivered
   confirm — **built** (source-pinned in `tests/first-order-flow-cues.test.mjs`).

Hover-title-only grams: **done** — `onHandTitle` is deleted and the chip carries
both the figure and the Low/Out pill, so nothing depends on a hover. Still open:
file a short bug note if `onHandGrams` reads null for a colour the ledger has
tracked (a different fault from “title hard to see”).

## Out of scope

- Server-side print/color enforcement on public order form.
- Auto-scheduling production dates across days.
- Changing completion lock definition.
- Notion hub acceptance (mark built there when shipped).
- Merging e2e specs (separate plan).
- Rewriting completed quote rows in `app_state` for rename (live resolve instead).

## Open questions

1. Mute scope: only Low/shortfall modals, or also the Quotation stock banner?
   **Recommendation:** Production modals only in v1. **Closed 2026-12-08 by §5.2
   shipping exactly that:** the mute silences the Production dialog and nothing
   else; it never hides the Low pill.
2. Commercial freeze: may packing/rush/shipping stay editable after Quote Sent?
   Table above says yes — **closed 2026-12-08 by §6 shipping that table**: the
   frozen half is the buyer-facing paper (lines, product, colours, print, rate
   slot, buyer), and fulfilment keeps writing.
3. Product rename on **completed** papers: live catalog name everywhere (above)
   vs keep the name printed the day it closed. **Recommendation:** live name —
   the catalog is the name of record; a closed paper that still says the old
   title after a rename is what you reported as wrong. **Closed 2026-12-08:**
   §11 shipped live resolve for every status, so a closed paper shows the new
   title without any stored row being rewritten.

Closed 2026-12-08: custom-print fee default — one shop-wide **₱15** (see §1).

---

## Seams (implementation map)

| Item | Likely owners |
| --- | --- |
| Custom fee on print row | `lib/shop-model.mjs` (`quoteCustomPrintTotal`, `normalizeQuotePrintFees`, `DEFAULT_CUSTOM_PRINT_FEE`); `lib/domain-line-fields.mjs` writers; `lib/quote-print.mjs` normalize; the blob's `quotationLinePrintSnap` + `setPrintFee`; `quotation-panel.tsx` print fold; quote renderer (`quotePrintLines`, the fee span on the print line) |
| Print blank guard | Sibling of `requireColors` / `quoteColorGaps`; Save/Update/Duplicate |
| Production Low + modal | `lib/view-production.mjs` snapshot (`gramLabel`, `lowStock`, `stock.warnGrams`); `production-panel.tsx` (`TonePill`); blob tick + `noteLowStock` reading the appended `consume` rows through `onHandGrams` / `inventoryStatus` |
| Mute until tomorrow | Device-local (presentation / localStorage), not `app_state` |
| Soft freeze | Quotation field disabled + status change confirm; merge rules unchanged |
| Delivered confirm | Status setter path for delivery track |
| Product rename label | Shared `lineProductLabel`; quote renderer; calendar; quotation/production views; blob's local copy deleted (same-name import collision) |
| Capacity callout | `latestStartFor` + `scheduleMinutesByDate` in `lib/shop-model.mjs`; blob's `productionNeed` / `capacityMinutes` / `productionOrders`, `snap.startBy` in `buildQuotationShopView`; `quotation-panel.tsx` strip |
| Quote stock strip | `stockPreflight` in `lib/domain-inventory.mjs` (fed `stockPiecesForLine` + `piecesForKeys`); `stockWarnGrams()` and `snap.stockWarn` in the blob; `quotation-panel.tsx` strip |

## Done / history

- 2026-12-08: Spec opened from first-order simulation practice + Production
  stock discussion. Not built.
- 2026-12-08: §11 product-rename stale labels added (bug file + live-resolve
  proposal); build order puts it first.
- 2026-12-08: §11 follow-up in the editor. `quotationView` takes `findProduct`
  and builds both `name` (the row heading) and `productLabel` (the Item box) from
  one `lineProductLabel` call, so the blob's post-build `row.productLabel =
  lineProductLabel(...)` overwrite is gone. The heading had been reading the
  stored copy while the box read the live one: one row, two titles after a
  rename. The panel prefers `productLabel` and falls back to `name`, because an
  open tab can hold a snapshot built by an older blob. Pinned in
  `tests/line-product-label.test.mjs`. `productLabel` stays a snapshot field for
  that same older-blob tolerance.
- 2026-12-08: §11.1 corrected after the build: `view-production.mjs`'s local
  `productLabel` is not replaced by the shared helper, because its “Unlisted
  product” fallback is the board's sort sentinel. The helper lives in
  `lib/shop-model.mjs` with the blob's local copy deleted; calendar, buyer paper
  and the editor resolve through it.
- 2026-12-08: §2 built. `quotePrintTextGaps` in `lib/shop-model.mjs` (per line,
  qty > 0, named part in the message), `requirePrintTexts` in the blob beside
  `requireColors` opening the line and its Print text fold, wired to the Save /
  Update button and to a completed order's copy, which stays unsaved until the
  text is added. Tests: `tests/quote-print-guard.test.mjs`.
- 2026-12-08: §1's two open items closed. A custom part stored without a fee is
  normalized to 15 on save rather than blocking (the gap branch could not be
  reached from the form), and ₱15 is decided as a shop-wide default rather than
  kept as a question. Open questions renumbered — mute scope is 1 now.
- 2026-12-08: Session review folded in. §11 is display resolve only and the
  `line.name` rewrite is dropped, with the prebuild same-name import collision
  recorded as part of the change. §1 keeps `customFee` on the `printTexts` row
  and fixes `setLinePrintText`, which rebuilds rows and would erase the fee.
  §2 checks per line rather than per colour set. §4 is reframed on
  `latestStartFor` instead of a “days needed” figure. All remain Proposals — no
  code written.
- 2026-12-08: §5.2 built. The colour panel carries `gramLabel` (`750 g`) and a
  nullable `lowStock` pill from `inventoryStatus` at the shop's `warnGrams` (both
  `null`/`""` for an untracked colour, which is a skip, not an empty shelf), and
  the panel renders them beside the colour name. `onHandTitle` is deleted — the
  hover title was the defect this section names. The tick's toast became
  `noteLowStock(movesBefore)`: it reads the consumes the write appended, so the
  answer does not depend on the board's grouping, and `stockShortfalls`' figures
  are no longer the source (that helper keeps its domain tests and G12 wording).
  Dialog is `openConfirm` with OK only, `quietConfirm`, no warning strip, and a
  device-local “Mute until tomorrow” checkbox stored as today's local date under
  `kmlabs-low-stock-muted`.
  Tests: `tests/view-production.test.mjs` (chip boundaries, grams, untracked
  silence) and `tests/inventory-blob-wiring.test.mjs` (the dialog, the mute).
- 2026-12-08: §1 built. `customFee` rides the `printTexts` row; `setLinePrintText`
  merges instead of rebuilding (the keystroke fix), `setLinePrintFee` refuses a
  row with no words, a preset write passes `null` and drops the fee, and choosing
  Custom text re-defaults to 15. Save runs `normalizeQuotePrintFees(q, presets)`:
  preset words lose the fee, custom words take `max(0, fee) || 15`
  (`DEFAULT_CUSTOM_PRINT_FEE`), so a stale tab cannot drop the charge and there is
  no gap branch. Goods = `quoteDownPaymentBase`, which now adds
  `quoteCustomPrintTotal`; the buyer's copy lists a `feeGroup` labelled Custom
  print with the part and a 24-character peek. The reconcile check gained its own
  term and is now "value = lines + special requests + custom print + fees", so
  the arithmetic still closes (`scripts/inspect.mjs`). An emptied fee box is
  refused rather than read as ₱0 — the box shows the stored figure again.
  Tests: `tests/custom-print-fee.test.mjs` (writer, normalize, totals, charge
  group).
- 2026-12-09: §1 revised (bug). A typed `0` was a stored fee, and the buyer's copy
  lists the Custom print `feeGroup` only when the fee is above zero: typing `30`
  through `0` made the row vanish under Special requests, then return. `setLinePrintFee`
  now refuses any figure not above zero, so the row keeps its stored one, and the
  panel's `feeAboveZero` keeps a zero out of the write until a real figure is typed
  (blur restores the stored number). The empty-box rule above is unchanged.
- 2026-12-09: §1 revised (bug). The shop script's mirror of `normalizePrintTexts`
  (`webapp/index.html`) still built each row as `{ part, text }` and dropped
  `customFee`, while `lib/quote-print.mjs` kept it. Every client normalize — the
  sync reply's `cloneQuote`, a load, the save snapshot — therefore stripped the
  fee in place and kept the words: the Custom print row left the paper the moment
  the write was acked, and a new fee figure was stripped on the next ack. The
  mirror now reads and rounds `customFee` exactly as the module does, and a source
  pin in `tests/custom-print-fee.test.mjs` holds the two together.
- 2026-12-09: §1 revised (owner request). The paper no longer prints a Custom
  print charge group under the items. Each print row shows under the line's colour
  set: a preset phrase as its own words, a custom phrase as `Custom Text: <words>`.
  The custom fee prints as its own amount on that same print line, right-aligned
  in the Total column (`quoteLineCustomPrintFee`, summed by
  `quoteCustomPrintTotal`) — a separate figure, parallel with the words, never
  added to the item total. The goods half still counts it,
  so the down payment is unchanged. `quoteLineTotal` is untouched: the editor and
  Orders keep the line's own price. `customPrintChargeRows` and its
  `feeGroup` are gone; the zero-fee guard stays, because a typed ₱0 would drop the
  charge from the item total mid-type.
- 2026-12-08: §7 built. `linePrintFoldSummary` in the blob is the one collapsed
  reader for both the Print fold head and the line peek: a preset contributes its
  words, a custom part contributes its fee instead of its words, and several
  custom parts add up to one `Custom · ₱N`. `linePrintShown` is left alone as the
  Production board's words-only reader. Tests: `tests/first-order-flow-cues.test.mjs`.
- 2026-12-08: §7 revised (owner accepted). `linePrintFoldSummary` names a flagged
  part whose text is blank as `Needs text · <part>` before the words and fee,
  because that blank is what Save refuses (§2) and the collapsed line used to add
  nothing for it. Pinned in `tests/quote-print-guard.test.mjs`; no new state.
- 2026-12-08: §8 built. Turning Print text on in a Products part row now says
  “Quotes will require text on this part before Save.” beside the switch, which is
  true because §2 shipped; nothing new is stored and `isPrintText` stays the only
  switch. No playbook file exists in the repo, so that half is a doc note only.
- 2026-12-08: §9 built. A saved quote whose packing, rush and shipping are all ₱0
  shows one dismissible line under the fee fold. It is not a default and not a
  block; any fee above zero hides it, and a press stores
  `localStorage["kmlabs-fee-hint-<quote id>"]`, so a ₱0 paper the shop means stays
  quiet. The flag is built in `buildQuotationShopView` from `saved`,
  `quoteFeesTotal` and that store, so no new field reaches the record.
- 2026-12-08: §6 built. `quoteSentFrozen(q)` (shop-model) is the rule and
  `sentQuoteBlocksEdit()` the blob's stored-record guard; it refuses the line,
  product, colour, print, rate-slot and buyer writers, while payments, production,
  delivery and fees keep moving. The panel disables that half with one line above
  the lines, and Quote Sent → Pending asks “Buyers may hold the old paper.” before
  it writes. Completed stays fully locked (the freeze answers false). Client-side
  only, like the other guards.
- 2026-12-09: §6 revised. The copy confirm used to write the status to the record
  only, so a quote with unsaved edits said Quote Sent with the lines last filed.
  Yes now runs `saveQuoteFromButton(null, true)`, the same path as the Save /
  Update button (the listener is `saveQuoteFromButton(this, false)`), so there is
  one guard list (buyer, colors, print text) and one changed-buyer Overwrite
  question, not a second copy of either. `saveQuote` stamps Quote Sent just before
  the snapshot. One write, so the record and the copy carry the same lines. A
  refused save writes nothing and does not freeze.
- 2026-12-08: §10 built. `quotationSetStatus` intercepts Delivered on the delivery
  track: if any print is unticked or Production is not Done it opens `openConfirm`
  (“Production still has N open pieces. Mark delivered anyway?”, confirm label
  “Mark delivered”) and the status write lives in the callback, so Cancel writes
  nothing. Counting is `openPrintPieces(q)` beside `quotePrintKeys`, using the same
  `completedPrints` set the board ticks. Still a confirm, never a block — §5's
  off-app courier reality stands. The Production issue chip is **not** in this
  build: `quoteIssues` is unchanged.
- 2026-12-08: §3 built. `stockPreflight(lines, ctx)` in
  `lib/domain-inventory.mjs` runs Production's own pieces (`stockPiecesForLine`
  through `piecesOf`) and `piecesForKeys` for grams, keeps tracked colours only,
  and judges the post-order shelf at `inventoryStatus`' boundary (Out at `0`,
  Low at `<= warnGrams`). It returns the rows plus one worded line, worst first
  with `+N more`. `buildQuotationShopView` sets `snap.stockWarn` for an open,
  non-test quote and the panel shows it under the lines with **Open Inventory**;
  Save is untouched. `stockWarnGrams()` is the one guarded threshold, now used by
  `noteLowStock` too. Tests: `tests/quote-stock-preflight.test.mjs`, shown red by
  dropping the need from the post-order figure (7 failures).
- 2026-12-08: §4 built. After the first Save/Update the editor calls
  `latestStartFor` with `productionNeed(q)`, `capacityMinutes()`, this quote's
  own scheduled minutes excluded from the load, and `lastProductionDate` as the
  cap; a day prints “Start by … to make …” with **Open Calendar**. A test quote
  is in the build order but nothing else is stored. Two edges are recorded as
  gaps, not guessed: no delivery date shows nothing (the `quoteIssues` entry the
  proposal named is on Orders/Production, not in the editor), and a `""` answer
  shows nothing rather than a second wording.

---

## Unanswered decisions at end of session (2026-12-08)

Every numbered item in this doc is shipped (§1–§11, commits `44819f4`…`95ebc38` on
`refactor/blob-responsibility-split`, nothing pushed). What follows is what is
still open, in the order the next session should take it. Each item says what I
would do and why, and — where it rests on a guess — the fact that would change it.

### Verification: settled 2026-12-08

1. **`e2e/product-rename.spec.mjs`** — owner saw `1 passed`; now in
   `e2e:quotation`.
2. **`customer-card` + `delivered-status-correction`** — re-run after the
   save-button selector sweep; `customer-card` needed fold / hint-title / merge
   alias-poll repairs, then `7 passed` / `1 skipped`.
3. **`e2e/commercial-freeze.spec.mjs` (§6)** — owner saw `1 passed`; now in
   `e2e:quotation`.
4. **Standing job** — `product-rename`, `commercial-freeze`, and
   `customers-sort` are in `npm run e2e:quotation` (seventeen specs,
   thirty-eight tests). 2026-12-09: confirm→save stomped draft statuses via
   stale vanilla selects (peel fix in `saveQuote`); owner saw
   `e2e:quotation` 37 passed / 1 skipped, then `customers-sort` 1 passed and
   it joined the job.
5. **No browser spec for the weekly ads ledger, and I recommend none.** Ads never
   reach `pieceCost`, a rate set or a saved quote, so a browser test would prove
   that a form persists, which a `pg:dev` probe already showed (week, amount,
   month attribution, reload). The fact that would change it: ads start feeding a
   quote, an order total or a report that gates a decision.

### Costing decisions (hub acceptance)

6. **Settled 2026-12-08.** All three are marked built on Notion page 02
   ([Cost Categories & Calculator Settings](https://app.notion.com/p/41cb3d478d4f81dabb79d3c04e0365cd)):
   measured draw + kWh (§2 Machine callout), weekly ads ledger and ads-vs-sales
   share (§6 Advertising overhead). Hub status note under Shop tabs / Machine
   card points at those sections. Specs remain
   `2026-12-08-measured-draw-and-kwh.md` and `2026-12-08-weekly-ads-ledger.md`.

### Accepted deferrals (2026-12-08) — not build tickets

Recorded on Notion page 02 (“Accepted deferrals”) and page 06 (overhead +
field-level merge notes).

7. **Monthly kWh total** — **deferred.** Wait for a real electricity bill (or a
   tariff change that makes the comparison worth redoing). Measured draw +
   product-card kWh stay as built.
8. **Ads on the Orders screen** — **deferred.** Ledger + share stay on the
   Calculator Ads card only. Reopen if the shop looks for ad spend while working
   an order.
9. **Product field-level concurrency (`rev`)** — **deferred again.** Four
   unanswered decisions stay in `docs/deferred-edit-conflicts.md`. Reopen when
   two people edit products in the same week, or a loss is reported.

### Recorded in passing

10. **§5.2 follow-up:** file a bug note if `onHandGrams` reads null for a colour
    the ledger has tracked. Not observed this session; the note belongs in
    `docs/bugs/` when it is.
11. **§5 delivery ladder** stays accepted-as-optional. No work, no follow-up.
12. **The e2e wrapper keeps a failed run's artifacts** since `539c041` (kept on a
    non-zero exit, cleared by the next pass). Nothing open — listed so a later
    session does not "tidy" it back to deleting them.
