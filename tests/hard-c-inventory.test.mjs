import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  normalizeInventory,
} from "../lib/shop-model.mjs";
import { receiveMovement, adjustMovement, evaluateGramsSum } from "../lib/domain-inventory.mjs";
import { buildInventoryView } from "../lib/view-inventory.mjs";
import { createUi } from "../lib/presentation-state.mjs";
import {
  DEFAULT_INVENTORY_VIEW,
  inventoryViewFromPathname,
  isInventoryView,
  pathForInventory,
} from "../lib/section-path.mjs";

const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
const read = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");

function cutFunction(source, name) {
  const at = source.indexOf("function " + name + "(");
  assert.ok(at >= 0, "blob has no function " + name);
  const open = source.indexOf("{", source.indexOf(")", at));
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(at, i + 1);
    }
  }
  throw new Error("unbalanced braces in " + name);
}

/* ---------- blob wiring (static pins) ---------- */

test("blob: Inventory is a tab with a React-only panel and its host", () => {
  assert.match(blob, /\{ id: "inventory",\s+label: "Inventory",\s+panel: "panel-inventory" \}/);
  const materials = blob.indexOf('{ id: "materials"');
  const inventory = blob.indexOf('{ id: "inventory"');
  const calculator = blob.indexOf('{ id: "calculator"');
  assert.ok(materials < inventory && inventory < calculator, "Inventory sits right after Materials");
  assert.match(blob, /<section class="tabpanel" id="panel-inventory"[^>]*hidden>\s*<div id="inventoryReactHost"><\/div>/);
  assert.match(blob, /body\[data-tab="inventory"\] \.sticky-result\{display:none !important\}/);
  assert.doesNotMatch(
    blob.slice(blob.indexOf('id="panel-inventory"'), blob.indexOf("<!-- ============ PRODUCTS")),
    /<table|<input/,
    "no vanilla surface under the inventory panel",
  );
});

