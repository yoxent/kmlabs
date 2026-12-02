# Domain products (Phase 2 step 4 tranche)

Date: 2026-12-02
Status: implemented (2026-12-02)

## Problem

Product catalog identity (add / duplicate / delete) and duplicate-name helpers
live in `webapp/index.html` mixed with DOM, `uid`, toast, and the pending
tombstone `localStorage` queue. That blocks unit tests of the list mutations.

## Decision

Extract pure catalog-list + name helpers into `lib/domain-products.mjs`.
Client builds product records (ids, blanks, deep-clone, labor default) and
handles `ui.open`, focus, toast, and `rememberDeletedProduct`.

Pattern matches landed domains: mutate → `{ ok, reason? }`; no `commit` /
DOM / `localStorage`.

## API

Flat module; no `shop-model` import required for this tranche.

```js
export function productNameKey(name) → string
export function copyProductName(products, sourceName) → string
export function duplicateProductIds(products) → { [id]: true }
export function findCatalogProduct(products, id) → product | null

export function addProduct(products, product) → { ok, product?, reason? }
export function insertDuplicate(products, sourceId, copy) → { ok, product?, reason? }
export function removeProduct(products, id) → { ok, deletedId?, reason? }
```

Prebuild injects every export by its exact name into `kmlabs.js`. Do **not**
export `findProduct` — that would collide with the client wrapper
`findProduct(id)` (~30 call sites + shop-model callbacks). Name the domain
lookup `findCatalogProduct`.

### Behaviour locks (from current use-case)

- **In-place array mutation.** `addProduct` uses `unshift`; `insertDuplicate`
  and `removeProduct` use `splice`. Do not rebind the `products` parameter —
  that would not update `state.products`. (Today’s delete reassigns via
  `filter`; in-place `splice` is equivalent for callers that hold the array
  reference.)
- **Client builds records.** Add seed (`DEFAULT_NEW_PRODUCT_LABOR`, blanks,
  printer resolve) and duplicate deep-clone (`uid` for parts / otherCosts /
  materials, `materialRequirementsFor`, labor zero → default) stay in the
  client. Source tests in `tests/ui-sorting-and-texts.test.mjs` assert those
  strings in `webapp/index.html`.
- **`findProduct` fan-in.** Domain exports `findCatalogProduct(products, id)`.
  Client keeps `function findProduct(id) { return findCatalogProduct(state.products, id); }`
  so ~30 call sites and `findProduct`-callback APIs stay unchanged. Order-form
  paths use `findOrderCatalogProduct(id)` (same lookup, distinct name so
  prebuild imports do not collide). Remove local `productNameKey` /
  `copyProductName` / `duplicateProductIds` (use imports).
- **Delete side effects stay client.** On `ok`: `delete ui.open[id]`,
  `rememberDeletedProduct(deletedId)`, `commit`, toast. Domain returns
  `deletedId` only.
- **Missing source on duplicate.** `insertDuplicate` returns
  `{ ok: false, reason: "missing" }` (stricter than today’s accidental insert
  at index 0 when `indexOf` is −1).
- **Names.** `copyProductName` stem empty → `Untitled product`; suffix
  `_copy` until `productNameKey` is free. `duplicateProductIds` flags every
  id whose trimmed case-insensitive name appears more than once.
- **No cascade.** `removeProduct` only splices the catalog array. It does
  **not** rewrite quote lines, scrub `rateSets[].products`, clear
  `orderFormBase`, or touch materials. Same as today: quotation / customers /
  production / calendar keep the line `productId` and fall through
  recovered-cost / label fallbacks via the client `findProduct(id)` callback
  (`snapshotQuoteCosts`, `recostQuotesNamedAtSet`, `quoteProfitSummary`,
  production minutes). Rate-slot orphan rows clear on the next Update
  snapshot (`rateSetProducts` of the working copy). Public order form
  visibility is just `showInOrderForm` on the record the client built.
- **Rate-tab working copy.** Add / duplicate / delete always target
  `state.products` (Products / Materials / Calculator share it). While a
  rate draft is open that array is the slot working copy; domain does not
  special-case `rateDraft`.

## Tab scenarios (audit)

| Tab | Touches catalog identity? | Domain impact |
|---|---|---|
| Products | Add / Dup / Delete UI; name flags | Wrappers call domain; labor/blanks stay client |
| Materials | Read materials; products reference spool ids | None (no product list mutate) |
| Calculator | RATE_TAB; reads `state.products` costs | Same array; no identity UI |
| Quotation | Picker lists catalog; lines keep `productId` after delete | Client `findProduct` wrapper required for picker + cost marks |
| Customers | Profit / recovered counts via `findProduct` | Callback signature `(id)` must remain |
| Production / Calendar | Minutes / labels via `findProduct` | Same wrapper; no mutate |
| Rate slot view dialog | Live name else stored `label` | Unchanged after delete |

## Out of scope

- Nested part / material / other-cost add-remove-reorder
- `productsForWrite`, order-form base absorb, sync pending-delete queue
  implementation
- Cascading delete into quotes or rate-slot product halves
- Discounts, print/qty field adapters, status stamps
- Step 6 `sync/` / step 7 views / App Router **C**

## Verification

- `tests/domain-products.test.mjs` + `package.json` test entry
- Prebuild copy to `public/`; `client-modules` + `.gitignore`
- Hold floor: **705** measured (`npm run verify`; ≥698 at start of tranche); section-URL e2e if prebuild touched
- Architecture plan + parent domain-extraction design + AGENTS fact

## Parent

Extends `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`.
