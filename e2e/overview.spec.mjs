/* Overview: the shop's landing section.

   What the unit tests can see: the getters, the month buckets and the formatter.
   What they cannot see: that `/` lands here, that the React panel mounts from the
   blob's snapshot, that the figures it paints come from a record the server holds,
   and that a card press really moves the shop to the section that owns the figure.

   The committed catalogue is left alone. The spec seeds one book: a weighed
   order in five months, a flagged order, a delivered-short order, a labourless
   product and an ad week. Assertions compare the panel with itself where the
   book might hold more (the card and the current month row must agree); nothing
   here re-implements the shop's arithmetic, which
   `tests/overview-metrics.test.mjs` owns.

   Run it on a throwaway copy, never on :3999 or the live shop:
     npm run e2e -- 4010 overview
   Red looks like: `/` still opening Products, an empty `[data-overview-panel]`, a
   card with no figure, a raw number where a peso belongs, a month strip without
   six named rows, the seeded order missing from the activity, a chart box with no
   columns in it or a column for a month that holds no money, a cost and a profit
   whose bands do not fill the column, a filament card with no spool or colour, or
   a press that leaves `data-tab` where it was (the bridge or the shell wiring).
*/

import { test, expect, reloadShop } from "./fixtures.mjs";
import { manilaToday } from "../lib/public-order.mjs";
import {
  attentionCount,
  filamentColors,
  recentActivity,
  recentOrders,
  shiftMonthKey,
  topProductsInMonths,
} from "../lib/overview-metrics.mjs";
import { materialRequirementsFor, monthMoneyByKey } from "../lib/shop-model.mjs";
import { adsByMonth, adWeeksNewestFirst } from "../lib/domain-ads.mjs";
import { money } from "../lib/dom.mjs";

const MONEY = /^₱\d{1,3}(,\d{3})*\.\d{2}$/;

const readServer = async (page) => {
  const reply = await page.request.get("/api/state");
  return reply.json();
};

const uniqueName = (word) =>
  `E${word} ` + Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");

/* One saved quote, paid today, so it lands in the current month's bucket. No
   product and no colour: the card only needs the line's own title and amount. The
   save stamp is passed in: a book written in one tick would give every quote the
   same millisecond, and the recent list's order would then rest on the id
   tie-break instead of on "newest save first". */
