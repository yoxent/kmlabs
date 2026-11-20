# Public order items & part print-text flags

Date: 2026-11-20  
Status: implemented; Notion hub updated 2026-11-20, including socials, the color-set part key, a quantity that survives a product change, and Show on order form kept unless the save read it. Plan at `docs/superpowers/plans/2026-11-20-public-order-items.md`

## Problem

The public order form creates a pending quote with buyer fields only (`lines: []`). Customers sees the buyer, but there are no products, colors, prices, or print text. The shop screens orders before sending a quote preview, so the form must capture orderable products securely without exposing the full shop record.

Separately, Quotation offers “+ Add text” on every line. Print text should instead follow a per-part product flag so shape vs text is decided once on the product and reused in both the public form and manual quotation entry.

## Goals

- Buyers can add several products before Send order (minimum one).
- Each line captures quantity, colors, per-part print text where flagged, and optional per-product notes.
- Delivery mode is required on the public form.
- Social is optional: the same handle and platform rows as Quotation.
- Packing and shipping stay unset (0) for the shop to fill later.
- Server builds quote lines from shop state; the client never supplies prices or arbitrary product/color data.
- `isPrintText` on product parts drives print-text UI in Products, Quotation, and the public form.

## Non-goals

- Multi-colorway splits on the public form (one color set per line; qty = line qty).
- Exposing costs, margins, rates, or non-listed products to the public.
- Changing how packing, shipping, or quote-level notes are edited in the shop.
- Turning presence into a hard lock, or changing optimistic concurrency.

## Approach

**Server-built lines (chosen).** A narrow public catalog endpoint exposes only orderable products. The browser keeps a cart until Send. `POST /api/orders` accepts buyer fields plus item *intents*; the server re-reads shop state, validates, and builds full quote lines.

Rejected: client-built lines stored as-is (price/product spoofing); hybrid trust of client line drafts.

## Data model

### Product part: `isPrintText`

- Boolean on each part; default `false`.
- Products UI: checkbox beside the part (same row as the part editor).
- Meaning: this part expects buyer/shop print text. Not order-form-only.

### Quote line: `printTexts`

```js
printTexts: [{ part: string, text: string }]
```

- One entry per product part with `isPrintText === true` when text is present.
- Public orders: every flagged part must have non-empty trimmed text.
- Quotation: show one field per flagged part; no free-floating “+ Add text” when the product has no flagged parts.

### Quote line: `notes`

- Optional string; buyer note for that product only.
- Quote-level `notes` remain empty on public create (shop may fill later).

### Quote line: colors

- Reuse existing `colors` / single colorway shape.
- Public orders: one color set; quantity equals line qty.
- Color entries copy `materialId`, `colorId`, `name`, and `hex` from the palette at submit time (same copy-in rule as Quotation).
- `part` is the quotation color-set key: the material requirement id at that part’s index, or the part id when the product has no requirement there. The part’s name is not the key. The color set looks colors up by that id, so a name would show as “Choose color” while quantity and print text still appear.
- An order already saved with `part` set to the part name is rewritten onto that key when the quote is opened, if the name matches exactly one part’s label or print name.

### Quote: socials

```js
socials: [{ platform: "Facebook" | "Instagram" | "Threads" | "Personal", handle: string }]
```

- Optional. The public form uses the same two-column rows as Quotation: Handle/Name and Platform, plus add. A second row can be removed. At most eight.
- A missing list, or an empty list, is one empty Facebook row. `socialHandle` is the first row’s handle.
- An unknown platform is refused. A handle longer than 80 characters is refused.

### Public order quote (server-built)

- Buyer, contact, address, optional `socials`, `deliveryMode` (required: Courier | Grab | Lalamove).
- `date` = Manila today; `deliveryDate` = date needed.
- Statuses Pending; packing/shipping `0`; quote `notes` `""`; `lines` from validated items.
- `unitPrice`, `name`, `materialIds`, `production` set only on the server from current product + rates.

### Migration of legacy `printText`

- On normalize/load: if `printTexts` is absent and `printText` (string) exists:
  - If the line’s product has exactly one `isPrintText` part → map into that part’s entry.
  - Otherwise keep a single entry with `part: ""` (or the first flagged part if any) until edited.
- Stop offering “+ Add text” as an unconstrained action on every line.

## Public APIs

### `GET` public catalog (new)

- Unauthenticated.
- Returns only products with `showInOrderForm === true`.
- Per product: id, name, parts (`id`/`name`/`isPrintText`, material id as needed for color binding), and in-stock colors for each part’s material (`id`, `name`, `hex` only).
- Must not return filament purchase prices, machine rates, margins, labor, or non-listed products.
- Suggested selling price may be included for display; **authoritative** unit price is always recomputed on POST.

### `POST /api/orders` (extend)

Request (conceptual):

```js
{
  name, contact, address, deliveryMode, neededBy,
  socials?: [{ platform, handle }],
  items: [{
    productId, qty,
    colors: [{ partId, colorId }],
    printTexts: [{ partId, text }],
    notes?: string
  }]
}
```

