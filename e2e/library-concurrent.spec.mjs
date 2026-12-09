/* A color another device adds must survive a save from a page that has not seen it.

   Two devices share one workspace. Device A is mid-typing in a quotation: it has
   unsaved work, so its 3-second pull is skipped (`pullIsSafe`) and its copy of the
   filament library goes stale. Device B (played here by the state API, with a
   correct base revision, the way the app writes) adds a color to a spool. A's next
   write is behind, gets a 409, and because A has a field focused it counts as
   dirty, so the retry puts A's own `inputs` back over the fresh server copy.
   Whatever B added is then gone.

   Plan: docs/bugs/2026-12-06-filament-library-overwrite.md (mechanism) and
   docs/superpowers/specs/2026-12-07-filament-library-merge-design.md (the fix).

   Written before the fix, so on today's code it fails: B's color is missing from
   the server afterwards.

   It asks the server, not the screen. The copy is a real `app_state`; the other
   specs add to it, so nothing here asserts a total. */

import { test, expect, openQuotation } from "./fixtures.mjs";

const readServer = async (page) => (await page.request.get("/api/state")).json();

const colorIds = (state) =>
  (state?.inputs?.filaments || []).flatMap((f) => (f.colors || []).map((c) => `${f.id}:${c.id}`));

/* What the other device does: read, add one color to the first spool, write back
   at the revision it read. Retried only if the revision moved under it. */
async function deviceBAddsColor(page, colorId) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const { state, revision } = await readServer(page);
    const spool = state.inputs.filaments[0];
    const next = JSON.parse(JSON.stringify(state));
    next.inputs.filaments[0].colors = [
      ...(spool.colors || []),
      { id: colorId, name: "E2e Race", hex: "#123456", inStock: true },
    ];
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: { ...next, baseRevision: revision },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "device B's write failed: " + reply.status()).toBe(true);
    return `${spool.id}:${colorId}`;
  }
  throw new Error("device B could not write: the revision kept moving");
}

test("a color another device adds survives a save from a page typing in a quote", async ({ page }) => {
  await openQuotation(page);
  /* Make sure the page has pulled the library once, so its copy is the real one
     and the loss below is the stale copy winning, not a page that never loaded. */
  await expect
    .poll(() => page.evaluate(() => (window.KM.state().inputs.filaments || []).length), { timeout: 30_000 })
    .toBeGreaterThan(0);

  /* Device A starts editing a quotation: unsaved work on its own draft. The
     notes box is the edit because a quote's buyer is picked from the customer
     list now, not typed. */
  await page.evaluate(() => window.KM.quotation.newQuote());
  await page.evaluate(() => window.KM.quotation.setField("notes", "Ab"));
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().notes)).toBe("Ab");

  /* Device B adds a color while A is mid-edit. */
  const colorId = "colrace" + Date.now().toString(16);
  const added = await deviceBAddsColor(page, colorId);
  expect(colorIds((await readServer(page)).state), "device B's write did not land").toContain(added);

  /* A keeps editing, well inside the pull interval, so its write is the next one
     the server hears. */
  await page.evaluate(() => window.KM.quotation.setField("notes", "Abcdef"));
  await expect.poll(() => page.evaluate(() => window.KM.quotation.current().notes)).toBe("Abcdef");

  /* Give A's debounced write and its 409 retry time to finish, then ask the server. */
  await page.waitForTimeout(4000);
  expect(
    colorIds((await readServer(page)).state),
    "the color device B added was lost when device A saved",
  ).toContain(added);
});
