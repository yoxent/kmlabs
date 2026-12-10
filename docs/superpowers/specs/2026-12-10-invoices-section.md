# Invoices section (hybrid)

Written 2026-12-10, built the same day. This file records what the shop decided
and why. How the section behaves is in `AGENTS.md` and in the code comments; it is
not repeated here.

## Why it is a section, not a list of quotes

Orders already lists every quote with buyer, total, status and payments, so a
second list over the same records would add nothing. A bill is different in kind:
it is a record of **what the buyer was given**. Its number, its issue date and its
figures are fixed at issue, because `quoteGrandTotal` on a live quote moves and a
bill must not. That fixed copy is the only reason the section exists.

The paper is not moved. It stays beside the Quotation editor, and moving it into
the invoice menu stays deferred (`docs/deferred-2026-12-09-open-work.md`).

## The void decision

A void is not an edit of a bill, and not a delete. It is a mark on the side, so
the bill the buyer holds and the record keep saying the same thing. The reason
field is what separates "the buyer cancelled" from "we priced it wrong", months
later, with nobody left to ask; it is the audit trail the shop wants. A void moves
no cash: payments live on the quote.

### Why there is no un-void

Two reasons, both in the stored shape:

1. **The merge cannot express absence.** The void list is a union where the stored
   entry wins, so a void is the *presence* of an entry and an un-void would be its
   *absence* — and absence does not travel. A page that still holds the entry puts
   the void back on the next save. Every removal in this codebase therefore needs
   a tombstone, and a server-owned one at that. An un-void would mean a second
   list, a second merge rule, a second server-owned field and its own tests.
2. **An un-void can leave two live bills on one quote.** A void frees the quote,
   so the replacement takes the next number. Un-voiding the old bill after that
   leaves two live bills for one quote, and the first paper, already in the buyer's
   hand, says `VOID`. The record would contradict the printout.

The replacement is cheap: two presses and the next number, and the follow-up
press below removes the second one.

## The replacement press

The void's note offers `Issue replacement`, so the shop does not find the quote in
the picker again. It sits on the note, not on the voided row's kebab: the spec's
word was "straight away", and the note is already where the void reports itself.
The price is that the offer lives as long as the note — a reload or another press
clears it, and then the picker is the path again.

The replacement copies the quote **as it is now**, not the bill it replaces. That
is what a void is for, and it is also the trap: a void for the wrong buyer would
quietly reissue with the same wrong buyer. So when the quote's total no longer
matches the total the voided bill froze, the press asks first, with both figures,
in the shared dialog. An unchanged total costs one press. The decision compares
cents, not words: the picker's candidates and the bill's row both carry the total
in cents, so a change to the money wording cannot hide the question. The label is
read only to say the figure in the dialog, so no second money helper exists.

Two presses in a row cannot make two bills: `issue` reads the state the first
press already wrote, and refuses the quote as invoiced.

## What is not built, and why

- No un-void (above). The replacement is its own press, never a combined "void
  and reissue": one write per press keeps the freeze and the number series
  simple.
- No Copy image or Download PNG. Print is the hand-out path; the PNG path is
  blob- and canvas-owned.
- A bill is not linked back to later payments: `paid` is the figure at issue, and
  a second invoice is how the shop bills more.

## What would change the plan

The browser job is the unproven part. `e2e/invoices.spec.mjs` is the twenty-first
entry in `e2e/quotation-job.mjs`, so `npm run e2e:quotation` runs 21 specs (43
tests) inside `globalTimeout` 15 min, under the CI job's `timeout-minutes: 20`.
That job has **not** been run since the invoices spec joined it, so two facts stay
open:

1. **The invoices spec is not flaky against the seeded copy.** It seeds its own
   quote through `buildPublicOrder` and retries on `409`, because the committed
   catalogue seed holds no quotes — a fragility no other spec has.
2. **The job still fits 15 min, with one retry allowed in CI.** The cap was reached
   once before, by an unwarmed route compiling inside the first test that opened
   it; `SECTIONS` in `e2e/global-setup.mjs` now names every section for that
   reason (pinned in `tests/e2e-isolation.test.mjs`).

To close it: a green run, and a duration in the final line (e.g. `43 passed
(9.4m)`) comfortably below 15 min with no `⚠ flaky` entry for the invoices spec. A
red or flaky invoices spec points at the seed or the section warm-up, not at the
merge. If the seed proves fragile, the fix is a quote in the committed catalogue,
not a retry.

## Two devices, one bill

A page cannot bill a quote twice: the second press reads the state the first one
wrote and is refused. Two devices could, because each minted its own bill and the
server's union kept both.

The server now refuses that write. `duplicateLiveBill` names the quote a write
would bill twice — a bill the stored list does not hold, for a quote the stored
list already bills live — and `writeState` answers `conflict`. The route returns
it as a `409`, the same code a stale write gets, so the losing page re-fetches,
adopts the bill that landed and retries without its twin. Its own press is gone,
which is the point: the buyer holds one paper.

A void frees its quote, so the replacement a void invites is never refused. The
check is on the incoming bill's quote, not on the numbers, and it runs inside the
write's transaction, so the two devices cannot pass it at once.

## Checks

`tests/invoice-model.test.mjs` holds the model rules and the panel pins.
`e2e/invoices.spec.mjs` is the one walk a person runs: issue, freeze, the billed
mark, the void behind its dialog, and the next number. `tests/section-path.test.mjs`
pins `invoices` as a flat section.
