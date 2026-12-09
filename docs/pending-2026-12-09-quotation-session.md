# Pending — Quotation / Impeccable session (2026-12-09)

Session cut here. Shipped in this thread (and the polish/fee work before it):
custom print fee stamp + UI, reopen-on-locked-field modal, freeze widened to
fees / specials / payments (notes stay open), Copy image → asks, then files the
quote as Quote Sent + today,
empty ₱0 money boxes, invoice **Total qty**, zero-fee hint removed.

Also shipped 2026-12-09, after the session was cut: there is one TOTAL line, not a
Total qty row above a Total row. It carries the item count under the Qty column
and the grand total on the Total column's edge, in the paper and in the PNG. The
paper's row is a one-row table with the item table's own columns: a fixed-layout
table spreads its spare width by itself, so a plain full-width row cannot land on
those edges. The amount cell spans every column to the right of Qty. Without the
span a long figure (₱1,234,567.89 on a 620px paper) overflowed 20px past the
column's right edge, because an over-wide text line starts at the cell's left edge
and runs right; the span gives it the room, and the right edge stays on the table
edge. Measured with Chromium on the real paper CSS: spill 20.02px before, 0 after,
in screen and print.

The custom print fee prints
on its own print line (`Custom Text: <words>`, the fee right-aligned in the Total
column, never in the item total), the Custom print charge group is gone, and the
fee span sits before the words so a wrapped phrase keeps the fee on its first
line, where the PNG draws it.

The paper stays inside Quotation for now, side by side with the editor. The
planned move of the paper into its own invoice menu is deferred — do not start
it without a new go-ahead.

Do not treat this file as accepted product decisions — it is a handoff list.

## Shipped after this cut (2026-12-09, `refactor/blob-responsibility-split`)

- **Buyer card is a customer picker.** One `CustomerPicker` over the directory;
  no typed name. New Customer mints a customer only from Customers → Add Customer.
- **Toolbar keeps one filled Save.** New quote / Save / Rate slot sit in the editor
  bar; Preview / Copy / Download sit above the paper, and Copy / Download carry
  the Save fill (B amended).
- **Colour rename is display-only.** A stored line colour keeps its own name and
  hex; `liveColorRecord` resolves `(materialId, colorId)` against the live
  library, so Quotation, the paper, the PNG, Production and Calendar show the new
  name while the record stays old. Owner checked it on `pg:dev`.
- **New colour-rename browser spec.** It drives a rename through a saved quote,
  the paper and the Production board, keys the chip on its name and hex, and puts
  the old name back in a `finally`. It joins the CI job: twenty specs, forty-two
  tests.
- **A new draft keeps Fulfillment folded.** The fold rule decides it, not the save
  path: the rule's key is the quote id plus draft or saved, so the first save
  makes it run again and a stored quote or a non-Pending milestone opens the card
  (`saved-picker` timed out on the due box while the key was the id alone). A
  person's own `Show`/`Hide` for that quote outranks the rule, so a card shut
  before the save stays shut. `quote-color-guard` presses `Show` before it
  selects a status.
- **Save's dirty dot is `aria-hidden`.** The button's name stays `Save quote`; its
  `title` still says "Unsaved changes".
- **Production board starts on All.**
- **The delivered confirm re-reads the live draft (revision of the earlier drop).**
  A re-read inside `writeIt` was tried for the CI red and dropped, because it could
  stamp the answer onto a different quote. It is back with that hole closed: the
  dialog's object is used only when the live draft is the same quote, otherwise
  the write is dropped. Not verified — no browser run. Pin: "a status confirm
  stamps the live draft, not the copy it opened on" in
  `tests/commercial-freeze.test.mjs`.

---

## Pending bug fixes / engineering leftovers

### 1. AppScript does not reload when `clientSrc` changes — done 2026-12-09

`app/AppScript.tsx` injects `/kmlabs.js?v=…` once. A hot tab can keep an old
blob while React peels update, which looked like “Fulfillment Show won’t open”
and “custom print fee hides.”

