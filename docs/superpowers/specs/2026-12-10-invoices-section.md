# Invoices section (hybrid)

Written 2026-12-10. **Built** in the same commit. Product owner decision: keep
the paper beside the Quotation editor, and add an **Invoices** section whose one
surface is the **history** of issued bills. Moving the paper into the invoice
menu stays deferred (`docs/deferred-2026-12-09-open-work.md`).

## Why a list of quotes would not do

Orders already lists every quote with buyer, total, status and payments. A second
list over the same records adds nothing. An invoice earns its own section only
by being a **record of what the buyer was given**: its own number, its own issue
date, and numbers frozen at issue. `quoteGrandTotal` on a live quote moves; a
bill must not.

## The four decisions (owner, 2026-12-10)

1. **Identity:** own `INV` number plus a frozen copy. `invoiceFromQuote` copies
   the buyer block, the line titles and amounts, the special requests, the fees,
   the goods, the total and the paid figure at issue time.
2. **Rows:** only issued invoices. No quote appears until a bill is issued for
   it, and a quote can be issued once.
3. **Row action:** the bill opens read-only, with Print. No editor, so a bill
   cannot be changed by accident.
4. **Nav shape:** one flat `Invoices` item. A nested child would hold one view.

## Where it lives

| Piece | File |
| --- | --- |
| Model: `invoiceFromQuote`, `normalizeInvoices`, `mergeInvoices`, `nextInvoiceNumber`, `invoiceNumberFor` | `lib/shop-model.mjs` |
| Write path | `lib/state.ts` (`merged.invoices`) |
| Section path | `lib/section-path.mjs` (`SHOP_SECTIONS`) |
| Nav | `components/shop/shop-nav.ts` |
| Shell mount, `data-invoices-react` | `components/shop/shop-shell.tsx` |
| Panel | `components/shop/invoices-panel.tsx` |
| Blob: `TABS`, `#panel-invoices`, `normalizeState`, `buildInvoicesShopView`, bridge `invoices` | `webapp/index.html` |

The blob has **no vanilla fallback** for this section: it is new, so there is no
pre-peel table to mirror, and the shell is React for every section already. The
panel is the only surface.

## Merge rule

`mergeInvoices` is a **union by id**, and an id both sides hold keeps the stored
copy. A stale page can add a bill, never rewrite one — the same rule
`normalizeQuote`-level merges use for a completed order, applied to a single
immutable record.

Numbers are minted from the list the page holds (`nextInvoiceNumber`), so two
devices can mint the same number. The one that arrives second is renumbered to
the next free number instead of sharing it. A duplicate number is a worse fault
than a gap in the series.

## A billed quote says so where the shop works it

`quotationView` carries `invoiceNumber` (`invoiceNumberForQuote(invoices, quoteId, voided)`),
and two surfaces paint `Billed INV00001` under the quote number: the Quotation
panel and the Orders list (`ordersView.invoiceNumber`, `data-order-billed` on the
row's number cell). Both read the same helper, so they cannot disagree. The shop
does not have to open Invoices to know a quote was handed out as a bill. The blob's
vanilla editor and its Orders table do not paint it: both surfaces are peels.

## Void

A void is a list of its own: `state.voidedInvoices = [{ id, at, reason }]`, with the
bill id, the day, and an optional short reason the shop types in the same dialog
(80 characters; empty is allowed). The cap and the trim are written once, in
`voidEntry`, so the writer and both readers cannot disagree about the length. The
reason separates a cancelled order from a pricing mistake without touching the bill. The bill record is never touched. `mergeVoidedInvoices` is a
union by id and the stored entry wins, so a stale page can mark a bill void but
never un-mark one. There is no delete and no un-void.

What a void changes:

- The row stays, muted, with the number struck through and a `Void` badge; the
  balance cell says the void day instead of a balance nobody will pay.
- The row shows the reason under the number, and the open bill and its print carry
  `VOID · day · reason`, so a printout cannot pass as a live bill and says why.
- The picker offers that quote again, and the replacement bill takes the **next**
  number. A void frees the quote, never a number.
- The Quotation editor drops its `Billed INV…` line, because
  `invoiceNumberForQuote` skips a voided bill.

The press sits behind the row's kebab (`RowActionsMenu`), and it asks first in the
shop's shared confirm dialog. The question names the bill, the buyer, and any
money already paid against it. A void moves no cash: payments live on the quote.

### Why there is no un-void

Two reasons, both in the stored shape:

1. **The merge cannot express absence.** `mergeVoidedInvoices(stored, incoming)` is
   `normalize(stored ++ incoming)` with the first entry winning. A void is the
   *presence* of an entry; an un-void would be its *absence*, and absence does not
   travel — a page that still holds the entry puts the void back on the next save.
   Every removal in this codebase therefore needs a tombstone, and
   `deletedProductIds` is server-owned for exactly that reason. An un-void would
   mean a second list, a second merge rule, a second server-owned field and its own
   tests.
2. **An un-void can leave two live bills on one quote.** A void frees the quote,
   so the replacement takes the next number. Un-voiding the old bill after that
   leaves two live bills for one quote, and the first paper, already in the buyer's
   hand, says `VOID`. The record would contradict the printout.

The replacement is cheap: two presses and the next number. The reason is what
turns a hole in the series into an explanation (`INV00003 · Buyer cancelled`),
which is the audit trail the shop wants. If mis-presses turn out to be common in
practice, the fix is a follow-up "Issue the replacement?" after a void, not a
growing undo mechanism.

## What is not built

- No un-void, and no "reissue as" shortcut that voids and issues in one press.
- No Copy image or Download PNG. Print is the hand-out path; the PNG path is
  blob- and canvas-owned.
- The paper is not moved. The Quotation paper stays beside the editor.
- A bill is not linked back to later payments: `paid` is the figure at issue.
  A second invoice would be the way to bill more.

## Checks

`tests/invoice-model.test.mjs` covers the freeze, the number series, the shape,
the union, the renumber, the void list (shape, union, stored entry wins), the two
readers that skip a voided bill, the two whitelists, and the panel pins for the
badge, the kebab press and the VOID mark. `e2e/invoices.spec.mjs` walks the void
behind the dialog, the server copy, the re-offered quote, the next number and the
reload. `tests/section-path.test.mjs`
pins `invoices` as a flat section. The browser suite is the owner's to run.

### The 21-spec job has not been run since this spec joined it

`e2e/invoices.spec.mjs` is the twenty-first entry in `e2e/quotation-job.mjs`, so
`npm run e2e:quotation` now runs 21 specs (43 tests) inside
`globalTimeout` 15 min, under the CI job's `timeout-minutes: 20`. That job has
**not** been run since the invoices spec joined it, so two facts are unproven:

1. **No test in the invoices spec is flaky against the seeded copy.** The spec
   seeds its own quote through `buildPublicOrder` and retries on `409`, because
the committed catalogue seed holds no quotes.
2. **The whole job still fits 15 min, with one retry allowed in CI.** The cap was
   reached once before, by an unwarmed route compiling inside the first test that
   opened it — the reason `SECTIONS` in `e2e/global-setup.mjs` now names every
   section (pinned in `tests/e2e-isolation.test.mjs`).

What a run must show to close this: a green `npm run e2e:quotation`, and the
duration in the final line (e.g. `43 passed (9.4m)`) comfortably below 15 min with
no `⚠ flaky` entry for `invoices.spec.mjs`. A red or flaky invoices spec means the
seeded quote or the section warm-up is the suspect, not the merge.
