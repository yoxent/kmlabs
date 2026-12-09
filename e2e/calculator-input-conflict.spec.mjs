/* A shared calculator input is one of the things a refused save has to keep.

   Every calculator field writes `state.inputs` and commits on each keystroke,
   and a 409 retry puts this device's `inputs` back over the reply's before it
   re-sends. That is the same rule that keeps a product filing, and it has no
   other browser proof: the payment, mirror and fee tests all pin a quote
   record, and the category spec pins a product. A retry that kept the reply's
   copy would put the old rate back on the screen and store it, and every quote
   costed afterwards would be built on it.

   The refusal is one extra full-state write from this page's own session, held
   in front of the keystroke's write. The box is deliberately blurred while that
   write is held: a focused input makes the refused write this device's on its
   own (`editorFocused`), and the focus guard would then stand in for the
   unconditional restore this test is about. */

import { test, expect, expectCalculatorSection, holdNextWrite } from "./fixtures.mjs";

/* Electricity is a machine-panel input, always rendered; a number no fixture
   would already hold is written so the stored value can only be this test's. */
const BOX = "[data-calculator-panel] #calc-kwh";

async function storedInputs(page) {
  const reply = await page.request.get("/api/state");
  const { state } = await reply.json();
  return state?.inputs || {};
}

test("a shared calculator input survives a save the server refuses", async ({ page }) => {
  await page.evaluate(() => window.KM.setTab("calculator"));
  await expectCalculatorSection(page);

  /* The Machine card is painted whatever the device last folded; open it if it
     came back collapsed, or the box has nothing to type into. */
  const machineFold = page.getByRole("button", { name: /^(Collapse|Expand) Machine$/ });
  if (/^Expand/.test((await machineFold.textContent()) || "")) await machineFold.click();

  const box = page.locator(BOX);
  const before = await page.evaluate(() => {
    const value = window.KM.state().inputs.kwh;
    return typeof value === "number" ? value : 0;
  });
  const next = before === 4.25 ? 4.5 : 4.25;

  /* The hold is long enough that the blur below lands before the refusal: the
     restore has to be the unconditional one, not the focus guard. */
  const refuse = await holdNextWrite(page, { holdMs: 400 });
  await box.fill(String(next));
  await page.evaluate(() => document.activeElement?.blur?.());

  /* Read before the input poll, so a rival that never committed cannot leave
     the poll below passing on a save that took no conflict path. */
  await expect.poll(() => refuse.status(), { timeout: 20_000 }).toBe(200);
  await expect
    .poll(async () => (await storedInputs(page)).kwh, { timeout: 20_000 })
    .toBe(next);
  await refuse.release();

  /* Leave the copy's rate as it was found: it is the whole shop's pricing. */
  await box.fill(String(before));
  await page.evaluate(() => document.activeElement?.blur?.());
  await expect.poll(() => page.evaluate(() => window.KM.sync.dirty().flag)).toBe(false);
  await expect
    .poll(async () => (await storedInputs(page)).kwh, { timeout: 20_000 })
    .toBe(before);
});
