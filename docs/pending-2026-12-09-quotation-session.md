# Pending — Quotation / Impeccable session (2026-12-09)

Session cut here. Shipped in this thread (and the polish/fee work before it):
custom print fee stamp + UI, reopen-on-locked-field modal, freeze widened to
fees / specials / payments (notes stay open), Copy image → Quote Sent + today,
empty ₱0 money boxes, invoice **Total qty**, zero-fee hint removed.

Do not treat this file as accepted product decisions — it is a handoff list.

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
  (Base UI sheets: Receive weight, Customize, mobile sidebar), or `dialog[open]`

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

### 3. Owner e2e for tonight’s freeze change

Unit tests green. Browser job not owner-run after widening the freeze.

```bash
npm run e2e -- e2e/commercial-freeze.spec.mjs
```

(Also in `npm run e2e:quotation`.) Expect: packing / payments disabled while
Quote Sent; delivery still moves; locked-field click opens *Edit a sent quote?*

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

### Still open — B then C (do not close the critique while these remain)

| Scope | Theme | Notes |
| --- | --- | --- |
| **B** | Accent / dual primary | Critique deferred; One Signal Rule — accent only where the shop acts or money is suggested |
| **C** | Toolbar density | Quotation toolbar / preview actions crowding |

### Optional polish close-out

- Re-run `impeccable detect` / shot on Quotation after the freeze + invoice qty
  changes if closing A-only findings
- Do **not** mark the critique closed until B/C are decided or explicitly
  dropped

---

## Suggested next session order

1. Owner-paste `e2e/commercial-freeze.spec.mjs` green/red
2. Look at the folded Fulfillment summary line and the Completed pill
3. Watch the reload-on-`clientSrc` change on a hot tab (new blob, clean tree →
   reload; unsaved draft, focused text field, or open confirm → no reload)
4. Impeccable **B**, then **C**, or explicitly defer/drop them
5. Live migrate 009 only when asked
