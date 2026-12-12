/* Overview: the shop's landing section.

   What the unit tests can see: the getters, the month buckets and the formatter.
   What they cannot see: that `/` lands here, that the React panel mounts from the
   blob's snapshot, that the figures it paints come from a record the server holds,
   and that a card press really moves the shop to the section that owns the figure.

   The committed catalogue is left alone. The spec seeds one saved quote, paid
   today, so the current month has money and one product at the top of the
   ranking. Assertions compare the panel with itself
   where the book might hold more (the card and the current month row must agree);
   nothing here re-implements the shop's arithmetic, which
   `tests/overview-metrics.test.mjs` owns.

   Run it on a throwaway copy, never on :3999 or the live shop:
     npm run e2e -- 4010 overview
   Red looks like: `/` still opening Products, an empty `[data-overview-panel]`, a
   card with no figure, a raw number where a peso belongs, a month strip without
   six named rows, the seeded order missing from the activity, a chart box with no
   columns in it, a filament card with no spool or colour, or a press that leaves
   `data-tab` where it was (the bridge or the shell wiring).
*/

import { test, expect, reloadShop } from "./fixtures.mjs";
import { manilaToday } from "../lib/public-order.mjs";
import { attentionCount, topProductsByMonth } from "../lib/overview-metrics.mjs";
import { materialRequirementsFor, monthMoneyByKey } from "../lib/shop-model.mjs";
import { adsByMonth, adWeeksNewestFirst } from "../lib/domain-ads.mjs";

const MONEY = /^₱\d{1,3}(,\d{3})*\.\d{2}$/;

const readServer = async (page) => {
  const reply = await page.request.get("/api/state");
  return reply.json();
};

const uniqueName = (word) =>
  `E${word} ` + Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");

/* One saved quote, paid today, so it lands in the current month's bucket. No
   product and no colour: the card only needs the line's own title and amount. */
function seededQuote(id, buyer, today) {
  return {
    id,
    number: "",
    date: today,
    deliveryDate: today,
    buyer,
    contact: "09170000000",
    address: "1 Test St, Manila",
    deliveryMode: "Courier",
    notes: "",
    orderStatus: "Pending",
    payStatus: "DP paid",
    deliveryStatus: "Pending",
    statusDates: { payment: { "DP paid": today } },
    isDraft: false,
    savedAt: new Date().toISOString(),
    packing: 0,
    rushFee: 0,
    shipping: 0,
    specialRequests: [],
    payments: [],
    rateSetId: "",
    rateSetAt: "",
    lines: [
      {
        id: "l-" + id,
        productId: "",
        name: "Overview Case",
        qty: 2,
        unitPrice: 1000,
        discountMode: "pct",
        discountScope: "piece",
        discountPct: 0,
        discountAmount: 0,
        colors: [],
        printTexts: [],
        notes: "",
      },
    ],
  };
}

async function seedQuote(page) {
  const buyer = uniqueName("Overview");
  const id = "q" + Math.random().toString(16).slice(2, 10) + Date.now().toString(16);
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: {
        ...state,
        quotes: [...(state.quotes || []), seededQuote(id, buyer, manilaToday(new Date()))],
        baseRevision: revision,
      },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "writing the seeded quote failed: " + reply.status()).toBe(true);
    return { id, buyer };
  }
  throw new Error("could not seed the overview quote: the revision kept moving");
}

