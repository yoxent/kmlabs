/* A quotation line's quantity is the figure on the row a person types, and no
   unit test can see it reach the screen or the record.

   The model tests own the arithmetic — qty × unit price, less the discount, and
   the grand total that follows — because the totals are derived there. What they
   cannot see is this seam: the qty box writes the live draft, the row and the
   grand total repaint from it, and Update quote records the line the screen is
   showing. A row that never recomputed, or a save that kept the line it read on
   load, would leave every unit test green.

   The quote is saved first, so the edit is an edit to a record rather than to a
   draft that has never been stored. The copy is the e2e one, so nothing here
   touches a real book. */

import { test, expect, addCustomerQuote, addLineAndColor, openQuotation, reloadShop, storedQuoteByBuyer } from "./fixtures.mjs";

const panel = (page) => page.locator("[data-quotation-panel]");

/* The first figure in the row's number block is Qty; unit price and discount
   follow it, and the line total is a label rather than a box. */
const qtyBox = (page) => panel(page).locator(".litem .litem-nums input[type=number]").first();
const lineTotal = (page) => panel(page).locator(".litem .lt").first();
const grandTotal = (page) => panel(page).locator(".gt .val");

/* Money labels read "₱1,234.50"; the arithmetic below is in pesos. */
const pesos = (text) => Number(String(text || "").replace(/[^0-9.]/g, ""));

/* A line row can be folded, and a folded row's boxes are not on screen. */
async function openLine(page) {
  if (!(await qtyBox(page).isVisible())) {
    await panel(page).locator(".litem .litem-toggle").first().click();
  }
  await expect(qtyBox(page)).toBeVisible();
}

test("a quantity edit repaints the totals and survives Update quote and a reload", async ({ page }) => {
  await openQuotation(page);

  /* A customer is created only in Customers → Add Customer, and its form opens
     the quote it belongs to: that is the draft this edits. */
  const buyer = `E2e Line Edit ${Date.now()}`;
  await addCustomerQuote(page, { buyer });
  test.skip(!(await addLineAndColor(page)), "the copy has no products to quote");
  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Save quote", exact: true })
    .click();

  let saved = null;
  await expect
    .poll(
      async () => {
        saved = await storedQuoteByBuyer(page, buyer);
        return saved ? saved.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");

  await openLine(page);
  await expect(qtyBox(page), "a new line starts at one").toHaveValue("1");
  const lineBeforeLabel = String((await lineTotal(page).textContent()) || "").trim();
  const lineBefore = pesos(lineBeforeLabel);
  const grandBefore = pesos(await grandTotal(page).textContent());
  expect(lineBefore, "the row has a price to scale").toBeGreaterThan(0);
  expect(grandBefore).toBeGreaterThanOrEqual(lineBefore);

  await qtyBox(page).fill("3");
  await qtyBox(page).press("Tab");

  /* The row and the quote recompute from the draft — before any save. The
     expected figures are the editor's own recomputation for qty 3, compared as
     the text each side paints. Three times the rounded label is not that
     figure: a unit price can carry more precision than its label shows, so the
     product lands a cent away (396.93 against the recomputed 396.92, which is
     how this check flaked once in the composed run). */
  const recomputed = () =>
    page.evaluate(() => {
      const snap = window.__kmlabsShop.getView("quotation") || {};
      const line = (snap.lines || [])[0] || {};
      return { line: String(line.lineTotalLabel || ""), grand: String(snap.grandLabel || "") };
    });
  const painted = async () => ({
    line: String((await lineTotal(page).textContent()) || "").trim(),
    grand: String((await grandTotal(page).textContent()) || "").trim(),
  });

  await expect
    .poll(async () => {
      const [paint, recompute] = await Promise.all([painted(), recomputed()]);
      /* Return the pair rather than a boolean, so a failure names both figures. */
      return paint.line === recompute.line && paint.grand === recompute.grand
        ? "match"
        : `${paint.line} / ${paint.grand} != ${recompute.line} / ${recompute.grand}`;
    })
    .toBe("match");
  expect((await painted()).line, "qty 3 recomputes the row").not.toBe(lineBeforeLabel);
  await expect(qtyBox(page)).toHaveValue("3");

  await page
    .locator("[data-quotation-toolbar]")
    .getByRole("button", { name: "Update quote", exact: true })
    .click();

  /* The record, read raw from the server: the line it stored carries qty 3. */
  await expect
    .poll(
      async () => {
        const reply = await page.request.get("/api/state");
        const { state } = await reply.json();
        const stored = (state?.quotes || []).find((q) => q.id === saved.id);
        const line = (stored?.lines || [])[0] || {};
        return stored ? `${(stored.lines || []).length}|${line.qty}` : "";
      },
      { timeout: 20_000 },
    )
    .toBe("1|3");

  /* And the reload: the stored line comes back, and the editor paints it with
     the totals that follow from it. */
  await reloadShop(page);
  await openQuotation(page);
  await openLine(page);

  const reopened = await page.evaluate((id) => {
    const q = window.KM.quotation.open(id);
    if (!q) return null;
    const line = (q.lines || [])[0] || {};
    return { count: (q.lines || []).length, qty: line.qty };
  }, saved.id);
  expect(reopened, "the quote is still in the record").not.toBeNull();
  expect(reopened.count).toBe(1);
  expect(reopened.qty).toBe(3);
  await expect(qtyBox(page)).toHaveValue("3");
});
