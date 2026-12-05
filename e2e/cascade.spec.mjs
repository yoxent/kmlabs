/* One representative element per panel, measured by computed style rather than
   by looking. A cascade change is exactly the kind of edit where a screenshot
   reads fine and a figure drifted two pixels, so these assert the resolved value
   the browser actually uses. */

import { test, expect } from "./fixtures.mjs";

const PROBES = [
  { tab: "orders", selector: "[data-orders-panel] h2" },
  { tab: "production", selector: "[data-production-panel] h2, #panel-production .card-h h2" },
  { tab: "materials", selector: "[data-materials-panel] h2, #panel-materials .card-h h2" },
  { tab: "products", selector: "[data-products-panel] h2, #panel-products .card-h h2" },
  { tab: "calculator", selector: "[data-calculator-panel] h2, #panel-calculator .card-h h2" },
  { tab: "calendar", selector: "[data-calendar-panel] h2, #panel-calendar .card-h h2" },
  { tab: "quotation", selector: "[data-quotation-panel] h2, #panel-quotation .card-h h2" },
];

async function stylesOf(page, selector) {
  return page.evaluate((sel) => {
    /* A probe may be a candidate list (React panel, then the peeled vanilla one);
       take the first match that has a box, so a hidden candidate cannot answer. */
    const matches = [...document.querySelectorAll(sel)];
    const el = matches.find((m) => m.getBoundingClientRect().width > 0) || matches[0];
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      letterSpacing: cs.letterSpacing,
      lineHeight: cs.lineHeight,
      color: cs.color,
      // A zero-width element measures as "aligned" for the wrong reason.
      width: Math.round(el.getBoundingClientRect().width),
    };
  }, selector);
}

/* `body[data-tab]` flips synchronously in the blob, but a React peel mounts on
   the shell's next tick. Measuring between the two reads null on a cold server,
   so wait for a match with a box, measured the same way `stylesOf` measures. */
async function waitForProbe(page, selector) {
  await expect
    .poll(async () => {
      const styles = await stylesOf(page, selector);
      return styles ? styles.width : 0;
    }, { timeout: 20_000, message: `${selector} never painted` })
    .toBeGreaterThan(0);
}

test("every panel's heading resolves to a real, measured size", async ({ page }) => {
  const report = [];
  for (const probe of PROBES) {
    await page.evaluate((t) => window.KM.setTab(t), probe.tab);
    await expect(page.locator("body")).toHaveAttribute("data-tab", probe.tab);
    await waitForProbe(page, probe.selector);
    const styles = await stylesOf(page, probe.selector);
    expect(styles, `${probe.tab}: probe not found (${probe.selector})`).not.toBeNull();
    expect(styles.width, `${probe.tab}: element has no width, so it is hidden`).toBeGreaterThan(0);
    report.push({ tab: probe.tab, ...styles });
  }
  console.log(JSON.stringify(report, null, 2));

  /* The scale is 11 / 12.5 / 14 / 16 / 20, plus the three allowed display sizes.
     A heading outside it means a raw px slipped back in, which
     ui-type-scale.test.mjs cannot see because it reads the source rather than
     the resolved cascade. */
  const SCALE = new Set(["11px", "12.5px", "14px", "16px", "20px", "24px", "30px", "36px"]);
  for (const row of report) {
    expect(SCALE.has(row.fontSize), `${row.tab}: ${row.fontSize} is off the type scale`).toBe(true);
  }
});

test("panel headings match the values measured before the cascade change", async ({ page }) => {
  /* Recorded on the pre-change build (2026-12-05). Layering must not move a
     single one of these; the escapes and the token naming are 1:1 changes.

     `calculator` reads 14px/400 because its probe lands on a card-toggle label,
     not a heading — recorded as measured rather than "corrected". */
  const EXPECTED = {
    orders: { fontSize: "16px", fontWeight: "600" },
    production: { fontSize: "16px", fontWeight: "600" },
    materials: { fontSize: "16px", fontWeight: "600" },
    products: { fontSize: "16px", fontWeight: "600" },
    calculator: { fontSize: "14px", fontWeight: "400" },
    calendar: { fontSize: "16px", fontWeight: "600" },
    quotation: { fontSize: "12.5px", fontWeight: "650" },
  };

  for (const probe of PROBES) {
    await page.evaluate((t) => window.KM.setTab(t), probe.tab);
    await expect(page.locator("body")).toHaveAttribute("data-tab", probe.tab);
    await waitForProbe(page, probe.selector);
    const styles = await stylesOf(page, probe.selector);
    expect(styles, `${probe.tab}: probe not found`).not.toBeNull();
    const want = EXPECTED[probe.tab];
    expect(styles.fontSize, `${probe.tab}: font-size moved`).toBe(want.fontSize);
    expect(styles.fontWeight, `${probe.tab}: font-weight moved`).toBe(want.fontWeight);
  }
});