test("Overview is the landing section and paints figures from the book", async ({ page }) => {
  const { buyer } = await seedQuote(page);
  /* The write went behind the page's back, so the reload is the pull that shows it. */
  await reloadShop(page);

  await expect(page.locator("[data-overview-panel]")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-tab", "overview");

  const cards = page.locator("[data-overview-card]");
  await expect(cards).toHaveCount(7);

  /* Every card carries a figure; the money cards carry peso wording, not a bare
     number. The open-orders card is a count. */
  const labels = {
    money: "Money in",
    profit: "Profit",
    open: "Open orders",
    attention: "Needs attention",
    production: "Production",
    stock: "Stock",
    ads: "Ads",
  };
  for (const [key, label] of Object.entries(labels)) {
    const card = page.locator(`[data-overview-card="${key}"]`);
    await expect(card).toContainText(label);
    const value = (await card.locator("span").nth(1).innerText()).trim();
    expect(value.length, `${key} must show a figure`).toBeGreaterThan(0);
    if (key === "money" || key === "profit" || key === "ads") {
      expect(value, `${key} must be a peso figure`).toMatch(MONEY);
    }
    if (key === "open") expect(value).toMatch(/^\d+$/);
  }

  /* The seeded quote gave the current month money, so the card is not a zero. */
  const moneyValue = (await page.locator('[data-overview-card="money"] span').nth(1).innerText()).trim();
  expect(moneyValue).not.toBe("₱0.00");

  /* Six named months, exactly one current. The current row's money is the same
     figure the card shows: one bucket, painted twice. */
  const months = page.locator("[data-overview-months] tbody tr");
  await expect(months).toHaveCount(6);
  for (const row of await months.all()) {
    const label = (await row.locator("td").first().innerText()).trim();
    expect(label).toMatch(/^[A-Z][a-z]+ \d{4}/);
  }
  const current = page.locator('[data-overview-months] [data-current="1"]');
  await expect(current).toHaveCount(1);
  const currentMoney = (await current.locator("td").nth(1).innerText()).trim();
  expect(currentMoney).toBe(moneyValue);

  /* The month has money on the seeded line, so the ranking has the product row. */
  const top = page.locator("[data-overview-top-products] li");
  expect(await top.count()).toBeGreaterThan(0);
  await expect(top.first()).toContainText("Overview Case");
  await expect(top.first()).toContainText("2 pcs");
  await expect(top.first().locator("[data-overview-revenue]")).toHaveText(MONEY);

  /* Activity is the dated record behind that order, in the shop's own words. */
  const activity = page.locator("[data-overview-activity] li");
  expect(await activity.count()).toBeGreaterThan(0);
  await expect(activity.first()).toContainText("Order saved");
  await expect(activity.first()).toContainText(buyer);
});

function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* A book big enough to prove the caps: one paid order (₱2,000 in the month), one
   open order with no lines (the flag the Orders chip counts), and seven quiet
   lines of ₱1 so the lists overflow their limits: eight product names (> 5) and
   twelve dated facts (> 8). One ad week billed this
   month, so the Ads card and the Calculator's month chip have a figure to match.
   The quiet quotes are paid today so they land in the month, but carry no flag. */
async function seedBook(page) {
  const buyer = uniqueName("Overview");
  const today = manilaToday(new Date());
  const monthKey = today.slice(0, 7);
  const stamp = Math.random().toString(16).slice(2, 10) + Date.now().toString(16);
  /* The filament card needs a line the shop can weigh, so the book gains one on
     the copy's own product: its material requirement and a colour from its spool.
     Read from the served book rather than named here, so a changed catalogue is
     followed instead of fought. */
  const { state: catalogue } = await readServer(page);
  const spools = catalogue.inputs?.filaments || [];
  /* A product part that takes grams, and a spool of its material with a colour
     still to pick. The first pair that has both, so an extra product from another
     spec cannot make the seed impossible. */
  let product = null;
  let requirement = null;
  let spool = null;
  let colour = null;
  for (const candidate of catalogue.products || []) {
    /* The app's own reader, not the raw key: a product saved with its grams on
       `parts` weighs the same, and the card weighs through this function. */
    for (const req of materialRequirementsFor(candidate)) {
      if (!(Number(req.grams) > 0)) continue;
      /* Any colour counts, in or out of stock: the card weighs what an order
         asked for, and an earlier spec may have bought the spool out. */
      const filament = spools.find(
        (item) => item.id === req.materialId && (item.colors || []).length,
      );
      if (!filament) continue;
      product = candidate;
      requirement = req;
      spool = filament;
      colour = filament.colors[0];
      break;
    }
    if (product) break;
  }
  /* A copy whose book has no coloured spool (one seeded before this fixture, or
     a real default book) gets one of its own: a spool with one colour and a
     product that takes 20 g of it. Written in the same save as the quotes, so the
     card has something to weigh whatever the copy was seeded with. */
  let extraSpool = null;
  let extraProduct = null;
  if (!product) {
    const template = (catalogue.products || [])[0];
    expect(template, "the copy has a product whose shape the weighed product can copy").toBeTruthy();
    spool = {
      id: "fil" + stamp,
      name: "Weighed spool " + stamp,
      netGrams: 1000,
      spoolPrice: 500,
      colors: [{ id: "col" + stamp, name: "Grey", hex: "#808080", inStock: true }],
    };
    colour = spool.colors[0];
    requirement = {
      id: "m" + stamp,
      grams: 20,
      label: "Body",
      materialId: spool.id,
      measurementBasis: "per_unit",
    };
    product = {
      ...template,
      id: "p" + stamp,
      name: "Weighed part " + stamp,
      parts: [],
      materialRequirements: [requirement],
    };
    extraSpool = spool;
    extraProduct = product;
  }
  const weighedBase = seededQuote("qw" + stamp, uniqueName("Weighed"), today);
  const weighed = {
    ...weighedBase,
    /* 5 x 20 g of the one spool: a figure the card can print and the chart can
       count, whatever else the book holds. */
    lines: [
      {
        ...weighedBase.lines[0],
        productId: product.id,
        name: product.name,
        qty: 5,
        colors: [{ part: requirement.id, colorId: colour.id, name: colour.name, hex: colour.hex }],
        printTexts: [],
      },
    ],
  };
  const paid = seededQuote("qp" + stamp, buyer, today);
  const flagged = {
    ...seededQuote("qf" + stamp, uniqueName("Flagged"), today),
    payStatus: "Pending",
    statusDates: {},
    lines: [],
  };
  /* Delivered while the ledger is short: open work the chip does not count, and
     the pool the card must name beside its headline. */
  const shortLedger = {
    ...seededQuote("qs" + stamp, uniqueName("Delivered"), today),
    deliveryStatus: "Delivered",
    payStatus: "Pending",
    statusDates: {},
  };
  /* A new product priced as if labour were free, so the third clause has work.
     A new record, not an edit: an existing product's labour can be re-imposed
     from its saved rate set when the page normalizes the book. */
  const labourless = { id: "p-free" + stamp, name: "No labour " + stamp, laborCost: 0 };
  const quiet = Array.from({ length: 7 }, (_, index) => {
    const base = seededQuote("qx" + stamp + index, uniqueName("Filler"), today);
    /* Paid today, so it lands in this month's buckets and the ranking: a quiet
       line of ₱1 with no issue, no product and its own name. */
    return {
      ...base,
      lines: [
        {
          ...base.lines[0],
          id: base.id + "-l",
          name: "Filler " + (index + 1),
          qty: 1,
          unitPrice: 1,
        },
      ],
    };
  });
  const week = {
    id: "aw" + stamp,
    start: today,
    end: addDays(today, 6),
    amount: 500,
  };
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, revision } = await readServer(page);
    const reply = await page.request.post("/api/state/write", {
      headers: { "content-type": "application/json" },
      data: {
        ...state,
        quotes: [...(state.quotes || []), paid, flagged, shortLedger, weighed, ...quiet],
        products: [...(state.products || []), labourless, ...(extraProduct ? [extraProduct] : [])],
        inputs: extraSpool
          ? { ...(state.inputs || {}), filaments: [...(state.inputs?.filaments || []), extraSpool] }
          : state.inputs,
        adWeeks: [...(state.adWeeks || []), week],
        baseRevision: revision,
      },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "writing the seeded book failed: " + reply.status()).toBe(true);
    return { monthKey, filament: spool.name, colour: colour.name, hex: colour.hex };
  }
  throw new Error("could not seed the overview book: the revision kept moving");
}

