/* Where does an element's painted ink sit inside its own box?

   Written for the Customers issue badge, where the digit's ink is the only evidence
   of optical centring: a DOM rect centres the line box, not the glyph, so a digit
   that sits high inside it measures as perfectly centred.

   Two details make the numbers trustworthy, both learned the hard way:

   - The screenshot must be taken at a real device pixel ratio. The caller's context
     sets `deviceScaleFactor` (the layout spec uses 4); a CDP override applied after
     load leaves the image at 1x, where every extent is a whole pixel and an
     even-width mark against odd-width ink reads half a pixel off whatever the page
     does. `screenshot({ scale })` accepts only "css" or "device" — a number is
     silently ignored.

   - Ink is found by luminance, not by distance from a sampled face colour. Subpixel
     antialiasing gives a near-background fringe pixel (255/236/159 against a
     255/236/206 face) a 47/255 channel gap, asymmetrically, which invents a
     half-pixel offset. The cut is halfway between the darkest and lightest pixel of
     the element's own box, so it fits the theme instead of assuming a colour.

   A pixel column x covers [x, x + 1), hence the +1 in the centre of an extent: an
   even-width box and odd-width ink are otherwise biased in opposite directions.

   Returns dx/dy in CSS pixels, positive meaning right/below the box centre. */

export async function measureInk(page, locator, { pad = 2 } = {}) {
  const box = await locator.boundingBox();
  if (!box) return { found: false, reason: "the element has no box" };

  const shot = await page.screenshot({
    clip: {
      x: box.x - pad,
      y: box.y - pad,
      width: box.width + pad * 2,
      height: box.height + pad * 2,
    },
  });

  return page.evaluate(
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

      /* Derive the ratio from what arrived rather than assuming it. */
      const scale = img.width / (w + pad * 2);
      const luma = (d) => 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2];

      /* Only the element's own box: outside it is page or row background. */
      const left = Math.floor(pad * scale);
      const top = Math.floor(pad * scale);
      const right = Math.ceil((pad + w) * scale);
      const bottom = Math.ceil((pad + h) * scale);

      const pixels = [];
      let min = Infinity;
      let max = -Infinity;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const d = ctx.getImageData(x, y, 1, 1).data;
          const l = luma(d);
          pixels.push({ x, y, l });
          if (l < min) min = l;
          if (l > max) max = l;
        }
      }
      if (!pixels.length) return { found: false, reason: "the box has no pixels", scale };

      /* Nothing is ink and nothing is face at the same time: the cut sits between
         the darkest ink and the lightest background, and antialiased edges fall on
         whichever side they are closer to. */
      const cut = (min + max) / 2;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      let count = 0;
      for (const p of pixels) {
        if (p.l >= cut) continue;
        count++;
        if (p.x < x0) x0 = p.x;
        if (p.x > x1) x1 = p.x;
        if (p.y < y0) y0 = p.y;
        if (p.y > y1) y1 = p.y;
      }
      if (!count) return { found: false, reason: "no ink inside the box", scale };

      const boxCx = pad * scale + (w * scale) / 2;
      const boxCy = pad * scale + (h * scale) / 2;
      return {
        found: true,
        scale,
        inkPixels: count,
        dx: ((x0 + x1 + 1) / 2 - boxCx) / scale,
        dy: ((y0 + y1 + 1) / 2 - boxCy) / scale,
      };
    },
    { dataUrl: `data:image/png;base64,${shot.toString("base64")}`, pad, w: box.width, h: box.height },
  );
}