Now the effect depends on `clientSrc` and compares it with the loaded script’s
`src`. A different hash reloads the tab. It retries every 2 s until a reload is
safe, because dropping work is worse than one stale tab. Safe means all three:

- `window.KM.sync.dirty()` is not set (no unsaved draft). A tab with **no**
  `window.KM` bridge counts as clear — the blob never ran there, so it holds no
  draft, and holding would trap the one tab a reload could fix
- no text field holds focus — text-like `input`, `textarea`, or
  `contenteditable`; a reload skips the blur that would commit it. Checkboxes,
  radios and selects commit on change, so focus alone on those still reloads
- no open overlay — a painted `.modal-overlay` (confirm card, order item,
  demand, cost, colour, calendar, line colour), a painted `[role="dialog"]`
  (Base UI sheets: Add weight, Customize, mobile sidebar), or `dialog[open]`

Still not covered: a dropdown opened from a focused select, a drag in progress,
and the browser’s own find bar. Each only loses a pointer gesture, not data, so
the reload goes ahead there. A tab that keeps a text field focused stays on the
old blob until the field is left. This is the
built answer to `docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md`
(the banner and `appVersion` stamp were never built); that spec is still open if
a prompt is wanted instead of a reload.

### 2. Collapsed Fulfillment status summary + completed cue — done 2026-12-09

When Fulfillment is folded (or a completed quote is loaded), status is easy to
miss. Built:

- Folded summary line: muted `Quote Sent · DP paid · Booking` beside the Show
  button (`[data-fulfillment-summary]`), from `quotationView().fulfillmentSummary`
  — only milestones that left Pending, `""` on a fresh draft
- Completed quote: a muted `Completed` pill in the Fulfillment header
  (`[data-quote-completed]`)

Owner still owes a look in the browser: neither the line nor the pill has been
seen on screen yet.

### 3. Owner e2e for tonight’s freeze change — red on a leftover dialog, fix waits on a run

`commercial-freeze` passed in one CI run, then a later run went red three times
(1.0m, then two retries) on the same test. The job was cancelled at its 20-minute
cap before Playwright printed a failure block, so that log named no step. A local
single-spec run did: `locator.click` on the fee card (line 95) timed out with an
open *Edit a sent quote?* overlay in front of it.

Cause: the stale-tab step drops the qty box's `disabled` and types. The writer
refuses the value by opening the reopen dialog. The spec checked the qty but never
dismissed the dialog, so the next click hit the overlay, not the fee card.

Fix in `e2e/commercial-freeze.spec.mjs`: after the qty check, cancel the dialog
when it is open (the title is asserted first), then continue. Each stage is also a
`test.step`, so the HTML report and the trace name the stage that never finished.

Not seen: no browser run of the fixed spec yet. It waits on the owner's
`npm run e2e -- commercial-freeze`.

Four more spec fixes from the owner's next run (35 passed, 1 skipped, 6 failed)
are committed as `7d44977` and were **unverified** when written: `commercial-freeze` puts the
qty box's `disabled` back after the stale-tab stage (the reopen handler answers
only a disabled control, so an enabled box opened nothing), `customer-card` reads
`#qAddressReact` instead of a placeholder "Address" the Buyer card does not have,
`customer-pick` presses Escape on `#qCustomerSearchReact` (a pull re-render can
leave focus on `body`), and `color-rename` turns on Show colors before it expects
a colour line on the paper. No browser had run any of them then.

That run (40 passed, 1 skipped, 1 failed, 6.4m) cleared three of the four:
`commercial-freeze`, `customer-card` and `color-rename` are green in it. It left
`customer-pick` red at line 99 — the list stayed open after Escape — and that red
now has a measured cause.

Measured in Chromium through Playwright on a bare page, with no app: Escape in a
`type="search"` box clears its value and fires `input`, whatever the keydown
handler wrote. `CustomerPicker`'s change handler reads that `input` as typing and
calls `setOpen(true)`, so the list reopened as the Escape branch closed it. Focus
was never on `body`; that theory was wrong. Fix: `e.preventDefault()` in the
Escape branch, pinned in `tests/hard-c-quotation.test.mjs` (`bb50d83`). The
owner's `npm run e2e -- customer-pick` then passed both tests, so this red is
closed.

