# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Five people run the shop, across two access codes: two hold `EDDYB_ACCESS_CODE` (the superset role, which also sees the Cricut and Laser calculators) and three hold `KMLABS_ACCESS_CODE` (the 3D-only role). No per-person accounts exist, so the record cannot say which of the five saved what; presence warnings and edit claims are per device, not per person.

Their job: work out a defensible cost for one sellable 3D-printed or craft item, quote a buyer in Filipino pesos, then carry that order through production to a delivery date they can promise. Two of the five can also price Cricut and Laser work; the other three only see the 3D calculator.

## Product Purpose

KMLabs prices and sells made-to-order printed and craft goods. The shop exists so the cost behind a quoted price can be defended line by line — filament, electricity, machine time, labor and fees — instead of guessed, and so a buyer's order survives intact from quotation through payment, production and delivery.

Success means an order sent to a buyer carries a price the shop can stand behind months later, and a delivery date the production line can actually meet.

## Positioning

Batch-true cost, frozen onto the quote. Cost is derived from the real print batch — planned versus successful units, per-part print minutes plus an assembly offset, electricity separated from machine time — allocated across the sellable pieces, and frozen onto the quote when it is saved, so a later spool-price or rate change cannot rewrite the margin on an order already sent.

A shop app that recomputes cost live on every view cannot copy that, because the number a buyer saw would drift under it. The frozen snapshot, and the batch allocation behind it, are the mechanism worth preserving.

## Operating Context

- Prices are Filipino pesos (₱). Buyers choose Courier, Grab or Lalamove, in that alphabetical order, and a blank reading is "not chosen" rather than a claim.
- A down payment is half of the goods, shown in parentheses, with packing, rush fee and shipping charged on top rather than halved. The buyer's quantity and the production batch quantity are different numbers and must not be conflated.
- Production is scheduled against the shop's daily capacity (eight hours by default, set on the Machine card) and a heads-up window before delivery; an order too large for one day splits across dated entries.
- A quote's cost is the figure recorded on its lines when it was first saved. A line saved before costs were recorded falls back to today's rates, and the shop is told how many still do.
- The shop keeps real and test quotes apart: real quotes take `KM` codes, test quotes take `KT` codes, and checking Test moves a quote between the series.
- The accepted decisions for costing, catalog and quotation live in the Notion hub (KMLabs — 3D Printing Costing & Product Catalog), not in git. Git holds engineering convention and this record. A recommendation in Notion is not accepted until the hub marks it built.
- The live shop is the real database. Any change that can destroy data is tried on the PGlite copy first; writing orders to the live shop while testing is not acceptable.

## Capabilities and Constraints

- **Catalog-only quote lines.** A line comes from the catalog; there is no free-text custom item. Categories are a stored list with ids, and a product holds a `categoryId`, never a copy of the name.
- **Markup on cost, not margin on price.** `targetMarkupPct` is the pricing mechanism: roughly 55% margin is about 122% markup. Do not silently convert one into the other.
- **One shared shop record.** A single `app_state` JSONB row, and every save is a full-state write protected by `writeState` and the `merge*` family plus `baseRevision` optimistic concurrency (a moved revision answers `409`, the client re-fetches, merges its own records back and retries once). There are no per-record tables to lean on.
- **Every quote is editable, whatever its status.** Since 2026-12-13 a completed order (sent, paid, delivered) saves over its record like any other: statuses, milestone dates, lines, price and buyer all move, and a merge keeps the write's record. What stays closed is the work: a stock tick, the Production board's schedule and the calendar's drag still refuse a completed order. Deleting is the only removal path and requires typing DELETE.
- **Two access codes, no user accounts.** `KMLABS_ACCESS_CODE` and `EDDYB_ACCESS_CODE` unlock the shop and mint a role; sessions live in `auth_sessions` behind an HttpOnly `SameSite=Strict` cookie. No signup, no passwords, no third-party auth.
- **A test quote is never money.** `KT`-coded quotes are dropped from every view and every total by the model, not by the caller, so no future caller can leak one into a figure.
- **Colour identity is the id.** A saved line's colour is identified by `colorId`; the name and hex are a display cache. Future work must not treat the cached name or hex as the identity. *Gap:* today `lib/domain-colorways.mjs` and `lib/shop-model.mjs` store `colorId` beside a copied name and hex that are not refreshed, so a palette rename does not reach a saved order. Closing that gap is a migration, not a rewrite of the Notion "Line colors" rule by hand.
- **Products may be deleted, their history may not.** A deleted product's quote line costs from the kept production text and is a floor, not an invented estimate.
- **Presence is a warning, not a lock.** Blocks are refused without a stale-lock release, because a real lock fails closed when a laptop sleeps mid-edit.
- **Packing and rush fee are order charges,** not line items, and are never discounted.

## Brand Commitments

- **KMLabs** is the trading name.
- The mark is real: `assets/images/logo.png`, built to `public/logo.png`. Reuse it; do not redraw or restyle a competing mark.
- Nothing beyond the name and the mark has been confirmed as a brand commitment. No tagline, voice guide, palette or typographic system is established at product level; those belong to a visual world, not to this record.

## Evidence on Hand

- The logo, as above.
- The live shop itself (deployed on Vercel) and its seeded catalogue are the working demonstration.
- **No product photography exists yet.** Real product photographs are planned for the public order form and will be added when they exist; no path or asset is committed. Until then no surface may fabricate a product shot or a mock-up that reads as one, and a layout that leaves room for a photo must say which slot the photo fills rather than filling it with generated or stock imagery.
- **No testimonials, case studies, press or benchmarks exist.** Future work must not fabricate any of them, nor invent customers, prices, licensing or deployment claims.

## Product Principles

1. **A price, once sent, does not move.** Cost is captured at save time and preserved through every later merge.
2. **Cost comes from the batch, not from a guess.** Anything uncosted is reported as uncosted; a deleted product's line is a stated floor.
3. **One record, merged.** A save adds and protects; it never lets a behind page destroy work another device did.
4. **Test data is never money.** A test quote is excluded by the model, at the source.
5. **The shop's real paperwork wins.** Half at order, fees on top, KM and KT series, DP paid before Fully Paid — the software follows the practice, not the other way round.
