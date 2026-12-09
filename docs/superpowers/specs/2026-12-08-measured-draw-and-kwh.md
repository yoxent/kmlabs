# Measured draw per printer, and kWh on the card — Built 2026-12-08

## Why

Electricity was charged at the printer's **nameplate** watts for every minute of
print time, and only pesos were ever shown. A 600 W machine does not draw 600 W
for an hour of printing, so the energy line overstated the cost, and there was no
way to see the kWh the figure came from.

## Decision

- Each printer gains an **average draw** (`avgWatts`): the measured watts it pulls
  while printing. Blank means "not measured", and the printer's nameplate
  `watts` is used — so a shop that never measures one sees today's behaviour.
  An explicit `0` is read as "not measured" too; a machine that draws nothing is
  not a thing the shop needs to record.
- Electricity per hour = `draw ÷ 1000 × tariff`. `watts` stays the nameplate and
  is still what a rate set changes; `draw` is what the money is computed from.
- kWh is a **quantity**, shown per batch and per piece on the product card:
  `batch kWh = minutes ÷ 60 × draw ÷ 1000`, `per piece = batch kWh ÷ successful
  pieces`. Electricity in pesos is always that quantity × the tariff.
- The tariff (`inputs.kwh`, ₱/kWh) stays the single price input. No second
  electricity field, no per-printer tariff.

## Shape

```
inputs.printers[] = { id, name, watts, avgWatts, purchasePrice, lifeHours, maintPerHour }
```

`avgWatts` is stored only when the shop types one; every use reads
`printerDrawWatts(printer) = avgWatts > 0 ? avgWatts : watts`. That keeps the
"default to nameplate" live: changing `watts` on an unmeasured printer changes
its draw with it.

`pieceCost` gains `kwh` (batch) and `kwhPerPiece`, both derived, never stored —
a saved quote keeps its `costSnapshot.unitCost`, and a recost recomputes them.

## Touch points

- `lib/shop-model.mjs` — `printerDrawWatts`, `normalizePrinter`, `printerRates`,
  the rate-set signature, `pieceCost`.
- `lib/view-calculator.mjs` — an **Average draw** field on each printer block.
- `lib/view-products.mjs` + `components/shop/products-panel.tsx` — the kWh line.
- `webapp/index.html` — printer field writes and the rate-set input shape carry
  `avgWatts`, or a saved slot would drop it.
- Tests: draw fallback, the split, kWh per batch and piece, rate-set signature.

## Open

- None for this slice. Monthly **print** kWh helpers (`printEnergyByMonth`)
  live in `shop-model` (logged production × draw, quantity only; no
  `inputs.kwh`). Not painted on Calculator — see
  `docs/deferred-2026-12-09-open-work.md`.