Validation:

- Existing buyer/contact/address/date rules.
- `deliveryMode` required and in the allowed list.
- `socials`, when sent, is a list of at most eight `{ platform, handle }`. Platform must be Facebook, Instagram, Threads, or Personal. Handle is trimmed and at most 80 characters. Omitted or empty becomes one empty Facebook row.
- At least one item; each `qty` ≥ 1.
- Each `productId` must currently have `showInOrderForm === true`.
- Every part that has at least one in-stock palette color requires a valid in-stock `colorId` from that part’s material.
- Every part with `isPrintText === true` requires non-empty print text.
- Ignore client-sent `unitPrice`, names, hex values, material lists.
- Raise body size limit above 4KB to fit multi-item carts; keep per-address rate limit.
- On success: append pending quote via `writeState` (number assignment unchanged); reply with quote `number` only.

## UI

### Products

- `isPrintText` checkbox beside each part, labelled “Print text” in the same dotted-tip style as Round price. Its tip is pinned to the viewport because the parts row scrolls sideways and would clip an ordinary tip.
- Existing `showInOrderForm` on the product remains the catalog gate; its tip opens back over the label so the card edge does not clip it. A save changes it only when it reports the value it read (`showInOrderFormBase`). A page that omits the flag, or that still has an older value, cannot clear a tick it never saw. The checkbox then shows the stored answer. The public catalog is fetched again each time the item dialog opens.

### Public order form (top → bottom)

1. Name  
2. Contact number  
3. Address  
4. **Social** (optional). Same shape as Quotation: a Social label with +, column heads Handle/Name and Platform, then one row of a text field and a platform menu. Adding a row shows a remove control on every row.  
5. **Delivery mode** (required)  
6. Date needed  
7. **Order list** (client-side cart)  
8. Button to open Add Order modal  
9. Send order  

**Order list row:** product name, qty, short color/print summary; pencil (edit); remove.  
**Send order:** disabled or refused with a clear error if the cart has fewer than one product.

**Add Order modal:**

1. Product dropdown and Quantity share one row (catalog only); changing product refreshes colours, print text, and notes, and keeps the quantity already typed.  
2. Per part with in-stock colors: a **Pick Color** button that opens a palette popup (same grid pattern as Quotation’s line colour dialog). Choosing a color commits and closes the popup.  
3. **Printed Text** per `isPrintText` part (required).  
4. Notes (optional), separated from the parts by a horizontal rule.  
5. **Add Order** / Cancel. While editing a cart line, the confirm button reads **Update Order**.  

Pencil reopens the same modal for that cart row. Multiple Add Order confirmations append (or replace when editing). Cart is not persisted server-side until Send.

The item dialog and the colour popup are siblings of the order screen, not children of `#appRoot`. `#appRoot` is hidden while the form is showing, so a dialog inside it opened with no visible result.

**After Send:** the form heading and lead are hidden. The card shows “Order received. Your quote number is …”, then “Our team will contact you to confirm your order.”, then a centered **Place another order** button. The card sizes to that content rather than stretching to the form’s height.

### Quotation

- Print-text UI driven by the selected product’s `isPrintText` parts.
- No always-on “+ Add text” for lines whose product has no flagged parts.
- Per-product line notes: optional field aligned with public `line.notes` (shop can edit after screening).

## Security

- Access model unchanged: public may append one pending quote path and read only the narrow catalog; no full `app_state`.
- Server is source of truth for eligibility, prices, and color name/hex.
- Catalog and POST must not leak non-orderable products or cost settings.
- Rate limit and size limit remain; size raised only as needed for items.

## Testing (acceptance)

- Part `isPrintText` defaults false; persists; duplicates copy the flag.
- Quotation: no print UI without flagged parts; fields appear when flagged; legacy `printText` migrates as above.
- Catalog omits `showInOrderForm === false` and out-of-stock colors. A save that did not read the stored flag cannot clear it.
- Changing product in the item dialog keeps the typed quantity. Editing a cart line labels the confirm button Update Order.
- POST rejects: zero items, bad delivery mode, unknown social platform, a social handle over 80 characters, more than eight socials, hidden product, bad color, missing print text, spoofed price (price ignored / overwritten).
- POST accepts valid multi-item order; Customers shows buyer, delivery mode, delivery date, socials, and lines with colors/`printTexts`/notes; packing/shipping 0.
- Each stored color’s `part` equals the quotation color-set key, so the color set shows the chosen color rather than “Choose color”. A line saved earlier under the part name still shows that color after the quote is opened.
- Send order blocked until cart has ≥1 product.

## Implementation order (for the plan)

1. `isPrintText` on parts + Products UI.  
2. Quote line `printTexts` + `notes`; Quotation UI streamlining + migration.  
3. Public catalog endpoint.  
4. Order form: delivery mode, cart, Add Order modal, pencil/remove, min-1 Send.  
5. Extend `buildPublicOrder` / `POST /api/orders` with server-built lines.  
6. Tests for public-order builder and catalog filters.
