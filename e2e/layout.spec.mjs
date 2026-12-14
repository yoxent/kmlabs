/* Layout: the things that were wrong because box geometry said they were right.

   Each test here pins a bug that was found by measuring pixels after the CSS read
   as correct. They are written as properties ("the labels share a top edge"), not
   as snapshots of particular numbers, so a deliberate redesign does not fail them
   for the wrong reason. */

import { test, expect, openOrders } from "./fixtures.mjs";
import { measureInk } from "./ink.mjs";

test.describe("orders summary", () => {
  /* 4 device pixels per CSS pixel for every test here: the digit check compares
     ink against a 0.75px budget, which a 1x screenshot cannot resolve. */
  test.use({ deviceScaleFactor: 4 });

  test.beforeEach(async ({ page }) => {
    await openOrders(page);
  });

  test("the four cards share one text origin", async ({ page }) => {
    /* Recorded orders sits in a flex row because it carries an info button. When
       that row was centred, its label landed 16px below the other three — a
       difference the CSS gives no hint of. */
    const origins = await page.evaluate(() => {
      const row = document.querySelector("[data-orders-panel] .lg\\:grid-cols-2 > .grid-cols-2");
      const cards = row ? [...row.querySelectorAll(":scope > .rounded-xl")] : [];
      return cards.map((card) => {
        const box = card.getBoundingClientRect();
        const label = card.querySelector(".uppercase");
        const value = card.querySelector(".text-lg");
        if (!label || !value) return null;
        const labelBox = label.getBoundingClientRect();
        const valueBox = value.getBoundingClientRect();
        return {
          name: label.textContent.trim(),
          labelLeft: Math.round((labelBox.left - box.left) * 100) / 100,
          labelTop: Math.round((labelBox.top - box.top) * 100) / 100,
          valueTop: Math.round((valueBox.top - box.top) * 100) / 100,
          cardWidth: Math.round(box.width),
        };
      }).filter(Boolean);
    });

    expect(origins).toHaveLength(4);

    /* A hidden panel measures zero everywhere, which is indistinguishable from
       perfect alignment by these numbers alone. */
    expect(origins.every((c) => c.labelLeft === 0 && c.labelTop === 0)).toBe(false);

    for (const card of origins) {
      expect(card.labelLeft, `${card.name}: left edge`).toBeCloseTo(origins[0].labelLeft, 1);
      expect(card.labelTop, `${card.name}: label top`).toBeCloseTo(origins[0].labelTop, 1);
      expect(card.valueTop, `${card.name}: figure top`).toBeCloseTo(origins[0].valueTop, 1);
      expect(card.cardWidth, `${card.name}: card width`).toBe(origins[0].cardWidth);
    }
  });

  test("the digit is centred on its circle, ink and all", async ({ page }) => {
    /* A digit draws no descender, so its ink sits at the top of the font's line
       box. Centring the box — what align-items:center does — leaves the glyph
       1.16px high. Only pixels show it.

       Two layers, so a font update cannot fail it without a regression: the digit's
       advance box must sit on the mark's centre (layout — exact and font-independent),
       and the painted ink is checked as a looser optical guard, because which pixels
       count as ink depends on the font's rasterisation.

       The ink layer must measure the *rendered* mark, not compute from font metrics:
       getBoundingClientRect() already includes any translateY that fixes the
       centring, so a calculation built on it measures the fix twice and reports it
       as an error. That mistake failed this test at exactly 1.155px while the page
       was correct.

       Skips rather than passes when the record has no flagged order: an empty
       circle is not evidence that the centring rule works. */
    const mark = page
      .locator('[data-orders-panel] tbody span.rounded-full[title*="open issue"]')
      .first();
    if ((await mark.count()) === 0) {
      test.skip(true, "this record has no flagged order, so there is no mark to measure");
    }
    await expect(mark).toBeVisible();

    /* Layer 1, layout. Whatever the digit's advance width is, flex centring has to
       put its middle on the middle of the mark's content box; a font swap changes the
       advance, not this relation. Read from the text node's own box: the wrapper is a
       block, so its element rect spans the content width instead of the glyphs.

       0.05px rather than 0: layout rounds to 1/64px, and halving an advance that does
       not divide evenly moves the target by less than that. */
    const layout = await mark.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const inset =
        parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
        + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      const span = el.firstElementChild;
      const textNode = span ? span.firstChild : el.firstChild;
      const range = document.createRange();
      if (textNode) range.selectNodeContents(textNode);
      else range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const contentLeft = box.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
      return {
        boxCx: box.left + box.width / 2,
        contentCx: contentLeft + (box.width - inset) / 2,
        advanceCx: text.left + text.width / 2,
        advanceWidth: text.width,
      };
    });
    expect(layout.advanceWidth, "the digit has an advance box to measure").toBeGreaterThan(0);
    expect(
      Math.abs(layout.advanceCx - layout.contentCx),
      "digit advance is centred in the mark's content box",
    ).toBeLessThan(0.05);

    /* The advance check trusts the content box, so it cannot see asymmetric
       padding: flex centres the digit in a lopsided content box just as happily.
       Only the ink guard would notice, and only beyond its 0.75px tolerance. This
       pins the box the digit is centred in against the box the eye sees. */
    expect(
      Math.abs(layout.contentCx - layout.boxCx),
      "mark's content box is centred in its border box",
    ).toBeLessThan(0.05);

    /* Layer 2: the rendered ink, measured at deviceScaleFactor 4 (see the
       describe-level `test.use`). `e2e/ink.mjs` holds the measurement and the
       traps behind it; the budget is looser than the layout check on purpose,
       because a Geist update can move the paint a few tenths without a regression,
       while it still fails the bug this test was written for — a digit 1.16px high. */
    const measured = await measureInk(page, mark);
    expect(measured.found, `ink not measurable: ${measured.reason || ""} (scale ${measured.scale})`).toBe(true);
    expect(Math.abs(measured.dy), "glyph sits high or low").toBeLessThan(0.75);
    expect(Math.abs(measured.dx), "glyph sits left or right").toBeLessThan(0.75);
  });

  test("the cost note states one basis per line and fits its card", async ({ page }) => {
    const costCard = page
      .locator("[data-orders-panel] .lg\\:grid-cols-2 > .grid-cols-2 > .rounded-xl")
      .nth(2);
    const note = costCard.locator("p.whitespace-pre-line");
    /* A book whose lines all kept their captured cost has no basis left to
       explain, so the card paints no note at all. `textContent()` on a locator
       that matches nothing waits for the full test timeout, so absence has to be
       read as absence rather than measured as an empty line. */
    if ((await note.count()) === 0) {
      test.skip(true, "this record has no cost note, so there is nothing to fit");
    }
    const text = (await note.textContent()) ?? "";
    test.skip(text.trim() === "", "this record's cost note is empty, so there is nothing to fit");

    /* `pre-line` is what turns the newlines into visible breaks. Without it three
       bases run together into one long sentence that wraps mid-phrase. */
    await expect(note).toHaveCSS("white-space", "pre-line");
    const lines = text.split("\n").filter((l) => l.trim());
    expect(lines.length).toBeGreaterThan(0);

    const geometry = await page.evaluate(() => {
      const row = document.querySelector("[data-orders-panel] .lg\\:grid-cols-2 > .grid-cols-2");
      const card = row?.children[2];
      const el = card?.querySelector("p.whitespace-pre-line");
      if (!el || !card) return { overflowsHorizontally: false, escapesCard: false };
      const a = el.getBoundingClientRect();
      const b = card.getBoundingClientRect();
      return {
        overflowsHorizontally: el.scrollWidth > el.clientWidth + 1,
        escapesCard: a.bottom > b.bottom + 1 || a.right > b.right + 1,
      };
    });
    expect(geometry.overflowsHorizontally).toBe(false);
    expect(geometry.escapesCard).toBe(false);
  });

  test("nothing clips when the cards stack", async ({ page }) => {
    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      /* A layout change needs a frame to settle before it is measured. */
      await page.waitForTimeout(150);

      const state = await page.evaluate(() => {
        const row = document.querySelector("[data-orders-panel] .lg\\:grid-cols-2 > .grid-cols-2");
        const card = row?.children[2];
        const note = card?.querySelector("p.whitespace-pre-line");
        const a = note?.getBoundingClientRect();
        const b = card?.getBoundingClientRect();
        /* Name what is too wide, not only that the page is: a bare "scrolls"
           left the next reader to guess which box did it. */
        const vw = window.innerWidth;
        const clipped = (el) => {
          for (let p = el.parentElement; p; p = p.parentElement) {
            const css = getComputedStyle(p);
            if (css.overflowX !== "visible" || css.overflowY !== "visible") return true;
          }
          return false;
        };
        const wide = [];
        document.querySelectorAll("*").forEach((el) => {
          const box = el.getBoundingClientRect();
          if (box.right > vw + 1 && !clipped(el)) {
            wide.push(
              `${el.tagName.toLowerCase()}.${String(el.className || "").split(" ").slice(0, 3).join(".")}` +
                ` right=${Math.round(box.right)} w=${Math.round(box.width)}`,
            );
          }
        });
        /* The Orders table's own chain, so a fix names the box that grew. */
        const chain = [];
        let el = document.querySelector("[data-orders-panel] table");
        while (el && el !== document.documentElement) {
          const box = el.getBoundingClientRect();
          const css = getComputedStyle(el);
          chain.push(
            `${el.tagName.toLowerCase()}.${String(el.className || "").split(" ").slice(0, 3).join(".")}` +
              ` left=${Math.round(box.left)} w=${Math.round(box.width)} ovx=${css.overflowX}`,
          );
          el = el.parentElement;
        }
        return {
          horizontalScroll: document.documentElement.scrollWidth > window.innerWidth + 1,
          noteClipped: !!(note && a && b && a.bottom > b.bottom + 1),
          scrollWidth: document.documentElement.scrollWidth,
          wide: wide.slice(0, 40),
          chain: chain.slice(0, 12),
          root: {
            htmlMin: getComputedStyle(document.documentElement).minWidth,
            htmlOverflow: getComputedStyle(document.documentElement).overflowX,
            bodyOverflow: getComputedStyle(document.body).overflowX,
            bodyMin: getComputedStyle(document.body).minWidth,
            pos6: [...document.querySelectorAll("*")]
              .filter((el) => {
                const css = getComputedStyle(el);
                return css.position !== "static" && el.getBoundingClientRect().right > window.innerWidth + 1;
              })
              .slice(0, 6)
              .map((el) => `${el.tagName.toLowerCase()}.${String(el.className || "").split(" ").slice(0, 2).join(".")} pos=${getComputedStyle(el).position} right=${Math.round(el.getBoundingClientRect().right)}`),
          },
        };
      });

      expect(
        state.horizontalScroll,
        `page scrolls horizontally at ${width}px (scrollWidth ${state.scrollWidth}): ${state.wide.join(" | ")}` +
          `\nchain: ${state.chain.join(" | ")}` +
          `\nroot: ${JSON.stringify(state.root)}`,
      ).toBe(false);
      expect(state.noteClipped, `cost note is clipped at ${width}px`).toBe(false);
    }
  });
});