function seededQuote(id, buyer, today, savedAt) {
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
    savedAt,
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
  /* One distinct stamp per save. Today's quotes step up one minute, so the paid
     order is the newest save and leads the recent list; the earlier months keep a
     stamp inside their own month, so they cannot crowd today's six. */
  const saveAt = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  /* The filament card names the spool the book leans on and its three heaviest
     colours, so the book gains a spool of three colours and one part that takes
     20 g of it. Made here rather than read from the copy: the card ranks three
     colours only when three exist, and a catalogue spool may hold one. The
     product copies the first one's shape, because a product record has many
     fields the card never reads. */
  const { state: catalogue } = await readServer(page);
  const template = (catalogue.products || [])[0];
  expect(template, "the copy has a product whose shape the weighed product can copy").toBeTruthy();
  const spool = {
    id: "fil" + stamp,
    name: "Weighed spool " + stamp,
    netGrams: 1000,
    spoolPrice: 500,
    colors: [
      { id: "col" + stamp + "a", name: "Grey", hex: "#808080", inStock: true },
      { id: "col" + stamp + "b", name: "Ink", hex: "#101010", inStock: true },
      { id: "col" + stamp + "c", name: "Chalk", hex: "#f5f5f5", inStock: true },
    ],
  };
  const requirement = {
    id: "m" + stamp,
    grams: 20,
    label: "Body",
    materialId: spool.id,
    measurementBasis: "per_unit",
  };
  const product = {
    ...template,
    id: "p" + stamp,
    name: "Weighed part " + stamp,
    parts: [],
    materialRequirements: [requirement],
  };
  /* Ten, six and two pieces of 20 g: 200 g, 120 g and 40 g, so the card has three
     ranked colours whose grams differ and no thousands separator gets involved. */
  const weighedBase = seededQuote("qw" + stamp, uniqueName("Weighed"), today, saveAt(5));
  const weighed = {
    ...weighedBase,
    lines: spool.colors.map((color, index) => ({
      ...weighedBase.lines[0],
      id: weighedBase.id + "-l" + index,
      productId: product.id,
      name: product.name,
      qty: [10, 6, 2][index],
      colors: [{ part: requirement.id, colorId: color.id, name: color.name, hex: color.hex }],
      printTexts: [],
    })),
  };
  /* Money in four of the other five months, so the chart has a column per month
     and a stack with a cost and a profit in it. Each earlier month repeats the
     weighed order at half the pieces and its own price: the three colours keep
     their proportions, so the filament ranking does not move, and the money
     differs per month, so the columns differ in height. The 15th is a day every
     month has. */
  const earlierMonths = [-5, -4, -2, -1].map((back, index) => {
    const day = shiftMonthKey(monthKey, back) + "-15";
    const base = seededQuote("qm" + stamp + index, uniqueName("Earlier"), day, day + "T09:00:00.000Z");
    /* One month is priced near its cost, so its column is mostly the cost band.
       At the other prices the cost is about 4% of the money, and a stack drawn
       the wrong way round would still sit inside the tolerance. */
    const price = [1000, 60, 1600, 400][index];
    return {
      ...weighed,
      id: "qm" + stamp + index,
      buyer: base.buyer,
      date: day,
      deliveryDate: day,
      statusDates: { payment: { "DP paid": day } },
      savedAt: base.savedAt,
      lines: weighed.lines.map((line, at) => ({
        ...line,
        id: "qm" + stamp + index + "-l" + at,
        qty: [5, 3, 1][at],
        unitPrice: price,
      })),
    };
  });
  const paid = seededQuote("qp" + stamp, buyer, today, saveAt(2));
  const flagged = {
    ...seededQuote("qf" + stamp, uniqueName("Flagged"), today, saveAt(3)),
    payStatus: "Pending",
    statusDates: {},
    lines: [],
  };
  /* Delivered while the ledger is short: open work the chip does not count, and
     the pool the card must name beside its headline. */
  const shortLedger = {
    ...seededQuote("qs" + stamp, uniqueName("Delivered"), today, saveAt(4)),
    deliveryStatus: "Delivered",
    payStatus: "Pending",
    statusDates: {},
  };
  /* A new product priced as if labour were free, so the third clause has work.
     A new record, not an edit: an existing product's labour can be re-imposed
     from its saved rate set when the page normalizes the book. */
  const labourless = { id: "p-free" + stamp, name: "No labour " + stamp, laborCost: 0 };
  const quiet = Array.from({ length: 7 }, (_, index) => {
    const base = seededQuote("qx" + stamp + index, uniqueName("Filler"), today, saveAt(20 + index));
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
        quotes: [
          ...(state.quotes || []),
          paid,
          flagged,
          shortLedger,
          weighed,
          ...earlierMonths,
          ...quiet,
        ],
        products: [...(state.products || []), labourless, product],
        inputs: { ...(state.inputs || {}), filaments: [...(state.inputs?.filaments || []), spool] },
        adWeeks: [...(state.adWeeks || []), week],
        baseRevision: revision,
      },
    });
    if (reply.status() === 409) continue;
    expect(reply.ok(), "writing the seeded book failed: " + reply.status()).toBe(true);
    return {
      monthKey,
      filament: spool.name,
      /* The weighed order's grams, plus half as many again for each earlier
         month that repeats it. */
      colours: spool.colors.map((color, index) => ({
        name: color.name,
        hex: color.hex,
        grams: [200, 120, 40][index] + ([200, 120, 40][index] / 2) * earlierMonths.length,
      })),
    };
  }
  throw new Error("could not seed the overview book: the revision kept moving");
}

const text = async (locator) => (await locator.innerText()).trim();

/* "₱2,007.00" as 2007, so a rendered figure can be compared with a getter's. */
const pesos = (label) => Number(String(label).replace(/[^\d.]/g, ""));

/* The shop's records, as one string, for "the press changed no business data".

   `tab` is left out on purpose. The shell stores the open section in the same
   row (`setTab` → `commit`), so a press really does write — what it must never
   write is a quote, product, bill, ad week or stock movement. Sorted by id so
   the comparison is about content, not the order the merge happened to leave. */