test("blob: the snapshot is built on entry and from render while Inventory is open", () => {
  assert.match(blob, /var shopViews = \{[^}]*inventory: null/);
  assert.match(blob, /var shopViewListeners = \{[^}]*inventory: \[\]/);
  assert.match(
    blob,
    /buildInventoryView\(state, ui, \{[\s\S]*?view: inventoryViewMode[\s\S]*?stock:\s*typeof stockContext === "function" \? stockContext\(\) : null/,
  );
  assert.match(blob, /shopViews\.inventory = snap;\s*notifyShopView\("inventory"\)/);
  const applyTab = cutFunction(blob, "applyTab");
  assert.match(applyTab, /if \(active === "inventory"\) buildInventoryShopView\(\)/);
  const render = cutFunction(blob, "render");
  assert.match(render, /if \(state\.tab === "inventory"\) buildInventoryShopView\(\)/);
});

test("blob: the view is client path state, adopted before the first path write and on popstate", () => {
  assert.match(blob, /var inventoryViewMode = DEFAULT_INVENTORY_VIEW/);
  assert.match(blob, /id === "inventory" \? pathForInventory\(inventoryViewMode\)/);
  const popAt = blob.indexOf('addEventListener("popstate"');
  assert.match(blob.slice(popAt, popAt + 1600), /if \(id === "inventory"\) adoptInventoryViewFromPath\(\)/);
  const initAt = blob.indexOf("var fromUrl = readSectionFromLocation()");
  const init = blob.slice(initAt, initAt + 400);
  assert.ok(
    init.indexOf("adoptInventoryViewFromPath(true)") > 0 &&
      init.indexOf("adoptInventoryViewFromPath(true)") < init.indexOf('writeSectionPath(state.tab, "replace")'),
    "a cold /inventory/history must set the view before the path is rewritten",
  );
  assert.match(blob, /getInventoryView: function \(\) \{ return inventoryViewMode; \}/);
  assert.match(blob, /subscribeInventoryView: function/);
  assert.match(blob, /requestInventoryView: requestInventoryView/);
});

test("blob: bridge exposes the inventory intents", () => {
  const at = blob.indexOf("    inventory: {");
  assert.ok(at > 0, "bridge has an inventory object");
  const body = blob.slice(at, blob.indexOf("    products: {", at));
  for (const name of [
    "setSearch",
    "setStatus",
    "setHistSearch",
    "setHistSpool",
    "setHistKind",
    "setHistFrom",
    "setHistTo",
    "clearHistFilters",
    "setNotDeductedOpen",
    "receive",
    "adjust",
    "setWarnGrams",
    "deductSkipped",
    "dismissSkipped",
  ]) {
    assert.match(body, new RegExp(name + ": function"), name);
  }
  /* Filters are where you are looking, not what the shop keeps. */
  const filters = body.slice(0, body.indexOf("receive: function"));
  assert.doesNotMatch(filters, /commit\(/, "filters never write");
});

test("bridge types, shell, sidebar and nav carry Inventory", async () => {
  const types = await read("components/shop/kmlabs-shop.ts");
  assert.match(types, /inventory:\s*\{/);
  assert.match(types, /receive:/);
  assert.match(types, /adjust:/);
  assert.match(types, /setWarnGrams/);
  assert.match(types, /deductSkipped/);
  assert.match(types, /dismissSkipped/);
  assert.match(types, /setNotDeductedOpen/);
  assert.match(types, /getInventoryView/);
  assert.match(types, /requestInventoryView/);
  const shell = await read("components/shop/shop-shell.tsx");
  assert.match(shell, /InventoryPanel/);
  assert.match(shell, /InventoryHistoryPanel/);
  assert.match(shell, /dataset\.inventoryReact/);
  assert.match(shell, /inventoryView === "overview"/);
  assert.match(shell, /inventoryView === "history"/);
  const side = await read("components/shop/app-sidebar.tsx");
  assert.match(side, /INVENTORY_NAV_CHILDREN/);
  assert.match(side, /requestInventoryView/);
  const nav = await read("components/shop/shop-nav.ts");
  assert.match(nav, /INVENTORY_NAV_CHILDREN/);
  assert.match(nav, /id: "overview"/);
  assert.match(nav, /id: "history"/);
  assert.doesNotMatch(side, /canAccessCalculatorKind\([^)]*inventory/i, "both roles see both views");
});

test("the shell and the sidebar read the view through one hook that waits for the bridge", async () => {
  /* The shell mounts before the shop script sets window.__kmlabsShop. A hook that looks
     once at mount finds nothing and never subscribes, so /inventory/history stayed on
     Overview (seen on pg:dev: the sidebar flipped, the panel never mounted). */
  const hook = await read("components/shop/use-inventory-view.ts");
  assert.match(hook, /window\.setTimeout\(poll,/, "retries until the bridge answers");
  assert.match(hook, /subscribeInventoryView\(setView\)/);
  assert.match(hook, /window\.clearTimeout\(timer\)/);
  for (const file of ["components/shop/shop-shell.tsx", "components/shop/app-sidebar.tsx"]) {
    const src = await read(file);
    assert.match(src, /import \{ useInventoryView \} from "@\/components\/shop\/use-inventory-view"/, file);
    assert.doesNotMatch(src, /function useInventoryView/, file + " must not carry its own copy");
  }
});

test("panels portal into the one host and tolerate an older snapshot", async () => {
  const shared = await read("components/shop/inventory-shared.tsx");
  assert.match(shared, /inventoryReactHost/);
  const overview = await read("components/shop/inventory-panel.tsx");
  const history = await read("components/shop/inventory-history-panel.tsx");
  assert.match(overview, /createPortal/);
  assert.match(history, /createPortal/);
  assert.match(overview, /snap\.view !== "overview"/);
  assert.match(history, /snap\.view !== "history"/);
  for (const field of ["tiles", "rows", "statuses"]) {
    assert.match(overview, new RegExp("view\\." + field + " \\?\\? \\[\\]"), "overview defaults " + field);
  }
  assert.match(overview, /view\.receive\?\.spools \?\? \[\]/);
  for (const field of ["days", "spools", "kinds"]) {
    assert.match(history, new RegExp("view\\." + field + " \\?\\? \\[\\]"), "history defaults " + field);
  }
});

test("History: every day's table shares one fixed column grid", async () => {
  const history = await read("components/shop/inventory-history-panel.tsx");
  assert.match(history, /table-fixed/, "without a fixed layout each day's columns size themselves");
  const cols = history.match(/<col(\s|\/)/g) || [];
  assert.equal(cols.length, 6, "one <col> per column: Time, Color, Kind, Change, Order, By");
  assert.doesNotMatch(history, /<th className="w-16 py-2 text-left">Time<\/th>/, "the width lives in the colgroup only");
});

test("History: every cell names its own alignment, because the shop sheet right-aligns all th and td", async () => {
  /* webapp/index.html's `th,td{text-align:right}` rule reaches the peel too, and it
     is a direct rule on the cell: the table's `text-left` never overrides it. A
     cell that carries no alignment class therefore reads right-aligned under a
     left-aligned header (seen on the History page). */
  const history = await read("components/shop/inventory-history-panel.tsx");
  const cells = [...history.matchAll(/<td className="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(cells.length, 6, "one <td> per column: Time, Color, Kind, Change, Order, By");
  cells.forEach((cls, i) => {
    assert.match(cls, /\btext-(left|right)\b/, "cell " + (i + 1) + " must set its alignment");
  });
  assert.match(cells[3], /text-right/, "Change sits under a right-aligned header");
  const headers = [...history.matchAll(/<th className="([^"]*)"/g)].map((m) => m[1]);
  headers.forEach((cls, i) => {
    assert.match(cls, /\btext-(left|right)\b/, "header " + (i + 1) + " must set its alignment");
  });
});

test("the threshold writes only from the Set button, never from typing", async () => {
  const src = await read("components/shop/inventory-panel.tsx");
  const calls = src.match(/setWarnGrams\(/g) || [];
  assert.equal(calls.length, 1, "one write site");
  const field = src.slice(src.indexOf("function ThresholdField"), src.indexOf("function ReceiveSheet"));
  const onChange = field.slice(field.indexOf("onChange"), field.indexOf("<Button"));
  assert.doesNotMatch(onChange, /setWarnGrams/, "typing must not write");
  const button = field.slice(field.indexOf("<Button"));
  assert.match(button, /disabled=\{!valid \|\| unchanged\}/);
  assert.match(button, /onClick=\{\(\) => \{[\s\S]*setWarnGrams\(text\)/);
});

/* ---------- the writes, run for real ---------- */

const FILAMENTS = () => [
  {
    id: "s1",
    name: "PLA",
    netGrams: 1000,
    spoolPrice: 700,
    colors: [{ id: "c1", name: "Red", hex: "#ff0000" }],
  },
];

function harness(overrides) {
  const calls = { commit: 0, toast: [], views: [] };
  const ctx = {
    state: Object.assign({ inventory: undefined, inputs: { filaments: FILAMENTS() }, quotes: [], tab: "inventory" }, overrides || {}),
    calls,
  };
  const names = [
    "ensureInventory",
    "inventoryWholeGrams",
    "inventoryGramsSum",
    "buildInventoryShopView",
    "inventoryReceive",
    "inventoryAdjust",
    "inventoryPreviewGrams",
    "inventorySetWarnGrams",
    "adoptInventoryViewFromPath",
    "requestInventoryView",
  ];
  const body = names.map((n) => cutFunction(blob, n)).join("\n");
  const make = new Function(
    "ctx",
    "normalizeInventory",
    "receiveMovement",
    "adjustMovement",
    "evaluateGramsSum",
    "buildInventoryView",
    "inventoryViewFromPathname",
    "isInventoryView",
    "DEFAULT_INVENTORY_VIEW",
    "createUi",
    `
    var state = ctx.state;
    var ui = createUi();
    var shopAccessRole = "eddyb";
    var shopViews = { inventory: null };
    var inventoryViewMode = DEFAULT_INVENTORY_VIEW;
    var location = ctx.location || { pathname: "/inventory" };
    var RATE_TABS = ["products", "materials", "calculator"];
    function commit() { ctx.calls.commit += 1; }
    function toast(m) { ctx.calls.toast.push(m); }
    function ensureFilaments() { return state.inputs.filaments; }
    function notifyShopView(id) { ctx.calls.views.push(id); }
    function notifyInventoryView() { ctx.calls.views.push("view:" + inventoryViewMode); }
    function applyTab() { ctx.calls.views.push("applyTab"); }
    function setTab(id) { state.tab = id; ctx.calls.views.push("setTab:" + id); }
    function writeSectionPath(id, mode) { ctx.calls.views.push("path:" + id + ":" + mode); }
    function guardRateDraft(t, go) { ctx.calls.views.push("guard"); go(); }
    /* The live page builds grams for not-deducted rows through stockContext; the
       write harness has no Production board, so an empty stock stub is enough. */
    function stockContext() {
      return {
        piecesOf: function () { return []; },
        productOf: function () { return null; },
        filaments: ensureFilaments(),
        labelOf: function () { return ""; },
        role: shopAccessRole,
        at: new Date().toISOString()
      };
    }
    ${body}
    return {
      receive: inventoryReceive, adjust: inventoryAdjust, preview: inventoryPreviewGrams, warn: inventorySetWarnGrams,
      adopt: adoptInventoryViewFromPath, request: requestInventoryView,
      view: function () { return inventoryViewMode; },
      snap: function () { return shopViews.inventory; }, ui: ui
    };`,
  );
  ctx.api = make(
    ctx,
    normalizeInventory,
    receiveMovement,
    adjustMovement,
    evaluateGramsSum,
    buildInventoryView,
    inventoryViewFromPathname,
    isInventoryView,
    DEFAULT_INVENTORY_VIEW,
    createUi,
  );
  return ctx;
}

test("Receive: writes a movement, commits once, rebuilds the snapshot, and a state with no ledger gets one", () => {
  const h = harness();
  assert.equal(h.state.inventory, undefined);
  const res = h.api.receive("s1", "c1", " 1000 ");
  assert.deepEqual(res, { ok: true });
  assert.equal(h.state.inventory.warnGrams, 250);
  assert.equal(h.state.inventory.movements.length, 1);
  const m = h.state.inventory.movements[0];
  assert.equal(m.kind, "receive");
  assert.equal(m.deltaGrams, 1000);
  assert.equal(m.role, "eddyb", "the unlocked role is stamped");
  assert.match(m.at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(h.calls.commit, 1);
  assert.deepEqual(h.calls.views, ["inventory"]);
  assert.equal(h.api.snap().overview.rows[0].weightLabel, "1,000 g");
  assert.equal(h.api.snap().overview.rows[0].status, "In stock");
  assert.deepEqual(h.calls.toast, ["1,000 g received"]);
});

test("Receive refuses what the ledger would not accept, and writes nothing", () => {
  const h = harness();
  for (const bad of ["", "0", "-5", "12.5", "1e3", "abc", "99999999999"]) {
    const res = h.api.receive("s1", "c1", bad);
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.match(res.message, /whole grams, 1 or more/);
  }
  const gone = h.api.receive("s1", "ghost", "500");
  assert.equal(gone.ok, false);
  assert.match(gone.message, /not in the Materials library/);
  const noSpool = h.api.receive("nope", "c1", "500");
  assert.equal(noSpool.ok, false);
  assert.equal(h.calls.commit, 0);
  assert.equal(h.state.inventory, undefined, "a refused write does not even create the ledger");
  assert.deepEqual(h.calls.toast, []);
});

test("Adjust: records the difference from the ledger, a zero difference too, and refuses a negative", () => {
  const h = harness();
  h.api.receive("s1", "c1", "1000");
  assert.deepEqual(h.api.adjust("s1", "c1", "880"), { ok: true });
  const last = h.state.inventory.movements[1];
  assert.equal(last.kind, "adjust");
  assert.equal(last.deltaGrams, -120);
  assert.equal(h.api.snap().overview.rows[0].weightLabel, "880 g");
  assert.deepEqual(h.api.adjust("s1", "c1", "880"), { ok: true });
  assert.equal(h.state.inventory.movements[2].deltaGrams, 0, "a count that matches is still recorded");
  const commits = h.calls.commit;
  for (const bad of ["-1", "", "1.5", "x"]) {
    const res = h.api.adjust("s1", "c1", bad);
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.match(res.message, /whole grams, 0 or more/);
  }
  assert.equal(h.calls.commit, commits, "refused counts write nothing");
  assert.equal(h.state.inventory.movements.length, 3);
  assert.equal(h.api.adjust("s1", "ghost", "5").ok, false, "a pair neither in the library nor the ledger");
});

test("Adjust: a sum of whole numbers is evaluated, and the count is the result", () => {
  const h = harness();
  h.api.receive("s1", "c1", "1000");
  assert.deepEqual(h.api.adjust("s1", "c1", "500-25"), { ok: true });
  assert.equal(h.state.inventory.movements[1].deltaGrams, -525, "the movement is the difference to 475");
  assert.equal(h.api.snap().overview.rows[0].weightLabel, "475 g");
  assert.deepEqual(h.calls.toast[h.calls.toast.length - 1], "Count saved: 475 g");
  assert.deepEqual(h.api.adjust("s1", "c1", "1+1+1-2"), { ok: true });
  assert.equal(h.api.snap().overview.rows[0].weightLabel, "1 g");
});

test("Adjust: a sum that lands below zero or past the limit is refused and writes nothing", () => {
  const h = harness();
  h.api.receive("s1", "c1", "1000");
  const commits = h.calls.commit;
  for (const bad of ["5-10", "0-1", "1000000000+1", "5+", "+5", "1.5+1", "5*2"]) {
    const res = h.api.adjust("s1", "c1", bad);
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.match(res.message, /whole grams, 0 or more/);
  }
  assert.equal(h.calls.commit, commits);
  assert.equal(h.state.inventory.movements.length, 1);
});

test("Adjust preview gives the same answer the save would, and null where the save refuses", () => {
  const h = harness();
  assert.equal(h.api.preview("500-25"), 475);
  assert.equal(h.api.preview("880"), 880);
  assert.equal(h.api.preview("5-10"), null);
  assert.equal(h.api.preview(""), null);
  assert.equal(h.api.preview("1.5"), null);
});

test("Receive and the low-weight limit still take digits only, not sums", () => {
  const h = harness();
  assert.equal(h.api.receive("s1", "c1", "500+500").ok, false);
  assert.equal(h.api.warn("100+150").ok, false);
  assert.equal(h.state.inventory, undefined, "a refused write does not create the ledger");
});

test("Threshold: a whole number of at least 1 is stored and flips the status; anything else is refused", () => {
  const h = harness();
  h.api.receive("s1", "c1", "300");
  assert.equal(h.api.snap().overview.rows[0].status, "In stock");
  assert.deepEqual(h.api.warn("300"), { ok: true });
  assert.equal(h.state.inventory.warnGrams, 300);
  assert.equal(h.api.snap().overview.rows[0].status, "Low");
  const commits = h.calls.commit;
  for (const bad of ["0", "", "-3", "2.5", "lots"]) {
    const res = h.api.warn(bad);
    assert.equal(res.ok, false, JSON.stringify(bad));
  }
  assert.equal(h.calls.commit, commits);
  assert.equal(h.state.inventory.warnGrams, 300, "a refused threshold leaves the stored one");
});

test("Filters change the snapshot's inputs, not the ledger", () => {
  const h = harness();
  h.api.receive("s1", "c1", "300");
  const commits = h.calls.commit;
  h.api.ui.invSearch = "zzz";
  h.api.receive("s1", "c1", "1");
  assert.equal(h.calls.commit, commits + 1, "only the receive committed");
  assert.deepEqual(h.api.snap().overview.empty, { kind: "no-match" });
});

test("an empty not-deducted fold resets the open flag so the next warning starts collapsed", () => {
  const h = harness();
  h.api.ui.invNotDeductedOpen = true;
  h.api.receive("s1", "c1", "100");
  assert.equal(h.api.ui.invNotDeductedOpen, false);
  assert.equal(h.api.snap().overview.notDeducted, 0);
});

test("The view follows the path and the sidebar: adopt, request, and no-ops", () => {
  const h = harness({ tab: "products" });
  assert.equal(h.api.view(), "overview");
  /* A non-inventory path leaves the view alone. */
  h.api.adopt(true);
  assert.equal(h.api.view(), "overview");
  /* request from another tab: sets the view, then goes to the section (which writes the path) */
  h.api.request("history");
  assert.equal(h.api.view(), "history");
  assert.ok(h.calls.views.includes("view:history"));
  assert.ok(h.calls.views.includes("setTab:inventory"));
  assert.ok(h.calls.views.includes("guard"), "leaving a rate tab asks first");
  /* already on that view: nothing happens */
  const before = h.calls.views.length;
  h.api.request("history");
  assert.equal(h.calls.views.length, before);
  /* switching view inside the section re-applies the tab and pushes a path */
  h.api.request("overview");
  assert.equal(h.api.view(), "overview");
  assert.ok(h.calls.views.includes("path:inventory:push"));
  /* an unknown view is ignored */
  const n = h.calls.views.length;
  h.api.request("receive");
  assert.equal(h.calls.views.length, n);
});

test("Cold deep link: adopt reads /inventory/history", () => {
  const withPath = (pathname) => {
    const c = { state: { inputs: { filaments: FILAMENTS() }, tab: "inventory" }, calls: { commit: 0, toast: [], views: [] }, location: { pathname } };
    const body = ["adoptInventoryViewFromPath"].map((n) => cutFunction(blob, n)).join("\n");
    return new Function(
      "ctx",
      "inventoryViewFromPathname",
      "DEFAULT_INVENTORY_VIEW",
      `var inventoryViewMode = DEFAULT_INVENTORY_VIEW; var location = ctx.location;
       function notifyInventoryView() { ctx.calls.views.push("view:" + inventoryViewMode); }
       function applyTab() { ctx.calls.views.push("applyTab"); }
       ${body}
       return { adopt: adoptInventoryViewFromPath, view: function () { return inventoryViewMode; }, calls: ctx.calls };`,
    )(c, inventoryViewFromPathname, DEFAULT_INVENTORY_VIEW);
  };
  const history = withPath("/inventory/history");
  history.adopt(true);
  assert.equal(history.view(), "history");
  assert.deepEqual(history.calls.views, ["view:history"], "silent: no applyTab");
  const loud = withPath("/inventory/history");
  loud.adopt();
  assert.deepEqual(loud.calls.views, ["view:history", "applyTab"]);
  const other = withPath("/materials");
  other.adopt();
  assert.equal(other.view(), "overview");
  assert.deepEqual(other.calls.views, []);
  assert.equal(pathForInventory("history"), "/inventory/history");
});