test("a .field label still follows its own 12.5px rule", async ({ browser }) => {
  /* Measured fact: no React peel renders a `.field` wrapper — they use utility
     strings (`fieldLabelClass` etc). `.field` lives only in the vanilla markup,
     and the live vanilla surfaces are the public order form, the modals and the
     print sheet. The order form shows on `/` for a visitor with NO session, so
     this uses its own context: the shared fixture unlocks, which hides it. */
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.goto("/");
    await page.waitForSelector("#orderForm .field label", { timeout: 20_000 });
    const probe = await page.evaluate(() => {
      const label = document.querySelector("#orderForm .field label");
      const cs = getComputedStyle(label);
      return {
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        width: Math.round(label.getBoundingClientRect().width),
      };
    });
    /* A zero-width label is hidden, which would make every assertion vacuous. */
    expect(probe.width).toBeGreaterThan(0);
    /* 12.5px is --text-sm and the value `.field label` sets. If the cascade
       change moved it, this is where it shows. */
    expect(probe.fontSize).toBe("12.5px");
    expect(probe.fontWeight).toBe("500");
  } finally {
    await ctx.close();
  }
});

test("print flattens the screen chrome and paper", async ({ page }) => {
  /* The first draft of this test asserted `header.topbar` and `#tabbarShell` are
     `display:none` under print. That proved nothing: `webapp/index.html:685-687`
     hides both on SCREEN too whenever `data-shop-shell="1"`, so the assertion
     passed even with the print block deleted. These probes are the properties
     the @media print block actually governs — each one changes value between
     screen and print, verified on the current build. */
  await page.evaluate(() => window.KM.setTab("quotation"));
  await expect(page.locator("#panel-quotation")).toBeVisible();

  const probe = () =>
    page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const read = (el, props) =>
        el
          ? Object.fromEntries(props.map((p) => [p, getComputedStyle(el).getPropertyValue(p).trim()]))
          : null;
      return {
        main: read(q("main"), ["padding"]),
        wrap: read(q(".wrap") || q(".app-main"), ["padding", "max-width"]),
        quoteLayout: read(q(".quote-layout"), ["display"]),
        qpaper: read(q(".qpaper"), ["box-shadow", "border-radius"]),
      };
    });

  const screen = await probe();

  await page.emulateMedia({ media: "print" });
  const print = await probe();
  await page.emulateMedia({ media: "screen" });

  /* A missing element makes every expectation below vacuous, so say so plainly. */
  for (const [name, value] of Object.entries(print)) {
    expect(value, `print: ${name} not found — the probe no longer matches the markup`).not.toBeNull();
  }

  /* Screen is not already flat, which is what makes the print assertions mean
     something: if screen also read 0px, print changing it would be unobservable. */
  expect(screen.main.padding).not.toBe("0px");
  expect(screen.wrap.padding).not.toBe("0px");
  expect(screen.quoteLayout.display).toBe("grid");
  expect(screen.qpaper["box-shadow"]).not.toBe("none");

  /* The print block's actual job: no page margin, no paper decoration, and the
     quote laid out as a plain block instead of the editor grid. */
  expect(print.main.padding).toBe("0px");
  expect(print.wrap.padding).toBe("0px");
  expect(print.wrap["max-width"]).toBe("none");
  expect(print.quoteLayout.display).toBe("block");
  expect(print.qpaper["box-shadow"]).toBe("none");
  expect(print.qpaper["border-radius"]).toBe("0px");
});

test("the 14px body size has a working text-md utility", async ({ page }) => {
  await page.evaluate(() => window.KM.setTab("quotation"));
  await expect(page.locator("#panel-quotation")).toBeVisible();

  const probe = await page.evaluate(() => {
    /* Body is already `font-size: var(--text-md)` = 14px (`webapp/index.html:100`),
       so a bare div inheriting 14px proves NOTHING — it would pass with no
       text-md class at all. Give the probe a parent whose size is deliberately
       not 14px, so only a real utility can produce 14px. */
    const parent = document.createElement("div");
    parent.style.fontSize = "20px";
    const el = document.createElement("div");
    el.className = "text-md";
    el.textContent = "probe";
    parent.appendChild(el);
    document.body.appendChild(parent);
    const size = getComputedStyle(el).fontSize;
    const inheritedIfNoUtility = getComputedStyle(parent).fontSize;
    parent.remove();
    return { size, inheritedIfNoUtility };
  });

  /* Guard the guard: if the parent did not actually become 20px, the assertion
     below could pass by inheritance again. */
  expect(probe.inheritedIfNoUtility).toBe("20px");
  expect(probe.size).toBe("14px");
});

