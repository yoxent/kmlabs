# Overview section — 2026-12-12

**Status:** built. Supersedes nothing; adds a section.

**No chart library.** The approved plan asked for plain CSS bars. A `recharts`
column chart and a donut were added on 2026-12-12 (commit `6c37ec2`) against that
plan, with the vendored `components/ui/chart.tsx` and `jsdom` mount test. They were
removed on 2026-12-13: the plan's CSS bars are back, `recharts` and `jsdom` left
`package.json`, and the chart is one component that draws the snapshot's own
percentages.

**Layout revised 2026-12-13** (owner request, four adjustments): the panel is two
rows of two cards, the six months gained a Revenue / Top products tab, the ranking
is per month behind the month strip's own columns, and the colours card became a pie. Depth is in
`docs/shop-internals.md` ("Overview section"); the decisions worth keeping are
here. A pie of the three heaviest colours would have been a false picture — the
book holds fifteen — so `filamentColors` now returns **every** colour and the
legend folds the tail into one muted row, which keeps the wedges closing the
circle and the rows still weighing the whole spool. The tab and the pressed month
are the card's own `React.useState` in `OverviewPanel`, never `app_state`: a reader
opening Orders must not change what the Overview shows, and a reload starts on
Revenue and the current month.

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
- Last six months, **oldest first** (revised 2026-12-13: the axis runs left to right
  like time, so the month the shop is in is the rightmost column and the last table
  row), on **one card with two readings behind a tab**:
  `Revenue` (the default) and `Top products`. Revenue: money in, cost, profit, ads,
  ads share of sales. The strip, the chart's axis and the table read five months back
  up to the current month (`monthSeries` walks `-5` to `0`), so the run opens on the
  oldest month and closes on today's. The table keeps
  a share bar — the same `ShareBar` component the ranking draws — so the numbers
  read in place. Above it, **plain CSS columns, no chart library**: a column's
  height is the month's money in as a share of the tallest month (`barPct`), a cost
  band sits under a profit band (`costSharePct` / `profitSharePct`), so the column's
  whole height is that month's money in and the two bands add up to it. A month with
  no money draws no column. Every height is a percentage of a fixed track, so
  nothing measures its parent: a hidden tab paints the same columns. The column's
  `title` repeats the table's own money strings (`costLabel` / `profitLabel`), so one
  figure has one word.
- Top products is that card's second reading, **ranked for the month pressed on the
  strip**: `topProductsByMonth` (one `topProductsInMonths` call per strip month). A
  month with no money says so instead of borrowing another month's rows, so the
  pressed column and the rows always answer for the same month. There is **no chip
  row**: `OverviewProductsChart` draws the Revenue chart's own six columns — same
  months, same short labels, same 180 px track, each column a button whose height is
  that month's `barPct`, accent-toned when pressed — so both readings of the card
  are one picture and switching tabs does not change its shape. The rows print under
  the strip; each carries its share bar, and the row prints **no money**: Revenue
  owns the figures. Both readings sit in **one grid cell** (`invisible` + `inert` +
  `aria-hidden` on the one not selected), so the card keeps one height whichever
  tab is open; a `min-h` would drift as a month's ranking gained rows.
- The spool the book uses most, as a **pie of every colour it carries** in that
  colour's own hex, with its legend **under** the circle (the card takes the row's
  narrower column, and a legend beside the pie in that width squeezed both): the
  heaviest five named, the tail folded into one muted "N other colours" row. The
  wedges are the legend's own shares (`conic-gradient` stops built in
  `view-overview.mjs`), the circle carries an `aria-label` naming the spool, its
  grams and its colour count, and the two cards of the row stretch to one height
  (`items-stretch` + a column card). Every order counts, because a spool is chosen
  over a season. The grams are the pieces Inventory deducts with, so the card and
  the stock strip cannot disagree.
- Recent orders: the six newest saves by `savedAt` — quote number, buyer, total,
  stored status word and day. A row opens Orders. The approved plan lists it, so
  it stays: a doorway into the table, and its figures are the record's own. Beside
  it, a timeline of dated records: bills issued, payments, saved orders, stock
  received.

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
  `react-dom/server` (jiti loads the TSX, no browser): seven cards, the Revenue
  reading (the default) with the six-month table and its columns, the products
  reading with the month strip as its picker and the current month pressed, six
  recent-order rows, the pie and its legend, and the activity timeline. Deleting the
  Recent orders panel turns it red.
- `tests/overview-metrics.test.mjs` — one owner for a month's money (Orders bucket,
  Ads sales and the getter agree), practice quotes excluded, open/tally rules,
  six-month series **oldest first** with a zero month and each row the month after
  the last, the ranking **per month** (`topProductsByMonth`: one row set per strip
  month, each month's own line money, never the window's total), top products (one
  month, several months, and a month outside the named set), the filament's
  **every** colour with shares that close the circle, activity order, and
  `overviewMetrics` composing the cards from the same getters.
- `tests/view-overview.test.mjs` — labels, the cost caveat, section targets, the
  current month leading the strip and owning the tallest bar, the column's cost and
  profit shares, no DOM in the module; the panel prints no money on a ranking row;
  the chart is plain CSS (no chart library, no chart wrapper) with the profit band
  above the cost and every height from those shares, printing the table's money;
  the pie's `conic-gradient` stops against the legend's own shares and hexes (a
  spool of equal thirds closing 0 → 33.33 → 66.67 → 100.00), and a spool of seven
  colours folding its tail into one row that still weighs the whole spool;
  the panel draws the chart, the recent-orders rows (six newest saves, each a press
  into Orders) and one share bar per ranking; and `OverviewProductsChart` drawn
  directly with distinct shares — each column is its row's share on the months
  chart's own 180 px track, which the panel's one-product fixture could not prove.
- `tests/section-path.test.mjs`, `tests/section-urls-routes.test.mjs` — the section
  list and the landing redirect.
- `e2e/overview.spec.mjs` — three tests. `/` lands here, seven cards paint, six
  month rows oldest first (the run closes on the current month, each row the month
  after the one above it),
  the last-six-months chart draws a column per month with money, its
  cost band matching the table's cost share, the colours card names the spool with
  its colours, grams, share and swatch and draws the pie with the legend, the
  ranking opens on a tab press, its month strip covers the six months and each
  column is a press, the seeded month's
  rows print no money but keep their pieces and share, an empty month says so, and
  the figures equal the screens that own them (Orders' month value, its flagged rows
  and the Orders chip, the Calculator's ad spend and sales); then a card press
  moves to the owning section, and a recent order's row opens Orders without
  editing a record. It reads those facts out of the page and prints
  them (`OVERVIEW OBSERVED`), and seeds its own spool, product and book, so the
  card is never proved against an empty state.
