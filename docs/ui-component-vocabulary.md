# UI component vocabulary

Source of truth: the `<style>` block in `webapp/index.html`. Do not add a
parallel button or badge system — extend these classes.

Type scale on `:root`: `--text-xs` (11px) through `--text-xl` (20px). Body text
uses `--text-md`. Hero totals and grand-total figures may keep raw pixel sizes
(36px / 30px / 24px); everything else should use `var(--text-*)`.

**Colour text rule:** do not use `--primary` as ordinary label or body colour.
Use `--ink`, `--ink-2`, `--km-muted`, or `--accent-ink` where the design means
accent-coloured text (e.g. `.chip`, `tr.unit td`).

---

## `.btn`

**Purpose:** Standard actions — toolbar, cards, modals, inline controls.

**States (from CSS):**

- Default — `var(--surface)`, `var(--line)` border, `var(--ink-2)` text
- `:hover` — `var(--hover)` background, `var(--line-hover)` border
- `:active` — `translateY(.5px)`
- `:disabled` — `opacity: .4`, default cursor
- `:focus-visible` — only `.btn.danger` and `.btn.blue` define an outline today
  (danger ring vs `--ring`); other variants have no dedicated rule yet

**Variants:**

| Class | Role |
|---|---|
| `.ghost` | Muted transparent control; hover darkens text to `--ink` |
| `.primary` | Filled primary; hover darkens with `color-mix` on `--primary` |
| `.small` | Tighter padding; still `--text-sm` |
| `.icon` | Compact square-ish control; `--text-sm`, `line-height: 1` |
| `.icon.btn-x` | 28×28 remove control; literal × at `font-size: 0`, bars drawn with `::before` / `::after` |
| `.danger` | Destructive outline at rest; solid `--danger` on hover/active; danger focus ring |
| `.blue` | Quotation save — primary fill, weight 600; ring on `:focus-visible` |

**Type token:** default `--text-sm` (including `.small` and `.icon`).

**Do not:** invent `btn-secondary`, Material-style FABs, or size classes outside
`.small` / `.icon`. Do not paint default button text with `--primary`.

---

## `.field`

**Purpose:** Column label stacked above a control (`input`, `select`, or `.ctl` wrapper).

**States:**

- Default label — `--text-sm`, `--km-muted`, weight 500
- `.needs-attention` — label `--destructive`, weight 650; matching input border
  uses destructive tones on hover/focus
- `.attn` — warning line under the control (`--destructive`, `--text-sm`); shown
  when `.needs-attention`
- `.attn-pulse` — short animation on attention (respects `prefers-reduced-motion`)
- Labor warning — pair `needs-attention` with `aria-invalid="true"` on the input
  (Products zero-labor pattern)

**Type tokens:** labels usually `--text-sm`; some dense panels override labels to
`--text-xs` (e.g. `.prod-extras .field label`, `.litem .field label`).

**Do not:** float labels beside inputs or add a second field wrapper class.

---

## `.card`

**Purpose:** Bordered surface with optional header and body.

**Pieces:**

- `.card` — shell: `--km-card`, `--line`, `--radius-xl`, shadow
- `.card-h` — header row; bottom border `--line-2`
- `.card-h h2` — section title: `--text-sm`, uppercase, `--km-muted`
- `.card-h .sub` — secondary line in header: `--text-sm`, `--muted-2`
- `.card-b` — padded body

**Calculator (`#panel-calculator` only):**

- `.card-h` — no padding/border (toggle is the header)
- `.card-toggle` — full-width header button; inherits title styling via `font:
  inherit`; uppercase; hover `--hover`; `:focus-visible` ring
- `.card.is-collapsed` — toggle loses bottom border; chevron rotates
- `.chev` — CSS-drawn caret in the toggle

**Type token:** headings `--text-sm` (global `.card-h h2`).

**Do not:** duplicate `.card-h h2` font rules under `#panel-calculator`; layout
overrides only.

---

## `.tabbtn`

**Purpose:** Primary tab strip in `.tabrail`.

**States:**

- Default — transparent, `--km-muted`, `--text-sm`, weight 600
- `:hover` — `--ink-2` on `--hover`
- `[aria-selected="true"]` — `--primary` fill, `--primary-foreground` text (hover
  unchanged)
- `:focus-visible` — 2px `--km-accent` outline
- `.tab-notice` — amber count pill on the tab; on selected tab, colours invert
  for contrast on primary fill

**Responsive:** `@media (max-width: 640px)` — `font-size: var(--text-xs)`, tighter
padding.

**Type tokens:** `--text-sm` (desktop), `--text-xs` (phone).

**Do not:** use `.tabbtn` for the More menu (`.tabmore-btn` / `.tabmore-item`).

---

## Chips and status tones

### `.chip`

**Purpose:** Compact accent pill (e.g. rate strip chips in Calculator).

- Background `--accent-soft`, text `--accent-ink`, `--text-sm`, pill radius

**Do not:** use `.chip` for order/payment status; that is `.stat`.

### `.stat` + `statusTone()`

**Purpose:** Status pills (payment, production, delivery, etc.). Class suffix
comes from `statusTone(value, kind)` in script:

| Class | Meaning (examples) |
|---|---|
| `.on` | Fully Paid, Paid, Delivered, Quote Sent, Done, … |
| `.mid` | Started, DP paid, In transit |
| `.off` | Everything else (default grey) |

Base `.stat`: `--text-xs`, pill border, default `--grey-soft` / `--grey`.
Tones only swap background, border mix, and text colour — not a second badge
component.

**Do not:** add Bootstrap-style `.badge` or duplicate tone logic in CSS only.

---

## Modals

**Purpose:** Blocking overlays for confirm, order item, colour pickers, etc.

**Structure:**

- `.modal-overlay` — fixed full-screen scrim (`--overlay`), blur, centres `.modal-card`
- `.modal-overlay[hidden]` — `display: none`
- `.modal-card` — dialog surface; title `--text-lg`, body `--text-md`
- `.modal-actions` — foot row; primary confirm uses `.btn.primary`, destructive
  confirm uses `.btn.danger` (filled in modal context)

**Order modals:** `#orderItemOverlay`, `#orderColorOverlay` — same overlay pattern;
fields use `.field` spacing.

**Dismissal (existing behaviour):** overlay click and `Escape` where already
wired in script (`openConfirm`, order/colour modals). Do not add new dismiss paths
without matching the confirm pattern.

**Do not:** use browser `alert` / `confirm` for shop flows; use `openConfirm`.

---

## Phase 1 proof screen

Calculator (`#panel-calculator`) was the one-screen migration check: card
headers use shared `.card-h` / `.card-toggle` tokens; no Calculator-local
duplicate of heading `font-size`. Display figures (`.hero-top .val`, `.gt .val`)
remain raw px by design.