const text = async (locator) => (await locator.innerText()).trim();

/* "₱2,007.00" as 2007, so a rendered figure can be compared with a getter's. */
const pesos = (label) => Number(String(label).replace(/[^\d.]/g, ""));

/* The point of the section: twelve regions, every one painted from the one
   snapshot, and the shared figures equal to the screens that own them. */
test("twelve regions render, and the shared figures match Orders and the Ads card", async ({ page }) => {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (/favicon/i.test(msg.text())) return;
    /* A 409 is the documented answer to a write that raced the seed (the page is
       open while the book is written behind it, which is why the spec reloads).
       The section itself never writes; any other error still fails the test. */
    if (/409 \(Conflict\)/.test(msg.text())) return;
    errors.push("console: " + msg.text());
  });
  page.on("pageerror", (error) => errors.push("pageerror: " + String(error)));

  const seeded = await seedBook(page);
  await reloadShop(page);
  await expect(page.locator("[data-overview-panel]")).toBeVisible();

  /* The book the page just pulled, read through the same getters the panel read,
     so "the DOM agrees with the module" is measured on the rendered state. */
  const { state: book } = await readServer(page);
  const getterMoney = monthMoneyByKey(book.quotes, () => null, undefined)[seeded.monthKey]?.value || 0;
  const getterAttention = attentionCount(book, { lineColorParts: () => [] });
  const getterAds =
    (adsByMonth(adWeeksNewestFirst(book.adWeeks)).find((bucket) => bucket.month === seeded.monthKey) || {})
      .total || 0;
  expect(getterMoney, "the seed put money in this month").toBeGreaterThan(0);

  /* --- cards: seven, each with a figure, none a placeholder --- */
  const keys = ["money", "profit", "open", "attention", "production", "stock", "ads"];
  await expect(page.locator("[data-overview-card]")).toHaveCount(7);
  const cardValue = {};
  for (const key of keys) {
    const card = page.locator(`[data-overview-card="${key}"]`);
    await expect(card).toBeVisible();
    const value = await text(card.locator("span").nth(1));
    const sub = await text(card.locator("span").nth(2));
    expect(value.length, `${key} must show a figure`).toBeGreaterThan(0);
    expect(value, `${key} must not be a placeholder`).not.toMatch(/undefined|NaN|^\s*$/);
    expect(sub.length, `${key} must explain its figure`).toBeGreaterThan(0);
    expect(sub).not.toMatch(/undefined|NaN/);
    cardValue[key] = value;
  }
  expect(cardValue.money).toMatch(MONEY);
  expect(cardValue.profit).toMatch(MONEY);
  expect(cardValue.ads).toMatch(MONEY);
  expect(pesos(cardValue.money), "the money card is the month bucket getter").toBeCloseTo(getterMoney, 2);
  expect(pesos(cardValue.ads), "the ads card is this month's ad spend").toBeCloseTo(getterAds, 2);
  expect(pesos(cardValue.ads)).toBeGreaterThan(0);
  expect(cardValue.open).toMatch(/^\d+$/);
  const attention = Number(cardValue.attention);
  expect(Number.isInteger(attention), "attention is a count").toBe(true);
  expect(
    attention,
    `the headline is the flagged-order getter (card ${attention}, getter ${getterAttention.orders})`,
  ).toBe(getterAttention.orders);
  /* The seed put work in the other two pools, so the card carries each of them on
     its own line, and neither may be added to the headline. */
  expect(getterAttention.deliveredShort).toBeGreaterThan(0);
  expect(getterAttention.products).toBeGreaterThan(0);
  const attentionSub = page.locator('[data-overview-card="attention"] span').nth(2);
  const subText = await text(attentionSub);
  expect(subText).toMatch(
    new RegExp(`^${getterAttention.orders} orders? missing colour or text`),
  );
  expect(subText).toContain(`${getterAttention.deliveredShort} delivered order`);
  /* The third count is its own line, printed even at zero, and it is the getter's
     number rather than an addition to the headline. */
  const labourLine = page.locator('[data-overview-card="attention"] [data-overview-labour]');
  await expect(labourLine).toBeVisible();
  const labourText = await text(labourLine);
  expect(labourText).toMatch(new RegExp(`^${getterAttention.products} products? `));
  expect(labourText).toContain("no labour cost");
  const fits = await attentionSub.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits, "the attention sub-line is not clipped sideways").toBe(true);

  /* --- panels: four, each with rows, within its stated limit --- */
  const panelText = await text(page.locator("[data-overview-panel]"));
  expect(panelText, "the panel prints no raw placeholder").not.toMatch(/\bNaN\b|\bundefined\b/);

  const months = page.locator("[data-overview-months] tbody tr");
  await expect(months).toHaveCount(6);
  const currentRow = page.locator(`[data-overview-month="${seeded.monthKey}"]`);
  await expect(currentRow).toHaveCount(1);
  await expect(currentRow).toHaveAttribute("data-current", "1");
  expect(await text(currentRow.locator("td").nth(1))).toBe(cardValue.money);
  expect(await text(currentRow.locator("td").nth(4))).toBe(cardValue.ads);
  for (const row of await months.all()) {
    expect(await text(row.locator("td").first())).toMatch(/^[A-Z][a-z]+ \d{4}$/);
  }

  /* --- the six-month chart draws columns, in the box it is given --- */
  const chart = page.locator("[data-overview-chart]");
  await expect(chart).toBeVisible();
  const chartBox = await chart.boundingBox();
  expect(chartBox.width, "the chart has a width to draw in").toBeGreaterThan(200);
  expect(chartBox.height, "the chart has a height of its own").toBeGreaterThan(120);
  const bars = chart.locator("path.recharts-rectangle");
  await expect
    .poll(() => bars.count(), { timeout: 15_000, message: "the chart drew its columns" })
    .toBeGreaterThan(0);
  const barHeights = await bars.evaluateAll((els) =>
    els.map((el) => Number(el.getAttribute("height") || 0)),
  );
  const columns = await bars.count();
  const tallest = Math.max(...barHeights);
  expect(tallest, "a column stands above the axis").toBeGreaterThan(20);
  /* The axis reads month names, the words the table under it prints. */
  await expect(chart.locator(".recharts-cartesian-axis-tick-value").first()).toBeVisible();

  /* --- the filament card names the spool the book leans on, and its colour --- */
  const filament = page.locator("[data-overview-filament-colors]");
  await expect(filament).toBeVisible();
  await expect(page.locator("[data-overview-panel]")).toContainText(
    `Most used colours \u00b7 ${seeded.filament}`,
  );
  const colourRows = filament.locator("[data-overview-filament-color]");
  await expect(colourRows.first()).toContainText(seeded.colour);
  await expect(colourRows.first()).toContainText(/\d[\d,]* g/);
  await expect(colourRows.first()).toContainText(/%/);
  /* The swatch carries the library's own hex, and the share bar has a length. */
  const swatch = colourRows.first().locator("span[aria-hidden='true']").first();
  const swatchRgb = await swatch.evaluate((el) => getComputedStyle(el).backgroundColor);
  const rgb = [1, 3, 5].map((at) => parseInt(seeded.hex.slice(at, at + 2), 16)).join(", ");
  expect(swatchRgb, "the swatch paints the colour's hex").toBe(`rgb(${rgb})`);
  const shareBar = colourRows.first().locator("[data-share-bar]");
  await expect(shareBar).toHaveAttribute("data-share-bar", /^[1-9]/);
  const filamentRow = await text(colourRows.first());
  const shareWidth = Math.round((await shareBar.boundingBox()).width);

  /* The ranking is the getter's, in its order: this spec runs after others in the
     full suite, so which product leads depends on the book rather than the seed. */
  const top = page.locator("[data-overview-top-products] li");
  const ranked = topProductsByMonth(book, seeded.monthKey);
  const topCount = await top.count();
  expect(topCount, "the ranking is capped at five").toBe(ranked.length);
  for (let i = 0; i < ranked.length; i++) {
    const row = top.nth(i);
    await expect(row).toContainText(ranked[i].name);
    expect(await text(row.locator("[data-overview-revenue]"))).toMatch(MONEY);
    expect(await text(row)).toMatch(/\d+ pcs?/);
  }

  const activity = page.locator("[data-overview-activity] li");
  const activityCount = await activity.count();
  expect(activityCount, "twelve dated facts, eight listed").toBe(8);
  await expect(activity.first()).toContainText("Order saved");

  /* --- the same month, read on Orders: the header's Value is the card's figure --- */
  await page.locator('[data-overview-card="money"]').click();
  await expect(page.locator("[data-orders-panel]")).toBeVisible();
  const ordersValue = await text(page.locator('[data-metric="orders-month-value"]'));
  expect(ordersValue, "the Orders header month value equals the Overview card").toBe(cardValue.money);

  /* --- the flagged rows in Orders, and the tab's chip, are the card's count --- */
  const flaggedRows = await page
    .locator("[data-orders-panel] [data-order-issues]")
    .evaluateAll((els) => els.filter((el) => String(el.getAttribute("data-order-issues") || "").trim()).length);
  expect(
    flaggedRows,
    "Orders marks every order the attention card counts",
  ).toBe(getterAttention.orders);
  const chip = await text(page.locator("#tab-orders .tab-notice"));
  expect(chip, "the Orders tab chip shows the count").toBe(String(flaggedRows));
  expect(attention, "the Overview card shows the Orders chip's own count").toBe(flaggedRows);

  /* --- the same month, read on Calculator: the Ads card's spend and sales --- */
  await page.goto("/overview");
  await expect(page.locator('[data-overview-card="ads"]')).toBeVisible();
  const adsCard = await text(page.locator('[data-overview-card="ads"] span').nth(1));
  await page.locator('[data-overview-card="ads"]').click();
  const monthChip = page.locator(`[data-ads-month="${seeded.monthKey}"]`);
  await expect(monthChip).toBeVisible();
  const adsTotal = await text(monthChip.locator("b"));
  expect(adsTotal, "the Calculator's ad spend for the month equals the Overview ads card").toBe(adsCard);
  const share = await text(monthChip.locator("[data-ads-share]"));
  const sales = share.split(" sales")[0].trim();
  expect(sales, "the Calculator's month sales equal the Overview money card").toBe(cardValue.money);

  expect(errors, "no console or page errors while the section renders").toEqual([]);
  console.log(
    "OVERVIEW OBSERVED " +
      JSON.stringify({
        cards: cardValue,
        months: 6,
        topProducts: topCount,
        activity: activityCount,
        ordersMonthValue: ordersValue,
        flaggedRows,
        chip,
        adsTotal,
        adsSales: sales,
        monthKey: seeded.monthKey,
        chart: { columns, tallest, box: { w: Math.round(chartBox.width), h: Math.round(chartBox.height) } },
        filament: {
          heading: `Most used colours · ${seeded.filament}`,
          row: filamentRow,
          swatch: swatchRgb,
          shareBarWidth: shareWidth,
        },
      }),
  );
});