async function recordFingerprint(page) {
  const { state } = await readServer(page);
  const byId = (list) =>
    [...(list || [])].sort((a, b) => String(a?.id || "").localeCompare(String(b?.id || "")));
  return JSON.stringify({
    quotes: byId(state.quotes),
    products: byId(state.products),
    invoices: byId(state.invoices),
    adWeeks: byId(state.adWeeks),
  });
}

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
  await expect(page.locator("body"), "a fresh page lands on Overview").toHaveAttribute(
    "data-tab",
    "overview",
  );
  /* The landing is a route, not only a panel: `/` redirects to `/overview`, so a
     reload or a shared link opens the same section. `data-tab` alone would still
     read "overview" if the shell painted the section while the address bar said
     `/`, which is the case a bookmark would break on. */
  expect(
    new URL(page.url()).pathname,
    "the root redirect lands the address bar on /overview",
  ).toBe("/overview");

  /* The book the page just pulled, read through the same getters the panel read,
     so "the DOM agrees with the module" is measured on the rendered state. */
  const { state: book } = await readServer(page);
  const moneyBook = monthMoneyByKey(book.quotes, () => null, undefined);
  const getterMoney = moneyBook[seeded.monthKey]?.value || 0;
  /* The app's own requirement reader, built from the same book: a stub that says
     "no colourable parts" answers a different question, and it counted one order
     fewer than the panel because that order has a colourable part unpicked. */
  const requirements = new Map(
    (book.products || []).map((product) => [product.id, materialRequirementsFor(product)]),
  );
  const partsOf = (line) =>
    (requirements.get(line.productId) || []).map((req) => ({
      key: req.id,
      label: req.label,
      materialId: req.materialId,
    }));
  const getterAttention = attentionCount(book, { lineColorParts: partsOf });
  const getterAds =
    (adsByMonth(adWeeksNewestFirst(book.adWeeks)).find((bucket) => bucket.month === seeded.monthKey) || {})
      .total || 0;
  expect(getterMoney, "the seed put money in this month").toBeGreaterThan(0);

  /* --- cards: seven, each named and carrying a figure, none a placeholder --- */
  const labels = {
    money: "Money in",
    profit: "Profit",
    open: "Open orders",
    attention: "Needs attention",
    production: "Production",
    stock: "Stock",
    ads: "Ads",
  };
  await expect(page.locator("[data-overview-card]")).toHaveCount(7);
  const cardValue = {};
  for (const [key, label] of Object.entries(labels)) {
    const card = page.locator(`[data-overview-card="${key}"]`);
    await expect(card).toBeVisible();
    await expect(card, `${key} names its figure`).toContainText(label);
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

  /* --- panels: each is named and carries rows, not a placeholder --- */
  const panelText = await text(page.locator("[data-overview-panel]"));
  expect(panelText, "the panel prints no raw placeholder").not.toMatch(/\bNaN\b|\bundefined\b/);

  /* The four panel headings, by the words on screen. A section can hold every
     row its list needs and still be the wrong panel (a copy whose heading moved
     to a figure, or two sections sharing one title), so each is asserted by name
     and by the panel it sits in. Top products is no longer a panel of its own: it
     is the Last 6 months card's second reading, under the tabs, and is opened
     further down. */
  const panelHeads = await page
    .locator("[data-overview-panel] h3")
    /* `textContent`, not `innerText`: the heading carries a CSS `uppercase`
       transform, and `innerText` would hand back the transformed words. The rule
       under test is which panel is drawn, not which case the sheet asks for. */
    .evaluateAll((nodes) => nodes.map((node) => String(node.textContent || "").trim()));
  expect(panelHeads.length, "the panel names each of its sections").toBe(4);
  for (const [index, prefix] of [
    "Last 6 months",
    "Most used colours",
    "Recent orders",
    "Recent activity",
  ].entries()) {
    expect(panelHeads[index], `panel ${index + 1} is "${prefix}"`).toContain(prefix);
  }

  const months = page.locator("[data-overview-months] tbody tr");
  await expect(months).toHaveCount(6);
  /* Oldest first: the run opens six months back and closes on the month the shop
     is in, so the last row is the current month. The chart draws the same array, so
     its axis runs left to right in time order with the current month rightmost. */
  const monthKeys = await months.evaluateAll((nodes) =>
    nodes.map((node) => String(node.getAttribute("data-overview-month") || "")),
  );
  expect(monthKeys[monthKeys.length - 1], "the table closes with the current month").toBe(
    seeded.monthKey,
  );
  for (let i = 1; i < monthKeys.length; i += 1) {
    expect(monthKeys[i], `row ${i + 1} is the month after row ${i}`).toBe(
      shiftMonthKey(monthKeys[i - 1], 1),
    );
  }
  const currentRow = page.locator(`[data-overview-month="${seeded.monthKey}"]`);
  await expect(currentRow).toHaveCount(1);
  await expect(currentRow).toHaveAttribute("data-current", "1");
  expect(await text(currentRow.locator("td").nth(1))).toBe(cardValue.money);
  expect(await text(currentRow.locator("td").nth(4))).toBe(cardValue.ads);
  for (const row of await months.all()) {
    expect(await text(row.locator("td").first())).toMatch(/^[A-Z][a-z]+ \d{4}$/);
  }

  /* --- the six newest saves, read through the panel's own getter --- */
  const recentList = page.locator("[data-overview-recent-orders]");
  await expect(recentList).toBeVisible();
  const expectedRecent = recentOrders(book);
  expect(expectedRecent.length, "the seed saved more than one order").toBeGreaterThan(1);
  /* Every seeded save carries its own stamp, so the order below is the stamps'
     work, and the list has to lead with the newest save in the book. A shared
     stamp would hand the order back to the id tie-break without saying so. */
  const saves = (book.quotes || []).map((q) => String((q && q.savedAt) || "")).filter(Boolean);
  expect(new Set(saves).size, "every save in the book holds its own stamp").toBe(saves.length);
  const newest = (book.quotes || [])
    .filter((q) => q && q.savedAt)
    .reduce((a, b) => (String(a.savedAt) > String(b.savedAt) ? a : b));
  expect(expectedRecent[0].buyer, "the list leads with the newest save").toBe(
    String(newest.buyer || "").trim() || "No buyer",
  );
  await expect(page.locator("[data-overview-recent-order]")).toHaveCount(expectedRecent.length);
  for (let i = 0; i < expectedRecent.length; i += 1) {
    const row = page.locator("[data-overview-recent-order]").nth(i);
    const rowText = await text(row);
    expect(rowText, `row ${i} names the order`).toContain(expectedRecent[i].number);
    expect(rowText, `row ${i} names the buyer`).toContain(expectedRecent[i].buyer);
    expect(rowText, `row ${i} prints the stored status`).toContain(expectedRecent[i].status);
    /* The total is read from its own cell and compared as money, not as digits.
       `pesos()` strips every digit in the cell, so a raw total (240.00132026 was
       one) and a day printed beside the figure both read as another number. The
       cell has to hold the same words the getter's money label holds.

       A miss must name the stray digits and not print two numbers: a cell that
       holds one figure plus another element's words reads as one odd number
       ("₱112.0012"), and only the cell's own shape and its neighbours say which
       part is the stranger. The detail is read only when the words differ, so a
       green run pays nothing for it. */
    const totalCell = row.locator("[data-overview-recent-total]");
    const totalText = await text(totalCell);
    const wants = money(expectedRecent[i].total);
    if (totalText !== wants) {
      const shape = await totalCell.evaluate((el) => ({
        children: el.children.length,
        html: el.innerHTML,
        cellText: (el.textContent || "").replace(/\s+/g, " ").trim(),
        childrenHtml: Array.from(el.children).map((kid) => kid.outerHTML),
      }));
      const neighbours = await row.evaluate((tr) =>
        Array.from(tr.querySelectorAll("td")).map((td) => (td.textContent || "").replace(/\s+/g, " ").trim()),
      );
      expect(
        totalText,
        `row ${i} total cell reads ${JSON.stringify(totalText)} and must read ${JSON.stringify(wants)}; `
          + `its textContent is ${JSON.stringify(shape.cellText)}, it holds ${shape.children} child element(s) `
          + `${JSON.stringify(shape.childrenHtml)}, its html is ${JSON.stringify(shape.html)}; `
          + `the record's raw total is ${expectedRecent[i].total}; `
          + `the row's cells read ${JSON.stringify(neighbours)}`,
      ).toBe(wants);
    }
  }

  /* --- the six-month chart draws a column for every month that holds money --- */
  const chart = page.locator("[data-overview-chart]");
  await expect(chart).toBeVisible();
  const chartBox = await chart.boundingBox();
  expect(chartBox.width, "the chart has a width to draw in").toBeGreaterThan(200);
  expect(chartBox.height, "the chart has a height of its own").toBeGreaterThan(120);

  /* The six rows the table prints, read from the table itself: the chart and the
     table paint the same snapshot, so the table's own figures are the ones the
     stack must split. A month with no money is a zero row, and the chart must
     leave it empty rather than draw a column of nothing. */
  const monthRows = page.locator("[data-overview-month]");
  await expect(monthRows).toHaveCount(6);
  const tableRows = [];
  for (const row of await monthRows.all()) {
    const cells = await row.locator("td").allInnerTexts();
    tableRows.push({
      key: await row.getAttribute("data-overview-month"),
      label: cells[0].trim(),
      money: pesos(cells[1]),
      cost: pesos(cells[2]),
      profit: pesos(cells[3]),
    });
  }
  const withMoney = tableRows.filter((row) => row.money > 0);
  expect(
    withMoney.length,
    "the seed put money in several of the six months",
  ).toBeGreaterThanOrEqual(4);
  for (const row of withMoney) {
    /* The table prints each figure to the cent, so the two can miss the money by a
       cent: cost is the getter's fraction, rounded for the page. */
    expect(
      Math.abs(row.cost + row.profit - row.money),
      `${row.key} splits its money into cost and profit`,
    ).toBeLessThanOrEqual(0.02);
    expect(row.cost, `${row.key} has a cost to stack`).toBeGreaterThan(0);
  }
  /* At least one month must be mostly cost, or a stack drawn the wrong way round
     hides inside the 2% tolerance: the seed prices one month near its cost. */
  const costShares = withMoney.map((row) => row.cost / row.money);
  expect(
    Math.max(...costShares),
    "a month whose cost is a large share of its money",
  ).toBeGreaterThan(0.4);

  /* The drawn columns, measured out of the page. A column is a box whose height
     is the month's share of the tallest, with a cost band and a profit band. */
  const measured = [];
  for (const row of tableRows) {
    const bar = page.locator(`[data-overview-bar="${row.key}"]`);
    await expect(bar, `${row.key} has a column`).toHaveCount(1);
    /* The pixels ride under their own names. `cost`, `profit` and `money` stay the
       table's pesos: this block compares a drawn share with a printed one, and a
       height that overwrote the money would compare pixels with pesos. */
    const px = await bar.evaluate((el) => {
      const height = (node) => (node ? node.getBoundingClientRect().height : 0);
      return {
        columnPx: height(el.querySelector("[data-overview-bar-column]")),
        costPx: height(el.querySelector("[data-overview-bar-cost]")),
        profitPx: height(el.querySelector("[data-overview-bar-profit]")),
      };
    });
    measured.push({ ...row, ...px });
  }
  const columns = measured.filter((row) => row.columnPx > 0);
  expect(
    columns.length,
    "one column per month with money, and none for an empty month",
  ).toBe(withMoney.length);
  for (const column of columns) {
    /* The two bands fill the column, and the cost's share of it is the table's own
       cost/money, so the stack cannot be drawn the wrong way round. */
    expect(
      Math.abs(column.costPx + column.profitPx - column.columnPx),
      `${column.key} splits its column into cost and profit`,
    ).toBeLessThanOrEqual(1);
    /* Heights are percentages of a percentage, so a browser rounds them by a
       fraction of a pixel; the drawn share still has to be the table's share. */
    const drawn = column.costPx / column.columnPx;
    const printed = column.cost / column.money;
    expect(
      Math.abs(drawn - printed),
      `${column.key} draws its cost as ${(drawn * 100).toFixed(1)}% of the column, and the table prints ${(printed * 100).toFixed(1)}% of its money`,
    ).toBeLessThan(0.02);
  }
  /* The tallest column is the month with the most money. */
  const tallest = columns.reduce((a, b) => (a.columnPx > b.columnPx ? a : b));
  const richest = withMoney.reduce((a, b) => (a.money > b.money ? a : b));
  expect(tallest.key, "the tallest column is the richest month").toBe(richest.key);
  expect(tallest.columnPx, "a column stands above the axis").toBeGreaterThan(20);
  /* The labels read the table's month names, shortened, in the table's order. */
  expect(
    await chart.locator("[data-overview-bar] > span").allInnerTexts(),
    "the labels are the table's months, shortened",
  ).toEqual(tableRows.map((row) => row.label.split(" ")[0].slice(0, 3)));

  /* --- the filament card names the top spool and its three heaviest colours --- */
  const filament = page.locator("[data-overview-filament-colors]");
  await expect(filament).toBeVisible();
  /* The ranking, read through the app's own requirement reader so the rows are
     compared with the getter rather than with a second opinion written here. */
  const topSpool = filamentColors(book, {
    lineColorParts: partsOf,
    findProduct: (id) => (book.products || []).find((candidate) => candidate.id === id) || null,
  });
  expect(topSpool, "the book weighs a coloured spool").toBeTruthy();
  expect(topSpool.name, "the seeded spool is the one the book leans on").toBe(seeded.filament);
  await expect(page.locator("[data-overview-panel]")).toContainText(
    `Most used colours \u00b7 ${topSpool.name}`,
  );
  expect(topSpool.colors.length, "the card ranks three colours").toBe(3);
  expect(
    topSpool.colors.map((colour) => colour.name),
    "the seed's three colours rank by their grams",
  ).toEqual(seeded.colours.map((colour) => colour.name));
  /* Every colour is listed, and the legend fills the card under the pie then
     scrolls if the rows do not fit (owner, 2026-12-14). An earlier version folded
     the tail into "N other colours", which hid what the card exists to show, so
     the rows are compared with the getter's whole list — not a capped slice. */
  const listed = topSpool.colors;
  const colourRows = filament.locator("[data-overview-filament-color]");
  await expect(colourRows).toHaveCount(listed.length);
  for (let i = 0; i < listed.length; i += 1) {
    const row = colourRows.nth(i);
    const colour = listed[i];
    const label = `row ${i + 1} (${colour.name})`;
    await expect(row, `${label} names its colour`).toContainText(colour.name);
    /* The grams are the getter's, to the gram, and the share follows them. */
    await expect(row, `${label} prints its grams`).toContainText(
      `${Math.round(colour.grams)} g`,
    );
    await expect(row, `${label} prints a share`).toContainText(/%/);
    /* Looked up by name, not by index: the legend's order is the getter's, and the
       seed's own list is only the same length by coincidence of the fixture. */
    expect(Math.round(colour.grams), `${label} weighs what the seed put in`).toBe(
      seeded.colours.find((entry) => entry.name === colour.name)?.grams,
    );
    /* The swatch paints the library's own hex. */
    const swatchRgb = await row
      .locator("span[aria-hidden='true']")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const rgb = [1, 3, 5].map((at) => parseInt(colour.hex.slice(at, at + 2), 16)).join(", ");
    expect(swatchRgb, `${label} paints the colour's hex`).toBe(`rgb(${rgb})`);
  }
  /* Months owns the row height; colours matches it and the legend scrolls inside
     that height. When it scrolls, gram/% stays clear of the scrollbar track. */
  const pairHeights = await page.evaluate(() => {
    const months = document.querySelector("[data-overview-months-card]");
    const colours = document.querySelector("[data-overview-colours-card]");
    const legend = document.querySelector("[data-overview-pie-legend]");
    const metric = legend
      ? [...legend.querySelectorAll("li span")].find((span) => /%/.test(span.textContent || ""))
      : null;
    const metricRight = metric ? metric.getBoundingClientRect().right : null;
    const box = legend?.getBoundingClientRect();
    return {
      monthsH: months ? months.getBoundingClientRect().height : 0,
      coloursH: colours ? colours.getBoundingClientRect().height : 0,
      clientHeight: legend?.clientHeight ?? 0,
      scrollHeight: legend?.scrollHeight ?? 0,
      metricRight,
      contentRight: box ? box.left + (legend?.clientWidth ?? 0) : 0,
    };
  });
  expect(
    Math.abs(pairHeights.coloursH - pairHeights.monthsH),
    "colours matches the months card height, not its own unwrapped legend",
  ).toBeLessThan(1);
  expect(
    pairHeights.clientHeight,
    "the legend uses the space under the pie, not a five-row 8.75rem cap",
  ).toBeGreaterThan(140);
  if (pairHeights.scrollHeight > pairHeights.clientHeight + 1) {
    expect(
      pairHeights.metricRight,
      "a visible scrollbar must not clip the gram/% figures",
    ).toBeLessThanOrEqual(pairHeights.contentRight + 0.5);
  }
  /* The pie is one CSS circle whose wedges are the colours' own hexes, and the
     legend weighs the whole spool: a pie of three named colours out of fifteen
     would leave most of the circle with no owner, so the card must show the whole
     thing. Measured, not photographed: the gradient's stops are read off the
     element and compared with the getter's own hexes. */
  const pie = page.locator("[data-overview-pie]");
  await expect(pie).toBeVisible();
  const pieBox = await pie.boundingBox();
  expect(Math.round(pieBox.width), "the pie is a circle, not a sliver").toBe(
    Math.round(pieBox.height),
  );
  expect(pieBox.width, "the pie has a size of its own").toBeGreaterThan(80);
  const gradient = await pie.evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(gradient, "the circle is one gradient").toContain("conic-gradient");
  /* One wedge per colour, and every one of them in its own hex. */
  const pieWedges = (gradient.match(/rgb\(|oklch\(/g) || []).length;
  for (const colour of listed) {
    const rgb = [1, 3, 5].map((at) => parseInt(colour.hex.slice(at, at + 2), 16));
    expect(
      gradient,
      `${colour.name} owns a wedge in its own hex`,
    ).toContain(`rgb(${rgb.join(", ")})`);
  }
  expect(pieWedges, "one wedge per listed colour").toBeGreaterThanOrEqual(listed.length);
  const legendRows = await colourRows.count();
  expect(legendRows, "one legend row per colour, none folded").toBe(listed.length);
  const filamentRow = await text(colourRows.first());
  const firstSwatch = await colourRows
    .first()
    .locator("span[aria-hidden='true']")
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);

  /* --- the ranking is the card's second reading, for one month at a time --- */
  /* Revenue leads: the card opens on the figures, and the ranking waits for its
     press. The month chips then answer for the month pressed, so a season's total
     can never be read as one month's work. */
  await expect(page.locator('[data-overview-tab="revenue"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-overview-tab="products"]').click();
  await expect(page.locator('[data-overview-tab="products"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-overview-tabpanel=\"products\"]")).toBeVisible();
  await expect(page.locator("[data-overview-product-month]")).toHaveCount(6);

  /* The chip for the seeded month, pressed: the ranking below it is that month's
     own lines, so it is compared with the getter handed that one month. */
  await page.locator(`[data-overview-product-month="${seeded.monthKey}"]`).click();
  await expect(
    page.locator(`[data-overview-product-month="${seeded.monthKey}"]`),
  ).toHaveAttribute("aria-pressed", "true");
  const ranked = topProductsInMonths(book, [seeded.monthKey]);
  const top = page.locator("[data-overview-top-products] li");
  const topCount = await top.count();
  expect(topCount, "the ranking is capped at five").toBe(ranked.length);
  /* The panel and the getter agreeing on nothing is not a ranking. The seed put
     revenue in this month, so at least one named product has to be listed: a
     month bucket that stopped matching would empty both sides and the equality
     above would still pass. */
  expect(topCount, "the month has a ranked product").toBeGreaterThan(0);
  const topRow = await text(top.first());
  expect(ranked[0].name.trim().length, "the getter names a product").toBeGreaterThan(0);
  expect(topRow, "the first row names the getter's product").toContain(ranked[0].name);
  expect(topRow, "a product name, not only a figure").toMatch(/[A-Za-z]/);
  for (let i = 0; i < ranked.length; i++) {
    const row = top.nth(i);
    await expect(row).toContainText(ranked[i].name);
    /* No money on a ranking row: the Revenue reading owns the figures, and the
       card ranks the work. The share still prints, so a row is not bare. */
    await expect(row.locator("[data-overview-revenue]")).toHaveCount(0);
    expect(await text(row), `row ${i} prints no money`).not.toMatch(MONEY);
    expect(await text(row)).toMatch(/\d+ pcs?/);
    expect(await text(row)).toMatch(/\d+\.\d%/);
    await expect(row.locator("[data-share-bar]")).toHaveCount(1);
  }

  /* A month with nothing in it says so, rather than showing the last month that
     had money: the pressed chip and the rows must answer for the same month. */
  const emptyRow = tableRows.find((row) => row.money === 0);
  const emptyMonth = emptyRow && emptyRow.key;
  if (emptyMonth) {
    await page.locator(`[data-overview-product-month="${emptyMonth}"]`).click();
    await expect(page.locator("[data-overview-top-products]")).toHaveCount(0);
    await expect(page.locator("[data-overview-top-products-empty]")).toContainText("nothing to rank");
    await page.locator(`[data-overview-product-month="${seeded.monthKey}"]`).click();
  }

  /* Back to the reading that owns the figures, so the press below leaves the card
     on Revenue the way a reader would find it. */
  await page.locator('[data-overview-tab="revenue"]').click();
  await expect(page.locator("[data-overview-months]")).toBeVisible();

  const activity = page.locator("[data-overview-activity] li");
  const activityCount = await activity.count();
  const getterActivity = recentActivity(book).slice(0, 8);
  expect(activityCount, "the list is capped at eight").toBe(getterActivity.length);
  for (let i = 0; i < getterActivity.length; i++) {
    await expect(activity.nth(i), `activity row ${i} is the getter's`).toContainText(getterActivity[i].title);
    await expect(activity.nth(i)).toContainText(getterActivity[i].detail);
  }

  /* --- the same month, read on Orders: the header's Value is the card's figure --- */
  await page.locator('[data-overview-card="money"]').click();
  await expect(page.locator("[data-orders-panel]")).toBeVisible();
  /* Orders keeps the month last looked at, and a page that painted the book it
     had before this seed remembers that book's month. Pick the seeded month, or
     this compares two different months and calls the difference a bug. */
  await page
    .locator('[data-orders-panel] [aria-label="Month by DP paid"]')
    .selectOption(seeded.monthKey);
  await expect(
    page.locator('[data-metric="orders-month-value"]'),
    "the Orders header month value equals the Overview card",
  ).toHaveText(cardValue.money);
  const ordersValue = await text(page.locator('[data-metric="orders-month-value"]'));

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
        chart: {
          columns: columns.length,
          monthsWithMoney: withMoney.length,
          tallest: Math.round(tallest.columnPx),
          biggestCostShare: Number(Math.max(...costShares).toFixed(3)),
          box: { w: Math.round(chartBox.width), h: Math.round(chartBox.height) },
        },
        filament: {
          heading: `Most used colours · ${seeded.filament}`,
          row: filamentRow,
          swatch: firstSwatch,
          pie: { w: Math.round(pieBox.width), h: Math.round(pieBox.height), wedges: pieWedges },
          legendRows,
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
    /* "Open Orders" sits on the Recent orders panel, drawn from `SectionLink`,
       and it opens Orders. One press proves the bridge. */
    ["Open Orders", "orders"],
    /* "Products" moved into the ranking reading, because that is the panel whose
       work it opens: the card's head is the tab switch now, so a reader has to
       be looking at the ranking for the doorway to be on screen. */
    ["Products", "products"],
  ];
  for (const [label, tab] of links) {
    await openOverview(page);
    if (label === "Products") {
      await page.locator('[data-overview-tab="products"]').click();
      await expect(page.locator("[data-overview-top-products]")).toBeVisible();
    }
    await page
      .locator("[data-overview-panel]")
      .getByRole("button", { name: label, exact: true })
      .first()
      .click();
    await expect(page.locator("body"), `"${label}" opens ${tab}`).toHaveAttribute("data-tab", tab);
  }
});

/* A press on a recent order's row is the section's one gesture that is not a
   card: it must land the shop on the Orders table that row came from, and it must
   not edit the order it named.

   Neither half is free. The row is a `<button>` carrying the record's number, so a
   handler that opened nothing would look identical to a working one until a
   keyboard user pressed it, and the section is read-only by design — a row that
   opened its buyer's order for editing would be a bug the figures cannot show.
   The book is fingerprinted before and after, and the comparison deliberately
   ignores `tab`: the shell stores the open section in the same row, so a press
   really does write that one field. */
test("a recent order's row opens Orders and edits nothing", async ({ page }) => {
  await openOverview(page);
  const rows = page.locator("[data-overview-recent-order]");
  const count = await rows.count();
  expect(count, "the book has a saved order to open").toBeGreaterThan(0);

  /* The first row is the newest save, and its own words name the record. */
  const row = rows.first();
  const number = await row.getAttribute("data-overview-recent-order");
  expect(number, "the row is named by its quote number").toMatch(/^KM\d{5}$/);

  /* Let any boot-time push (a normalization made when the copy was adopted)
     finish first: the claim is that the *press* writes no records, so the book is
     read once the page is quiet, not while it is still publishing itself. */
  const settle = () =>
    expect
      .poll(() => page.evaluate(() => window.KM.sync.dirty().flag), { timeout: 20_000 })
      .toBe(false);
  await settle();
  const before = await recordFingerprint(page);

  await row.click();
  await expect(page.locator("body"), "the row opens Orders").toHaveAttribute("data-tab", "orders");
  expect(
    new URL(page.url()).pathname,
    "the address bar follows the press to the section's own path",
  ).toBe("/orders");
  await expect(page.locator("[data-orders-panel]")).toBeVisible();
  /* The row named a record this book really holds: a row that opened the right
     section but a different book would still pass the tab assertion. Read from
     the record set, not the table, because a completed order is hidden until
     "Show completed" is pressed and this spec must not depend on that filter. */
  const held = await page.evaluate((label) => {
    const records = window.KM.orders.records().filter((q) => q && q.id);
    return records.filter((q) => String(q.number || "") === label).length;
  }, number);
  expect(held, `the book holds the record the row named (${number})`).toBe(1);

  /* The press stores the open section, so a write does follow it; that write must
     carry the book it found. Reading after it lands is what makes the comparison
     about the press rather than about a request still on the wire. */
  await settle();
  const after = await recordFingerprint(page);
  expect(after, "opening Orders from a row wrote no order, product, bill or ad week").toBe(before);
});
