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

## Likely fix

The Quotation peel already solved this by suffixing its React ids (`qRateSetReact`,
`qDeliveryDateReact`, `qCustomerSearchReact`) and leaving the vanilla surface's
names to the blob. The Products panel needs the same split: either give the React
input a distinct id (`pn-<id>-react`) and keep the vanilla `pn-<id>`, or give the
hidden row a prefixed id and leave the visible one as `pn-<id>`. Whichever is
chosen, the label reads the same id, and the spec's `[data-products-panel]` scope
can then be dropped.
