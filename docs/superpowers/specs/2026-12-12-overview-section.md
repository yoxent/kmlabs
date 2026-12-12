# Overview section — 2026-12-12

**Status:** built. Supersedes nothing; adds a section.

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
  rates), open orders (value and unpaid), needs attention (missing colour or text,
  delivered with a short ledger, and free-labour products on a line of their own,
  printed even at zero), production, stock, ads.
- Last six months: money in, cost, profit, ads, ads share of sales. The table keeps
  its plain CSS bar so the numbers read in place, and above it a column chart stacks
  cost under profit, so a column's whole height is that month's money in. The chart
  prints the table's own money strings in its tooltip (`costLabel` / `profitLabel`),
  so one figure has one word. `recharts` 3.11 and the vendored
  `components/ui/chart.tsx` (the shadcn wrapper OrbynAdmin uses) are the shop's only
  chart code; the `--chart-1…5` tokens were already in `app/globals.css`. Recharts
  measures its parent, so the chart's box carries its own height and the chart is
  drawn at the width that box reports, with a fallback width that a 0 reading keeps:
  a chart left to measure itself draws nothing in a hidden tab, and an empty SVG
  still passes a typecheck. The share bars under the top products and the filament
  colours take their width from the figure the row prints (`components/shop/share-bar.tsx`).
- The filament the book uses most, with its three heaviest colours, their grams
  and their share of that filament: every order counts, because a spool is chosen
  over a season. The grams are the pieces Inventory deducts with, so the card and
  the stock strip cannot disagree.
- Top products this month (by line revenue), and a timeline of dated records:
  bills issued, payments, saved orders, stock received. No separate recent-orders
  list: it repeated the Orders table and earned nothing.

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

- `tests/overview-metrics.test.mjs` — one owner for a month's money (Orders bucket,
  Ads sales and the getter agree), practice quotes excluded, open/tally rules,
  six-month series with a zero month, top products, activity order.
- `tests/view-overview.test.mjs` — labels, the cost caveat, section targets, the
  current month's bar, no DOM in the module; the chart stacks cost under profit and
  prints the table's money; the panel draws the chart and one share bar per ranking;
  the filament card's name, grams, colour count and each colour's share of it, and
  the panel hooks that paint it (`data-overview-filament-colors`) with a sentence
  for a book with nothing to weigh.
- `tests/overview-chart-render.test.mjs` — mounts the chart component in jsdom
  (`jsdom` is a dev dependency) and reads the columns it draws: one per month with
  money, every segment with height and width, a month with no money with none, the
  bigger month's column taller, and the chart taking the box's width. It reds by
  name when the box has no height, and the share bars red when one keeps a fixed
  width.
- `tests/section-path.test.mjs`, `tests/section-urls-routes.test.mjs` — the section
  list and the landing redirect.
- `e2e/overview.spec.mjs` — `/` lands here, seven cards paint, six month rows, the
  last-six-months chart draws columns with a month axis inside its own box, the
  filament card names the spool with its heaviest colour, grams, share and swatch,
  and a card press moves to the owning section. It reads those facts out of the
  page and prints them (`OVERVIEW OBSERVED`); it seeds its own weighed line, and a
  spool with a colour of its own when the copy has none, so the card is never
  proved against an empty state.
