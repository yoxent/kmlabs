/* A page that is behind must not put its own older products and inputs back over
   the write that refused it.

   The 409 exists because another device saved first, and that save is in the
   reply. A page holding unsaved work does not pull (`pullIsSafe`), so every entry
   it never touched is older than the reply by definition — restoring the whole
   list, which is what this test was written against, stored the older product
   over the other device's edit. The controller now keeps only the entries this
   page changed since its last pull; `tests/sync-controller.test.mjs` pins the
   merge itself, and this is the same seam in two real sessions.

   The second context is a device: its own cookie, its own revision, unlocked the
   same way the page fixture unlocks. Its write is the one that moves the
   revision, and it edits a product name and one shared input so both halves of
   the rule are visible. The copy is put back afterwards, because the suite shares
   one record. */

import {
  test,
  expect,
  holdNextWrite,
  newDraftWithLine,
  openQuotation,
  openSecondDevice,
} from "./fixtures.mjs";

const saveButton = (page) =>
  page.locator("[data-quotation-toolbar]").getByRole("button", { name: "Save quote", exact: true });

async function stored(page) {
  const reply = await page.request.get("/api/state");
  return reply.json();
}

test("a behind page's 409 keeps the other device's product and input edit", async ({ page, browser, baseURL }) => {
  await openQuotation(page);
  test.skip(!(await newDraftWithLine(page)), "the copy has no products to quote");

  const first = (await stored(page)).state.products?.[0] ?? null;
  test.skip(!first, "the copy has no products to edit");

  const other = await openSecondDevice(browser, baseURL);
  try {
    const mark = `E2e Stale ${Date.now()}`;
    /* A rate no fixture holds, so the stored value can only be this test's. */
    const kwh = 1234.5;
    const originalKwh = (await stored(page)).state.inputs?.kwh ?? "";

    /* The buyer is typed before the hold is set: its own debounced write has to
       land first, or the hold would catch that instead of the Save. */
    const buyer = `E2e Stale Buyer ${Date.now()}`;
    await page.locator("#qBuyerReact").fill(buyer);
    await expect.poll(() => page.evaluate(() => window.KM.quotation.current().buyer)).toBe(buyer);

    const refuse = await holdNextWrite(page, {
      rival: other.page.request,
      edit: (state) => ({
        ...state,
        products: (state.products || []).map((p) => (p.id === first.id ? { ...p, name: mark } : p)),
        inputs: { ...(state.inputs || {}), kwh },
      }),
    });

    await saveButton(page).click();
    await expect.poll(() => refuse.status(), { timeout: 20_000 }).toBe(200);

    /* The other device's edit, read from the server rather than from the page: the
       panel would repaint its own copy whether or not the retry stored it. */
    await expect
      .poll(
        async () => {
          const { state } = await stored(page);
          const product = (state.products || []).find((p) => p.id === first.id);
          return `${product?.name}|${state.inputs?.kwh}`;
        },
        { timeout: 20_000 },
      )
      .toBe(`${mark}|${kwh}`);

    /* The save that hit the conflict landed too: a retry that dropped its own
       write would leave the product right for the wrong reason. */
    await expect
      .poll(async () => (await stored(page)).state.quotes.some((q) => q.buyer === buyer), { timeout: 20_000 })
      .toBe(true);

    await refuse.release();

    /* Leave the copy as it was found: the catalogue is shared by every spec. */
    const latest = await stored(other.page);
    await other.page.request.post("/api/state/write", {
      data: {
        ...latest.state,
        products: (latest.state.products || []).map((p) => (p.id === first.id ? { ...p, name: first.name } : p)),
        inputs: { ...(latest.state.inputs || {}), kwh: originalKwh },
        baseRevision: latest.revision,
      },
    });
  } finally {
    await other.context.close();
  }
});