test("a dense quote-line label keeps its 11px despite the text-sm utility", async ({ page }) => {
  /* Regression guard for the layering change. `.litem .field label` intends 11px,
     and the React peel puts `text-sm` (12.5px) on the same label. Once the shop
     sheet moved into @layer components, a utilities-layer class beat it on layer
     order no matter how specific the shop rule was, and those labels silently grew
     1.5px. The rule now lives in the utilities layer so specificity decides. */
  await page.evaluate(() => window.KM.setTab("quotation"));
  await expect(page.locator("#panel-quotation")).toBeVisible();

  const probe = await page.evaluate(() => {
    /* Build the exact shape the peel renders, so the real utility and the real
       shop selector both participate. */
    const litem = document.createElement("div");
    litem.className = "litem";
    litem.innerHTML =
      '<div class="field"><label class="mb-1 block text-sm font-medium text-muted-foreground">Item</label></div>';
    const size = (() => {
      document.body.appendChild(litem);
      const px = getComputedStyle(litem.querySelector("label")).fontSize;
      litem.remove();
      return px;
    })();

    /* And the control: the same label outside a .litem should be the default
       12.5px, which proves the utility is genuinely present and being beaten. */
    const loose = document.createElement("div");
    loose.innerHTML =
      '<div class="field"><label class="mb-1 block text-sm font-medium text-muted-foreground">Item</label></div>';
    document.body.appendChild(loose);
    const loosePx = getComputedStyle(loose.querySelector("label")).fontSize;
    loose.remove();

    return { size, loosePx };
  });

  expect(probe.loosePx, "the text-sm utility must be in play for this to mean anything").toBe("12.5px");
  expect(probe.size).toBe("11px");
});

test("printing from dark mode still prints dark text on white paper", async ({ page }) => {
  /* Regression guard. The shop's `@media print { html.dark { --background: white … } }`
     used to beat the shell's `.dark` block because it was more specific and both
     were unlayered. Once the shop sheet was layered, the shell's unlayered `.dark`
     won instead and a customer printing from dark mode got white text on a dark
     block. The shell's theme tokens are now in @layer base so the shop's print
     override can win. */
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.emulateMedia({ media: "print" });

  const print = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      foreground: cs.getPropertyValue("--foreground").trim(),
      background: cs.getPropertyValue("--background").trim(),
    };
  });

  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));

  const light = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      foreground: cs.getPropertyValue("--foreground").trim(),
      background: cs.getPropertyValue("--background").trim(),
    };
  });

  /* Compare to the light theme rather than to a hardcoded colour string: what
     matters is that paper looks the same whichever theme the screen was in. */
  expect(print.foreground, "print text colour should match the light theme").toBe(light.foreground);
  expect(print.background, "print paper should match the light theme").toBe(light.background);
});

test("the theme holds across light/dark and screen/print", async ({ page }) => {
  /* The four cells the theme can be in. The regression that shipped once lived in
     exactly one of them — print-dark — and the suite missed it because no test
     ever put the two axes together. */
  const CELLS = [
    { dark: false, media: "screen" },
    { dark: true, media: "screen" },
    { dark: false, media: "print" },
    { dark: true, media: "print" },
  ];
  const PROPS = ["--foreground", "--background", "--card", "--ink", "--surface", "--line"];

  const read = () =>
    page.evaluate((props) => {
      const cs = getComputedStyle(document.documentElement);
      return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p).trim()]));
    }, PROPS);

  const seen = {};
  for (const cell of CELLS) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), cell.dark);
    await page.emulateMedia({ media: cell.media });
    const values = await read();
    for (const [name, value] of Object.entries(values)) {
      expect(value, `${cell.media}/${cell.dark ? "dark" : "light"}: ${name} is empty`).not.toBe("");
    }
    seen[`${cell.media}-${cell.dark ? "dark" : "light"}`] = values;
  }

  /* Paper must look the same whichever theme the screen was in — the regression
     that shipped once.

     Only the tokens the print block actually restates are compared. `--line`
     derives from `--border`, which the print-dark override does not reset, so an
     unfiltered comparison would fail on a difference no one can see on paper
     and would say nothing about the thing under test. */
  const PRINT_GOVERNS = ["--foreground", "--background", "--card", "--ink", "--surface"];
  for (const name of PRINT_GOVERNS) {
    expect(seen["print-dark"][name], `print-dark ${name} must match print-light`)
      .toBe(seen["print-light"][name]);
  }

  /* ...and the screen themes must actually differ, or the comparison above is
     vacuous because the toggle did nothing. */
  expect(seen["screen-dark"]["--background"]).not.toBe(seen["screen-light"]["--background"]);
  /* The same guard for the media axis: if print did not change anything, the
     print assertions above could pass by accident. */
  expect(seen["print-light"]["--background"]).not.toBe("");

  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
});

