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
- Last six months: money in, cost, profit, ads, ads share of sales, with a plain CSS
  bar. No chart library: the project has none, and six rows do not need one.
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
  current month's bar, no DOM in the module.
- `tests/section-path.test.mjs`, `tests/section-urls-routes.test.mjs` — the section
  list and the landing redirect.
- `e2e/overview.spec.mjs` — `/` lands here, seven cards paint, six month rows, a card
  press moves to the owning section.
