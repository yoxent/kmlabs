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

1. **The invoices spec is not flaky against the seeded copy.** It writes its own
   saved quote as a plain record and retries on `409`. Nothing in that quote comes
   from the catalogue: the bill copies the line's title and amount, so the seed
   needs no product, no spool colour and no stock. The committed catalogue's one
   quote (`KM00001`) cannot serve the walk: it is completed (`Quote Sent` +
   `Fully Paid` + `Delivered`), and a completed record is locked —
   `mergeQuoteRecords` re-imposes it and the editor refuses changes — so the price
   move in step 5 can never land. Owning a quote is the one fragility no other
   spec has.
2. **The job still fits 15 min, with one retry allowed in CI.** The cap was reached
   once before, by an unwarmed route compiling inside the first test that opened
   it; `SECTIONS` in `e2e/global-setup.mjs` now names every section for that
   reason (pinned in `tests/e2e-isolation.test.mjs`).

To close it: a green run, and a duration in the final line (e.g. `43 passed
(9.4m)`) comfortably below 15 min with no `⚠ flaky` entry for the invoices spec. A
red or flaky invoices spec points at the seed or the section warm-up, not at the
merge. If the seed proves fragile, the fix is an open (not completed) quote in the
committed catalogue, not a retry.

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

### What the losing page says

Measured before the fix, with `tests/invoices-409.test.mjs`: the retry carried the
twin again (renumbered `INV00002`), the server refused it a second time, and the
page kept both bills. The note read "Invoice INV00001 issued." because it was
matched by number, and that number was the other device's bill. The page's own
bill stayed on screen, never stored, while the sync retried every 350 ms.

Now `twinInvoiceIds` names the bill the reply already bills live, the retry sends
it no more, and the write lands. The note is `invoiceIssueNote`: it finds the bill
by the id this page minted, and when that id is gone it names the live bill on the
same quote — "Invoice INV00001 was already issued on another device. This page
adopted that bill." A press with no row behind it still withdraws its note. A void
this page made in the same write is merged first, so its replacement is not read
as a twin.

## A send issues the bill

The paper a buyer holds is what they pay against, so the move to Quote Sent
issues its bill. `sentBillPlan` is the rule and `billSentQuote` carries it out. A
quote with no live bill gets one. A quote a live bill already covers was frozen
from an older paper — the shop billed it before sending, or reopened it, changed
the price and sent it again — and an issued bill never changes, so that bill is
voided with the reason **Invoice update** and the send takes the next number.
Numbers are not reused, so a re-send spends one.

Both paths that send call it: the Order status dropdown, and the copy's Yes
inside `saveQuote`. The dropdown **files the record in the same press**
(`fileSentQuote` writes the draft as the stored record, then `commit()`, then the
bill) and bills that record. It used to stamp only the draft and bill it: the
record stayed Pending, so after a reload nothing was frozen — the editor took new
lines a live bill had frozen, and Update quote saved them with no new bill. No
field guards run on this path; the copy's Yes keeps them in `saveQuoteFromButton`,
and a draft with no record still writes nothing, because a bill needs a number.

The copy path has browser evidence, not only a reading of the code. Measured on
`pg:dev` (:3999), quote `KM00021` was copied with **Yes** and `INV00008` was
issued. The same quote was reopened, copied again and answered **Yes**:
`INV00008` was voided with the reason **Invoice update** and `INV00009` was
issued. The Invoices list then showed `INV00008` void with that reason, and
`INV00009` live. So the two call sites are recorded together, each with the bill
it wrote.

### The send test's first red run

The walk's first run failed at "the seeded quote did not load": the status select
was not in the page for 20 s. The seed writes through the state API, behind the
page's back, and `openSavedQuoteById` reads the page's own copy of the quotes — it
answered false for a record the page had never pulled, so the blank draft stayed
on screen. The select mounts only while the Fulfillment card is open, and a blank
Pending draft keeps that card folded, so the locator found nothing.

The fix is one line in the spec: `reloadShop` after the seed, which is the pull.
`npm run e2e -- 4010 invoices` then gave 2 passed. That is this spec alone, not
the 21-spec job above.

### The send files the record

Measured on `pg:dev` (:3999) with the test quote `KT00001` (Pending, and a test
quote writes no bill of its own): the dropdown was set to Quote Sent, and the
server's record then read `Quote Sent` while the panel froze. Reopening it wrote
`Pending` back to the record and unfroze it. That is the filing half only. The
bill half is the spec's third test, `e2e/invoices.spec.mjs`: it sends once, reads
`Quote Sent|1` from the server, reloads, checks the frozen line, then presses
Update quote and finds one bill and the same line price.

One bill per send. A quote that is already Quote Sent writes nothing when it is
copied again, because the paper did not change. The Update quote that follows a
dropdown send writes no second bill either, or the bill just issued would be
voided for the same paper. A test quote, a quote with no lines, and a draft with
no record write nothing: a draft has no number to bill against, so its first
save is when the bill follows.

A bill with money paid against it is not a refusal. The void moves no cash: the
payments live on the quote, and the replacement freezes them again, so the new
bill carries the paid figure.

## The first run failed on a shop it never seeded

The first run of the walk died at its seed step: "the copy has no product whose
parts can take a color the spool offers". The page snapshot in
`error-context.md` shows why. It listed `E2E Test Part` — the committed
catalogue's only product — next to `Katinko 3g Hinge Type Case`,
`Katinko 3g Pickleball` and `Pop Grip`, and rate slots `E2E rates` and
`Rates 10 Dec 2026`. No file in the repository holds that mixture: the catalogue
holds one product, and `test-data/shop-copy.json` holds the seven real products
and none named `E2E Test Part`.

So the run read a shop it never seeded. **The exact server was never identified.**
The run's own seed file was overwritten by the wrapper's restore, and the trace
kept no response bodies, so the evidence is the page and nothing else. The
`Dev mode` banner was on, which rules out the live Postgres shop.

The two fixes come from that, not from a guess at the stray server:

1. **A bare run cannot attach to someone else's server.** `reuseExistingServer`
is now `false` in `playwright.config.mjs`; a busy port fails clearly instead of
answering as another book. That was the way a run could silently read the wrong
shop.
2. **The seed needs no product, colour or stock.** The walk writes a plain saved
quote, so neither the catalogue nor a spool can stop it. (An earlier version
built the quote from a real product and had to put a colour back in stock; the
plain record removed that.) The failure message still names the shop it read —
products, filaments, quotes and revision — so the next wrong-shop run says so.

One more defect came out of the same run: the seed wrote the state it had read
instead of the copy it had changed, so the product flag and the colour never
landed. The plain-quote seed removes that class of mistake: it changes only the
quote list.

## Checks

`tests/invoice-model.test.mjs` holds the model rules and the panel pins.
`e2e/invoices.spec.mjs` is the one walk a person runs: issue, freeze, the billed
mark, the void behind its dialog, and the next number. `tests/section-path.test.mjs`
pins `invoices` as a flat section.