/* Back to the Overview without a full page load: this loop visits nine sections,
   and nine reloads inside one 60 s test paid a cold compile each time. */
async function openOverview(page) {
  if ((await page.locator("body").getAttribute("data-tab")) !== "overview") {
    await page.getByRole("button", { name: "Overview", exact: true }).first().click();
  }
  await expect(page.locator("[data-overview-card]").first()).toBeVisible();
}

test("every card and panel link opens the section that owns the figure", async ({ page }) => {
  const cards = {
    money: "orders",
    profit: "orders",
    open: "orders",
    attention: "orders",
    production: "production",
    stock: "inventory",
    ads: "calculator",
  };
  for (const [key, tab] of Object.entries(cards)) {
    await openOverview(page);
    await page.locator(`[data-overview-card="${key}"]`).click();
    await expect(page.locator("body"), `${key} opens ${tab}`).toHaveAttribute("data-tab", tab);
  }
  const links = [
    ["Open Orders", "orders"],
    ["Products", "products"],
  ];
  for (const [label, tab] of links) {
    await openOverview(page);
    await page
      .locator("[data-overview-panel]")
      .getByRole("button", { name: label, exact: true })
      .click();
    await expect(page.locator("body"), `"${label}" opens ${tab}`).toHaveAttribute("data-tab", tab);
  }
});
