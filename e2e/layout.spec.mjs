/* Layout: the things that were wrong because box geometry said they were right.

   Each test here pins a bug that was found by measuring pixels after the CSS read
   as correct. They are written as properties ("the labels share a top edge"), not
   as snapshots of particular numbers, so a deliberate redesign does not fail them
   for the wrong reason. */

import { test, expect, openCustomers } from "./fixtures.mjs";

test.describe("customers summary", () => {
  test.beforeEach(async ({ page }) => {
    await openCustomers(page);
  });

  test("the four cards share one text origin", async ({ page }) => {
    /* Recorded orders sits in a flex row because it carries an info button. When
       that row was centred, its label landed 16px below the other three — a
       difference the CSS gives no hint of. */
    const origins = await page.evaluate(() => {
      const row = document.querySelector("[data-customers-panel] .lg\\:grid-cols-2 > .grid-cols-2");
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

       This must measure the *rendered* mark, not compute from font metrics:
       getBoundingClientRect() already includes the translateY that fixes the
       centring, so a calculation built on it measures the fix twice and reports it
       as an error. That mistake failed this test at exactly 1.155px while the page
       was correct.

       Skips rather than passes when the record has no flagged order: an empty
       circle is not evidence that the centring rule works. */
    const mark = page
      .locator('[data-customers-panel] tbody span.rounded-full[title*="open issue"]')
      .first();
    if ((await mark.count()) === 0) {
      test.skip(true, "this record has no flagged order, so there is no mark to measure");
    }
    await expect(mark).toBeVisible();
    const box = await mark.boundingBox();
    expect(box).not.toBeNull();

    /* Supersample by asking the renderer for a 4x device pixel ratio, then compare
       the ink against the circle's own face colour. Classifying by luminance
       instead picks up the border ring and merges it with the glyph, which produces
       a confident wrong answer.

       `screenshot({ scale })` takes only "css" or "device" — passing a number is
       silently ignored and returns a 1x image, which is how the first version of
       this test found no ink at all. The device scale factor is the lever that
       actually works. */
    const DPR = 4;
    const PAD = 2;
    await page.setViewportSize({ width: 1280, height: 900 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 900,
      deviceScaleFactor: DPR,
      mobile: false,
    });
    /* The layout is unchanged by the ratio, but the compositor needs a frame. */
    await page.waitForTimeout(150);
    const hiResBox = await mark.boundingBox();
    expect(hiResBox).not.toBeNull();

    const shot = await page.screenshot({
      clip: { x: hiResBox.x - PAD, y: hiResBox.y - PAD, width: hiResBox.width + PAD * 2, height: hiResBox.height + PAD * 2 },
    });
    await cdp.send("Emulation.clearDeviceMetricsOverride", {}).catch(() => {});

    const measured = await page.evaluate(
      async ({ dataUrl, pad, w, h }) => {
        const img = new Image();
        await new Promise((res, rej) => {
          img.onload = res;
          img.onerror = rej;
          img.src = dataUrl;
        });
        const cv = document.createElement("canvas");
        cv.width = img.width;
        cv.height = img.height;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);

        /* The image is the clip at the device pixel ratio, so a CSS pixel is
           `scale` image pixels. Derive the scale from what arrived rather than
           assuming it. */
        const scale = img.width / (w + pad * 2);
        const px = (x, y) => {
          const d = ctx.getImageData(x, y, 1, 1).data;
          return [d[0], d[1], d[2]];
        };

        /* Find the circle from the image rather than from the box it was clipped
           against. The box is rounded to a fraction of a pixel when it is read, and
           that disagreement shows up as a half-pixel "misalignment" that is not on
           the page. The ring's own pixels are the ground truth. */
        const bg = px(1, 1);
        let rx0 = Infinity, rx1 = -Infinity, ry0 = Infinity, ry1 = -Infinity;
        for (let y = 0; y < img.height; y++) {
          for (let x = 0; x < img.width; x++) {
            const p = px(x, y);
            if (Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) < 24) continue;
            if (x < rx0) rx0 = x;
            if (x > rx1) rx1 = x;
            if (y < ry0) ry0 = y;
            if (y > ry1) ry1 = y;
          }
        }
        if (!isFinite(rx0)) return { found: false, reason: "no ring found", scale };
        const cx = (rx0 + rx1) / 2;
        const cy = (ry0 + ry1) / 2;
        const radius = ((rx1 - rx0) + (ry1 - ry0)) / 4;

        /* The face is whatever fills the circle: the most common colour near its
           centre. */
        const tally = new Map();
        for (let y = Math.round(cy - radius * 0.6); y <= Math.round(cy + radius * 0.6); y++) {
          for (let x = Math.round(cx - radius * 0.6); x <= Math.round(cx + radius * 0.6); x++) {
            const key = px(x, y).join(",");
            tally.set(key, (tally.get(key) || 0) + 1);
          }
        }
        const face = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number);

        /* Ink differs from the face, strictly inside the ring. */
        const inner = radius * 0.88;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, count = 0;
        for (let y = Math.round(cy - inner); y <= Math.round(cy + inner); y++) {
          for (let x = Math.round(cx - inner); x <= Math.round(cx + inner); x++) {
            if (Math.hypot(x - cx, y - cy) > inner) continue;
            const p = px(x, y);
            if (Math.abs(p[0] - face[0]) + Math.abs(p[1] - face[1]) + Math.abs(p[2] - face[2]) < 40) continue;
            count++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
        if (!count) return { found: false, reason: "no ink inside the ring", scale, radius };
        return {
          found: true,
          dx: (x0 + x1) / 2 - cx,
          dy: (y0 + y1) / 2 - cy,
          scale,
          count,
          radius,
        };
      },
      {
        dataUrl: `data:image/png;base64,${shot.toString("base64")}`,
        pad: PAD,
        w: box.width,
        h: box.height,
      },
    );

    expect(measured.found, `ink not measurable: ${measured.reason || ""} (scale ${measured.scale})`).toBe(true);
    /* In CSS pixels. A quarter pixel is below what an eye resolves at this size;
       the bug this guards against was 1.16px. */
    expect(Math.abs(measured.dy / measured.scale), "glyph sits high or low").toBeLessThan(0.25);
    expect(Math.abs(measured.dx / measured.scale), "glyph sits left or right").toBeLessThan(0.25);
  });

  test("the cost note states one basis per line and fits its card", async ({ page }) => {
    const costCard = page
      .locator("[data-customers-panel] .lg\\:grid-cols-2 > .grid-cols-2 > .rounded-xl")
      .nth(2);
    const note = costCard.locator("p.whitespace-pre-line");
    const text = (await note.textContent()) ?? "";
    test.skip(text.trim() === "", "this record's cost note is empty, so there is nothing to fit");

    /* `pre-line` is what turns the newlines into visible breaks. Without it three
       bases run together into one long sentence that wraps mid-phrase. */
    await expect(note).toHaveCSS("white-space", "pre-line");
    const lines = text.split("\n").filter((l) => l.trim());
    expect(lines.length).toBeGreaterThan(0);

    const geometry = await page.evaluate(() => {
      const row = document.querySelector("[data-customers-panel] .lg\\:grid-cols-2 > .grid-cols-2");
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
        const row = document.querySelector("[data-customers-panel] .lg\\:grid-cols-2 > .grid-cols-2");
        const card = row?.children[2];
        const note = card?.querySelector("p.whitespace-pre-line");
        const a = note?.getBoundingClientRect();
        const b = card?.getBoundingClientRect();
        return {
          horizontalScroll: document.documentElement.scrollWidth > window.innerWidth + 1,
          noteClipped: !!(note && a && b && a.bottom > b.bottom + 1),
        };
      });

      expect(state.horizontalScroll, `page scrolls horizontally at ${width}px`).toBe(false);
      expect(state.noteClipped, `cost note is clipped at ${width}px`).toBe(false);
    }
  });
});
