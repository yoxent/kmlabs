/* Specs the standing quotation CI job runs, in one place.

   `npm run e2e:quotation` → `scripts/e2e.mjs --quotation` expands this list and
   forces the committed catalogue seed (same path as a bare `npm run e2e --
   <spec>`), so a local machine with `test-data/shop-copy.json` cannot silently
   drive print-enabled live products into the button-Save path. `tests/docs-sync`
   reads the same export, so the count and the AGENTS.md name list cannot drift
   from the job. */

export const QUOTATION_SPECS = [
  "e2e/payments-ledger.spec.mjs",
  "e2e/line-edit.spec.mjs",
  "e2e/toolbar-save.spec.mjs",
  "e2e/customers-mode.spec.mjs",
  "e2e/customer-card.spec.mjs",
  "e2e/customers-filter-empty.spec.mjs",
  "e2e/customer-pick.spec.mjs",
  "e2e/saved-picker.spec.mjs",
  "e2e/delivered-status-correction.spec.mjs",
  "e2e/closed-order-production.spec.mjs",
  /* A closed order's money box: open on every status, and a row edit lands. The
     inverse of the pre-2026-12-13 rule, which this spec would fail. */
  "e2e/closed-order-money.spec.mjs",
  "e2e/category-chips.spec.mjs",
  "e2e/calculator-input-conflict.spec.mjs",
  "e2e/stale-page-conflict.spec.mjs",
  "e2e/inventory.spec.mjs",
  "e2e/quote-color-guard.spec.mjs",
  "e2e/product-rename.spec.mjs",
  "e2e/send-confirm.spec.mjs",
  "e2e/color-rename.spec.mjs",
  "e2e/customers-sort.spec.mjs",
  "e2e/fulfillment-fold.spec.mjs",
  /* Not quotation chrome, but it writes the same full state row: a bill and a void
     are lost by the same merge faults this job exists to catch. */
  "e2e/invoices.spec.mjs",
  /* The Overview's plain CSS columns, its table and its lists come from one
     snapshot, so the only proof that they reach a browser is this spec. It seeds
     its own spool, product and orders, so the catalogue seed it runs on does not
     matter. */
  "e2e/overview.spec.mjs",
];
