/* A person can shut the Fulfillment card on a new draft, and the save must not
   force it back open.

   Why this file exists: the first save used to open the card from `saveQuote`,
   because a save keeps the quote id and the fold rule keyed on the id alone. That
   line also overrode a person who had shut the card a moment before pressing
   Save. The rule now keys on draft or saved AND steps back when the person's own
   Show/Hide for that quote is on record (`quotationFoldChosen`), so this is the
   behaviour a spec has to watch: the card the person shut stays shut, and the
   saved quote is real.

   The new draft starts folded, so shutting it means opening it first: the person
   has to have seen the card to have an answer about it. The Fulfillment toggle is
   the one button named exactly "Show" in the panel; the other folds carry their
   summary in the same button, so an exact name finds only this one. */

import { test, expect, addCustomerQuote, addLineAndColor, openQuotation, storedQuoteByBuyer } from "./fixtures.mjs";

const HOST = "#quotationReactHost";
const toolbar = (page, name) =>
  page.locator("[data-quotation-toolbar]").getByRole("button", { name, exact: true });
/* The card's own controls. None of these are drawn while the card is shut. */
const dueBox = (page) => page.locator("#qDownPaymentDueReact");
const payStatus = (page) => page.locator("#qPayStatusReact");
const showToggle = (page) => page.locator(HOST).getByRole("button", { name: "Show", exact: true });
const hideToggle = (page) => page.locator(HOST).getByRole("button", { name: "Hide", exact: true });

test("a Fulfillment card shut before the save stays shut after it", async ({ page }) => {
  await openQuotation(page);

  const buyer = `E2e Fold Shut ${Date.now()}`;
  await addCustomerQuote(page, { buyer });
  test.skip(!(await addLineAndColor(page)), "the copy has no products to quote");

  /* A new draft is all Pending and unsaved, so the rule leaves it folded. */
  await expect(showToggle(page), "a new draft must show the folded card").toBeVisible();
  await expect(dueBox(page)).toHaveCount(0);

  /* Open it, then shut it: that is the person's answer for this quote. */
  await showToggle(page).click();
  await expect(dueBox(page)).toBeVisible();
  await hideToggle(page).click();
  await expect(dueBox(page)).toHaveCount(0);

  await toolbar(page, "Save quote").click();
  await expect(page.locator("#toast")).toContainText(/^Saved as /);

  /* The save happened: the record is in the copy, with this buyer. */
  let stored = null;
  await expect
    .poll(
      async () => {
        stored = await storedQuoteByBuyer(page, buyer);
        return stored ? stored.id : "";
      },
      { timeout: 20_000 },
    )
    .not.toBe("");

  /* A stored quote is what the rule opens on, so this is the assertion the old
     save-path line would break: without the by-hand guard the card reopens here. */
  await expect(payStatus(page), "the rule forced the card open after the save").toHaveCount(0);
  await expect(dueBox(page)).toHaveCount(0);
  await expect(showToggle(page)).toBeVisible();
  await expect(hideToggle(page), "the card is open after the save").toHaveCount(0);
});