`quote-color-guard` reported no failure in that run, and the spec has no
`test.skip`, so its delivered step is green. Nothing proves the guarded re-read in
`writeIt` (see above) is why, and the sync-pull theory is still unproven: it stays
watched, not explained.

That earlier run was red in `quote-color-guard` too. Its line 192 (the status box sat in
the now-folded Fulfillment card) and line 240 (the dirty dot put "Unsaved
changes" inside the Save button's name) are fixed. Line 203 failed once with the
draft still Pending, and no fix explains it: watch the next run, and take the
trace if it returns.

### 4. Live migrate `009_file_name_customers.sql`

Dry-run / PGlite path done earlier. **Live** migrate still needs explicit
`KMLABS_LIVE=1` go-ahead. Check first: `scripts/check-file-name-customers.mjs`.

### 5. Open peel id collisions (pre-existing bugs)

Not from this session; still open:

- `docs/bugs/2026-12-08-products-peel-duplicate-ids.md` — Products `#pn-*` (and
  Calendar chip) duplicate ids with hidden vanilla surfaces

### 6. Watch: payments frozen after Quote Sent

Intentional after this session (paper half). Recording DP after send now needs
reopen → Pending first. Revisit if that friction is wrong for the shop.

---

## Pending Impeccable tasks

Critique + polish targeted **Quotation**. Scope answers were: **A first**,
**B + C later**; defaults Inter + paper (done).

### Done (A-scope / polish leftovers from this arc)

- Address real label; empty lines prompt; dirty amber dot (not Save label text)
- Contact suggestions list; bordered special / fee folds; collapsed Quote/Buyer
  padding; denser invoice type
- Custom print fee field behavior; reopen modal copy + locked-field path

### Still open — C (do not close the critique while it remains)

| Scope | Theme | Notes |
| --- | --- | --- |
| **B** | Accent / dual primary | Done 2026-12-09: see below |
| **C** | Toolbar density | Done 2026-12-09: see below. Owner still owes a look |

**B, decided:** the toolbar had two fills at once (Save quote and Copy image),
and a third on screen in the selected tab. Save now owns the only fill. The three
paper actions — Preview image, Copy image, Download PNG — are one quiet family
(`variant="outline"` in the peel, `class="btn"` in the hidden vanilla twin),
because they do one job: hand the paper out of the app. Save as PDF was removed
2026-12-09 (the image is the hand-off; printing the paper is the browser's own
print, which the print sheet still styles).
**B amended 2026-12-09 (owner):** Copy image and Download PNG now carry the Save
fill (`blue` in the vanilla twin). Preview image stays outline. Reason: both
hand-offs answer Yes with Save's own path, and that freezes the paper, so the same
weight says the same consequence. The earlier quiet family hid that. Preview sends
nothing and freezes nothing, so it stays quiet.
Reason for the original: Save guards the draft, and Copy freezes the paper when it succeeds, so
Copy must not be the easiest press on the row. The selected tab stays filled —
it says where you are, not what to press. Accent colour is unchanged: on
Quotation the accent is the theme primary, so the noise was the count of fills,
not the hue. Pinned in `tests/hard-c-quotation.test.mjs` (one fill, and it is
Save).

Checked while deciding: typed fields land in `state.current` at once, and the
send confirm files that draft, so the paper and the record carry the same lines.

**C, done:** eight controls sat in two full rows above the editor, so the quote
card fell below the first screen. The editor bar keeps three: New quote, Save
and Rate slot, in one wrapping group with a 6px gap. The three paper actions —
Preview image, Copy image, Download PNG — moved beside the paper they hand out,
into `#quotationPaperActionsHost` above `#qPreview`, and print hides them with
the rest of the chrome. The stale
`grid-template-columns:subgrid` rule, its `grid-column` span and its media-query
twin are gone — the toolbar lives inside the editor column, so it had no grid to
inherit. The paper column starts level with the editor bar, not level with the
quote card: the bar is the first thing in the editor column and the paper actions
are the first thing in the paper column, so both begin at the top of the grid
row and the sticky paper does not jump when it pins. Pinned in
`tests/hard-c-quotation.test.mjs` (one wrapping flex bar, 6px gap, no subgrid, no
grid-column; the paper host sits above the paper and outside the editor; four
outline buttons, no fill beside the paper; exactly two layout children; both
columns start at the top). Not seen on screen
yet: check the wide layout and a ~1000px window before calling the critique
closed.

### D. Sending and reopening — done 2026-12-09

Copy image and Download PNG used to stamp Quote Sent with no question. They now
call `askQuoteSent()` (*Set this quote to Quote Sent?*, **Set Quote Sent** /
**Keep Pending**). Already Quote Sent → no question, because nothing would change.

Yes files the paper, because what the buyer holds is the paper on screen.
`markQuoteSentFromCopy` runs `saveQuoteFromButton(null, true)` — the same path as
the Save / Update button (its listener is `saveQuoteFromButton(this, false)`), so
there is one guard list (buyer, colors, print text) and one changed-buyer
Overwrite question, not a second copy of either. `saveQuote` stamps Quote Sent on
the draft just before its snapshot, and one record write carries the same lines
as the copy and the status. A quote that cannot be filed is not frozen: the copy
is out, the app stays Pending and the save's own message says why.

Reopen writes Pending to both: the peel reads the draft and `sentQuoteBlocksEdit`
reads the record, so Pending must reach both or the dialog closes and every edit
is still refused. `offerReopenSentQuote` reads the draft
too, so a never-saved draft (no record) still offers the way back. Reopen needed
**Update quote** before edits took; it no longer does. The send date is the first
send day; a re-send does not restamp it (`applyStatusProgression`). Not yet seen
in a browser. Pinned in `tests/commercial-freeze.test.mjs`.

### E. PNG rows stop touching the rules — done 2026-12-09

`drawCanvas` advanced rows by a text-box guess: the hairline sat ~20px under the
row's text and the next line's caps started 2px under it, and the header rule
had the same fault. Rows now advance from their ink — `rowPad` under the last
descender, the rule, `rowPad` up to the next cap. The charge-group close lost
its extra 4px so every rule keeps the same pad. Test:
`tests/quote-renderer.test.mjs` records every baseline and full-width rule and
asserts an 8px clear band on both sides; it fails on the old geometry. The
HTML paper and the PNG still differ in type scale (the sheet is 1000px wide,
the paper is not), which the renderer spec calls out as non-parity. Alignment is
parity: item names read from the left in both, amounts from the right. The
paper's name cell now says `text-align:left`, because the shared `th,td` rule
right-aligns every cell; pinned in `tests/quote-renderer.test.mjs`.

### F. Paper columns and the # column — done 2026-12-09

The paper declared only the image's raw shares and let the browser spread the
spare 12% equally: Item 58%, Line total 16.5%. The image gives the spare to its
last column: Item 53%, Line total 11.8%. Each paper column now declares its image
column plus the gutter after it, and the last column takes the rest, so the
columns start at the image's own left edges. Measured on Chromium, 520px paper:
`# 0% | Item 6% | Qty 62% | Unit price 70% | Line total 88%`, against the image's
0 / 6.08 / 62.16 / 70.2 / 88.2. Pin: "the paper's columns start where the image's
columns start".

The `#` cell used to carry the 12px left padding that separates every amount.
That padding was wider than the old column (about 16–19px), so the number and its
header left their cell and printed over `Item`. The gutter then moved from the
left of each cell to its right, which fixed that and put every text box on the
image's own edge: a column carries the image's column plus the gutter after it,
so its content box starts at the image's column edge and ends one gutter before
the next column. `padding-right:3%` on every header and cell, `padding-right:0`
on the last column, because the sheet ends there. A fixed 12px put the ink about
2.5–3% right of the image whenever the paper was not 400px. Measured, and the same at 500, 520 and 620px: `# 0–3 |
Item 6–59 | Qty 62–67 | Unit price 70–85 | Line total 88–100`, against the
image's 0–3.04 / 6.08–59.1 / 62.16–67.2 / 70.2–85.1 / 88.2–100. This also put the
`#` digit back at the image's 3%; the `qidx` class and the `qname` header class
went with the change, and the name cell needs no padding of its own.

The one gutter the TOTAL row still had to be given by hand is the count's: the
item amounts end 3% inside the Qty column, so `.qtotal-qty{padding-right:3%}`
puts the count on that same edge. Without it the count sat 26px right of the
image's.

The image's greys now come from the shop theme, not from Tailwind slate:
`drawCanvas` reads `--ink`, `--ink-2` and `--km-muted` from `<html>` with
`getComputedStyle(root).getPropertyValue(...)` on each draw (`qImgInk`), and keeps
the old hexes as the fallback for Node, which has no document. No cache: three
property reads cost less than keeping them in step with the theme. A headless probe in the real theme shows the
canvas filling `oklch(0.148 0.004 228.8)` and `oklch(0.56 0.021 213.5)`, which
paint as the paper's `rgb(9, 11, 12)` and `rgb(103, 120, 124)`. No text fill is
gone. The table rules follow the theme too: the header rule, the balance rule and
the rule above the notes take `--line`, and the hairline between item rows takes
`--line-2` (a color-mix, which canvas paints as a real grey: `rgb(238, 239, 241)`
against `--line`'s `rgb(227, 231, 232)`). Only the white page keeps its own
value. Both sides of the pin were seen red: a fill and a stroke.

The image also matches the paper's weights now: item names and the row amounts
share one `ROW_WEIGHT` of 400 (the wrap is measured with the same value, so the
ink can never outgrow its measured row), the line total is 400, and a fee or
payment line's label is 500 as `.qcharge-item .lab` has it. The fee amount stays
600. Pin: "the image draws names, line totals and fee labels at the paper's
weights" (seen red when the constant goes back to 600). Pin: "the image takes its greys from the
shop theme".

The sheet is always white, so the image must take the **light** theme's ink even
when the app is in dark mode. It did not: the dark tokens are near-white, so the
preview drew white ink on a white sheet and looked empty and washed out. The
read drops the `dark` class and puts it back, so no frame is painted in between. Measured in Chromium: 83,063 ink pixels and the
same 247,438-byte PNG in both themes (22,469 before). Pin: "the image is a white
sheet in dark mode too".

Print was checked with the same probe under `emulateMedia({media:"print"})`, at
688px (A4 less the 14mm margins) and 620px: the print block only changes type
size, so the 3% gutter survives as 3% (20.6px at 688), the content boxes stay
`0–3 / 6–59 / 62–67 / 70–85 / 88–100`, and the custom print fee ends at 100%,
exactly on the Line total column's right edge, as the image draws it. Nothing
drifted, so no CSS changed.

A blank buyer now reads "Buyer name" on the paper and in the image; the image
drew a shorter "Buyer". The image also draws that placeholder in the muted ink
and weight the paper gives it (`#64748b`, weight 500), so a draft PNG does not
look filled in; a real name keeps the full buyer ink. Pin: "the paper and the
image share one buyer placeholder, drawn muted" (seen red on the old string and
on the full ink colour).

### Optional polish close-out

- Re-run `impeccable detect` / shot on Quotation after the freeze + invoice qty
  changes if closing A-only findings
- Do **not** mark the critique closed until B/C are decided or explicitly
  dropped

---

## Suggested next session order

1. Run the browser suite on the tree as it stands:
   `npm run e2e:quotation` (twenty specs, forty-two tests). If
   `quote-color-guard` fails on the delivered step again, take its
   `error-context.md` snapshot; if it passes, the guard on the re-read is what
   saved it and the doc's open item closes
2. Look at the folded Fulfillment summary line and the Completed pill
3. Watch the reload-on-`clientSrc` change on a hot tab (new blob, clean tree →
   reload; unsaved draft, focused text field, or open confirm → no reload)
4. Look at the C toolbar at a wide layout and a ~1000px window
5. Live migrate 009 only when asked
