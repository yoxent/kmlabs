# Overview section — 2026-12-12

**Status:** built. Supersedes nothing; adds a section.

**No chart library.** The approved plan asked for plain CSS bars. A `recharts`
column chart and a donut were added on 2026-12-12 (commit `6c37ec2`) against that
plan, with the vendored `components/ui/chart.tsx` and `jsdom` mount test. They were
removed on 2026-12-13: the plan's CSS bars are back, `recharts` and `jsdom` left
`package.json`, and the chart is one component that draws the snapshot's own
percentages.

## Why

The shop opened on Products, a catalogue editor, so the day's money, the open work
and the low stock were spread across five sections. OrbynAdmin opens on a dashboard;
this section is the same idea in the shop's own data, not a copy of its mock widgets.

## The rule that makes it trustworthy

The Overview panel is **not** the owner of the figures. `shopViews.overview` is `null`
until Overview has been opened, and a panel snapshot carries that panel's own view
state (month pick, search, show-completed). A second section reading it would go
blank or follow a filter that is not its own.

The owner is `lib/overview-metrics.mjs`: pure getters, plain numbers, no labels.
`lib/view-overview.mjs` formats them for the panel. Every mirrored reader calls the
same getter:

| Figure | Owner | Readers |
|---|---|---|
| A month's money, cost and profit | `customerBookByDpMonth` (`monthMoneyByKey`) | Orders header, Calculator Ads card, Overview |
| Orders that need attention | `attentionCount` | Orders tab chip, Overview |
| Products with no labour cost | `productLaborWarnings` | Products tab chip, Overview |
| Waiting / scheduled / 7-day load | `productionMetrics` (`view-production`) | Production board, Overview |
| Tracked colours in / low / out | `stockTally` (`domain-inventory`) | Inventory tiles, Overview |

A month is the day its first payment landed (`quotePaymentMonthKey`), the same rule
the Orders header and the ads ledger already used. A practice quote is never money.

## What it shows

- Cards: money in (with the change against last month), profit (cost at today's
  rates), open orders (value and unpaid), needs attention (missing colour or text
  on **open** work, delivered with a short ledger, and free-labour products on a
  line of their own, printed even at zero), production, stock, ads.
  `attentionCount(...).orders` is open work only: a completed order carrying an
  issue is not counted, because the Orders table hides every completed row by
  default, so the card and the chip would promise work no row in the table it
  opens could show — and the board refuses writes on a closed order, so nothing
  could clear it. The delivered-short pool is where out-but-not-closed work goes.
- Last six months: money in, cost, profit, ads, ads share of sales. The table keeps
  a share bar — the same `ShareBar` component the two lists below draw — so the
  numbers read in place. Above it, **plain CSS columns, no chart library**: a
  column's height is the month's money in as a share of the tallest month
  (`barPct`), a cost band sits under a profit band (`costSharePct` /
  `profitSharePct`), so the column's whole height is that month's money in and the
  two bands add up to it. A month with no money draws no column. Every height is a
  percentage of a fixed track, so nothing measures its parent: a hidden tab paints
  the same columns. The column's `title` repeats the table's own money strings
  (`costLabel` / `profitLabel`), so one figure has one word. The share bars under
  the top products and the filament colours take their width from the figure the
  row prints (`components/shop/share-bar.tsx`). The `--chart-1…3` tokens were
  already in `app/globals.css`.
- The filament the book uses most, with its three heaviest colours, their grams
  and their share of that filament: every order counts, because a spool is chosen
  over a season. The grams are the pieces Inventory deducts with, so the card and
  the stock strip cannot disagree.
- Recent orders: the six newest saves by `savedAt` — quote number, buyer, total,
  stored status word and day. A row opens Orders. The approved plan lists it, so
  it stays: a doorway into the table, and its figures are the record's own.
- Top products this month (by line revenue), and a timeline of dated records:
  bills issued, payments, saved orders, stock received.

The activity list is a timeline, not an audit log. `app_state` is one JSONB row with
no history, so a rename or a rate change leaves no dated entry and cannot appear.
The panel says this in one line.

Everything on the section navigates. Nothing writes.

## Wiring

- `lib/section-path.mjs`: `"overview"` first, `DEFAULT_SECTION = "overview"`;
  `app/page.tsx` redirects to `/overview`.
- `components/shop/shop-nav.ts`: `Overview` with `RiDashboard3Line`.
- Blob: `TABS` entry, empty `#panel-overview` (Invoices precedent), `shopViews` and
  listener channel, `buildOverviewShopView()` on entry and from `render()` while it
  is on screen.
- `components/shop/overview-panel.tsx`, mounted in `shop-shell.tsx` with
  `data-overview-react`.
- Prebuild: both modules are in `PREBUILD_MODULES`, versioned, and served.

The Inventory "Stock" view keeps its own view id `overview` and the type
`OverviewSnapshot`; a section id and an inventory view id are different namespaces.

## Pins

- `tests/overview-panel-render.test.mjs` — renders `OverviewContent` with
  `react-dom/server` (jiti loads the TSX, no browser): seven cards, the six-month
  table and its columns, six recent-order rows, top products and the activity
  timeline. Deleting the Recent orders panel turns it red.
- `tests/overview-metrics.test.mjs` — one owner for a month's money (Orders bucket,
  Ads sales and the getter agree), practice quotes excluded, open/tally rules,
  six-month series with a zero month, top products, activity order.
- `tests/view-overview.test.mjs` — labels, the cost caveat, section targets, the
  current month's bar, the column's cost and profit shares, no DOM in the module;
  the chart is plain CSS (no chart library, no chart wrapper) with the profit band
  above the cost and every height from those shares,   printing the table's money;
  the panel draws the chart, the recent-orders rows (six newest saves, each a press
  into Orders) and one share bar per ranking;
  the filament card's name, grams, colour count and each colour's share of it, and
  the panel hooks that paint it (`data-overview-filament-colors`) with a sentence
  for a book with nothing to weigh.
- `tests/section-path.test.mjs`, `tests/section-urls-routes.test.mjs` — the section
  list and the landing redirect.
- `e2e/overview.spec.mjs` — two tests. `/` lands here, seven cards paint, six
  month rows, the last-six-months chart draws a column per month with money, its
  cost band matching the table's cost share, the filament card names the spool
  with its heaviest colours, grams, share and swatch, and the
  figures equal the screens that own them (Orders' month value, its flagged rows
  and the Orders chip, the Calculator's ad spend and sales); then a card press
  moves to the owning section. It reads those facts out of the page and prints
  them (`OVERVIEW OBSERVED`), and seeds its own spool, product and book, so the
  card is never proved against an empty state.
