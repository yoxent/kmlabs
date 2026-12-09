# Weekly ads ledger — Built 2026-12-08

## Decision

Advertising is bought by the week. Each purchase records the week's range and the
amount, and it is paid on the week's first day, so it is accounted to **that
month** — not the month most of its days fall in and not a split across two.

Ads are an overhead. They are **not** a rate: no product cost, rate set or quote
reads them, and a saved quote's recorded cost is untouched by anything here.

## Stored shape

```
state.adWeeks = [{ id, start, end, amount }]
```

- `start` — the day it was paid. The month is `start.slice(0, 7)`.
- `end` — the last day it ran, so the row shows what the money bought. A missing
  end is `start`; an end before the start is refused.
- `amount` — never negative.

A month's total is derived from these rows every time (`adsByMonth`), so
correcting an amount fixes its month with no second record to keep in step.

## Merge

`mergeAdWeeks` is not the presets' write-list-wins: ads are money records.

- a page that sends no `adWeeks` key keeps the stored weeks (older blob);
- a week only one side holds is kept, so a stale page cannot delete a week it
  never read;
- a week both hold takes the copy this write carries, so a correction sticks.

The client's `normalizeState` names the key, or the first save after the reply
adopts a state that has no weeks and the ledger disappears.

## Screen

The Calculator's **Ads** card, below Pricing. It lists the weeks newest first
(start, end, amount, remove), a month chip per month (`November 2026 ₱3,600.00 ·
3 weeks`), and **Add week**, which starts today and runs seven days at ₱0. Each
row also says the month it is billed to beside its start day, because a week that
spans a month end is the case the rule exists for.

## Files

- `lib/domain-ads.mjs` — normalize, merge, month grouping, upsert/remove.
- `lib/state.ts` — `adWeeks` on `AppState`, merged in `writeState`.
- `lib/view-calculator.mjs` — `ads` block in the Calculator snapshot.
- `components/shop/calculator-panel.tsx` — the card.
- `webapp/index.html` — `calculator.addAdWeek` / `setAdWeekField` /
  `removeAdWeek`, and `normalizeState` keeping the key.
- `scripts/prebuild.mjs` — serving `domain-ads.mjs` to the client.
- `tests/domain-ads.test.mjs` — the rules and the merge.

## Ads against sales (added 2026-12-08)

Each month chip on the Ads card now carries that month's sales and the share:
`November 2026 ₱3,600.00 · 3 weeks` / `₱43,805.00 sales · 8.2% of sales`.

- **Sales are read, never stored.** `quoteSalesByDpMonth(quotes)` in
  `lib/shop-model.mjs` keys each quote's `quoteGrandTotal` by the month its first
  payment landed in — the same key `customerBookByDpMonth` gives the Orders
  header, so the two screens cannot disagree about what a month earned. A test
  quote is never money, and a quote with no payment date falls into no month.
- **The percentage is one rule:** `adsSharePct(ads, sales)` in
  `lib/domain-ads.mjs`, percent to one decimal, `0` when the month has no sales.
  That `0` is never printed as a percentage — the chip says **no sales yet**,
  because an infinite ratio is the truth and `0%` would read as "the ads were
  free".
- A stale month total is impossible by construction: both sides are recomputed at
  render from `state.adWeeks` and `state.quotes`.

Measured on `pg:dev`: the November chip read `₱43,610.00 sales · 8.3%`, and after
one quote was given a November `DP paid` date it read `₱43,805.00 sales · 8.2%`
with no stored ads change — the sales side moving is the proof it is derived.

## Open

- The Notion hub still needs this recorded as an accepted decision.
- Ads are not shown on the Orders screen; the pair lives only on the Calculator.
