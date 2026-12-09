# Products: the peel's name box shares its id with the hidden vanilla row

Found while repairing `e2e/product-rename.spec.mjs`, 2026-12-08.

## Symptom

After the Products tab peels, the document holds **two** `input` elements with
`id="pn-<product id>"`: the React card's name box and the hidden vanilla row's
mirror. Every spec or script that reaches for `#pn-<id>` gets a strict-mode
violation in Playwright (two matches), and `document.getElementById("pn-<id>")`
silently picks whichever comes first in document order.

## Impact

Low: the in-page reader (`products-panel.tsx`, the "scroll to the selected
product" helper) wants either, and both write the same field. The practical cost
is on tooling and any future `label[for="pn-…"]` association, which can bind to
the wrong box.

## Decision (2026-12-09)

**Products only** in this fix. Calendar chip doubles are a different shape
(shared `data-cal-*` across two grids; blob already prefers
`[data-calendar-panel] .cal-grid`) and stay open below.

**Visible keeps `pn-<id>`.** React scroll/focus
(`getElementById("pn-" + …)` in `products-panel.tsx`) and labels need the
on-screen box to own that id. Do not move the id to a `pn-*-react` suffix.

**Hidden vanilla does not keep a twin id.** Under the peel, `#plist` is cleared
(shell on mount + `renderProducts` while `productsReactPeelActive`) so leftover
cards from the pre-peel paint cannot collide. Vanilla still emits `pn-<id>` when
the peel is off. Value mirroring does not need a shared HTML id; blob name
lookups that use `data-field="product:…:name"` stay on the vanilla surface when
it is painted.

## Status

- Products `#pn-*` collision: **fixed** 2026-12-09 (clear `#plist` under peel).
- Calendar chip doubles: **still open** (scope to `[data-calendar-panel]` in
  specs; not part of the Products fix).

## The same trap on the Calendar (found 2026-12-08, after a spec run)

The Calendar peel keeps its vanilla grid alive rather than removing it:
`html[data-calendar-react="1"] #calendarVanillaSurface{display:none}` hides it,
but `#calGrid` is still in the document and the blob keeps painting chips into
it on every data change (`renderCalendar`). So after any save or schedule write,
**each chip exists twice** — `#calendarReactHost .cal-grid` and
`#calendarVanillaSurface #calGrid` — with identical `data-cal-quote`,
`data-cal-kind`, `data-cal-date` and `title`.

`e2e/product-rename.spec.mjs` counted chips with
`[data-cal-day=…] [data-cal-quote=…][data-cal-kind="production"]`, saw 2, and
reported it as *the scheduled set lands on today's chip* — a message about the
rename for a duplicate in a hidden grid. Measured on the e2e copy: unscoped 2,
`[data-calendar-panel]`-scoped 1, `#calendarVanillaSurface` `display: none`.
The spec now scopes to the panel, the same remedy as the Products name box, and
that is the pattern for any locator on a peeled section: scope it to the
React panel's marker attribute, never to the bare `data-*` the two surfaces
share.

## The whole peel, measured (2026-12-08)

Every spec selector was loaded into the live app and counted after each tab, so
the doubles are facts rather than guesses. Inside a hidden `*VanillaSurface`:

| selector | hidden vanilla / total | consequence |
| --- | --- | --- |
| `[data-cal-day]` | 35 / 35 | the whole calendar grid doubles; scope to `[data-calendar-panel]` |
| `.litem` `.lt` `.litem-toggle` `.litem-nums` | 6–1 / double on Quotation | already scoped to `#quotationReactHost` / `[data-quotation-panel]` |
| `.line-colors-toggle` | 2 / 4 | `colorTheLine` already scopes to `#quotationReactHost` |
| `.gt .val` | 1 / 2 | `line-edit` already scopes to `[data-quotation-panel]` |
| `#btnSaveQuote` | 1 / 1, hidden | **not** a double, and worse: two specs asserted its text and so proved a label nobody can press |

The toolbar one is the interesting case. The React save button lives in
`#quotationToolbarHost`, not inside `[data-quotation-panel]`, and it had no
marker, so there was no way to name it — the only `#btnSaveQuote` is the hidden
vanilla button, and `customer-card` / `delivered-status-correction` read its
words. It now carries `data-quotation-save` and both specs read
`#quotationToolbarHost [data-quotation-save]`; measured, the React button is one
and visible, the vanilla one is one and `display: none`.

Deliberate hidden reads, left alone: `cascade.spec.mjs` measures the vanilla
`.field` cascade (its subject *is* the vanilla markup), and `payments-ledger`
empties `#qPaymentList` on purpose to prove the save reads that mirror.

Unlike the Products case this one is not only cosmetic: a locator that happens to
work before the blob repaints starts failing after it, which is why the spec went
from 1 skipped to 2 chips between two runs of the same code.
