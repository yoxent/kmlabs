# Products: the peel's name box shares its id with the hidden vanilla row

Found while repairing `e2e/product-rename.spec.mjs`, 2026-12-08. Not fixed there —
the spec scopes to `[data-products-panel]` instead, which is also what a person
sees.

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

Unlike the Products case this one is not only cosmetic: a locator that happens to
work before the blob repaints starts failing after it, which is why the spec went
from 1 skipped to 2 chips between two runs of the same code.

## Likely fix

The Quotation peel already solved this by suffixing its React ids (`qRateSetReact`,
`qDeliveryDateReact`, `qCustomerSearchReact`) and leaving the vanilla surface's
names to the blob. The Products panel needs the same split: either give the React
input a distinct id (`pn-<id>-react`) and keep the vanilla `pn-<id>`, or give the
hidden row a prefixed id and leave the visible one as `pn-<id>`. Whichever is
chosen, the label reads the same id, and the spec's `[data-products-panel]` scope
can then be dropped.
