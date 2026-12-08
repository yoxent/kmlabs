import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* The Customers section: All Customers and Add Customer under one nested sidebar
   parent, `/customers` and `/customers/new`, reading the one quote book. These are
   source pins — the rendered flow is the owner's e2e run. */

test("both customers submenu ids are in section-path and the sidebar", async () => {
  const path = await import("../lib/section-path.mjs");
  const nav = await readFile(new URL("../components/shop/shop-nav.ts", import.meta.url), "utf8");
  const sidebar = await readFile(
    new URL("../components/shop/app-sidebar.tsx", import.meta.url),
    "utf8",
  );

  assert.deepEqual([...path.CUSTOMER_VIEWS], ["all", "new"]);
  assert.equal(path.DEFAULT_CUSTOMER_VIEW, "all");
  assert.equal(path.pathForCustomers("all"), "/customers");
  assert.equal(path.pathForCustomers("new"), "/customers/new");
  assert.equal(path.pathForCustomers("nope"), null);

  assert.match(nav, /CUSTOMER_NAV_CHILDREN/);
  assert.match(nav, /id: "customers", title: "Customers"/);
  assert.match(nav, /title: "All Customers"/);
  assert.match(nav, /title: "Add Customer"/);

  assert.match(sidebar, /function CustomersNavItem/);
  assert.match(sidebar, /openCustomers\("all"\)/);
  assert.match(sidebar, /shop\.requestCustomerView\(view\)/);
  assert.match(sidebar, /CUSTOMER_NAV_CHILDREN\.map/);
});

test("blob keeps the customers view as path state and wires its own URLs", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /var customerViewMode = DEFAULT_CUSTOMER_VIEW;/);
  assert.match(html, /function adoptCustomerViewFromPath\(/);
  assert.match(html, /function requestCustomerView\(/);
  assert.match(html, /customersViewFromPathname/);
  assert.match(html, /pathForCustomers\(customerViewMode\)/);
  assert.match(html, /if \(id === "customers"\) adoptCustomerViewFromPath\(\);/);
  assert.match(html, /requestCustomerView: requestCustomerView,/);
});

test("blob bridge exposes the customers snapshot and its intents", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /shopViews = \{[^}]*customers: null/);
  assert.match(html, /function buildCustomersShopView\(/);
  assert.match(html, /customers:\s*\{\s*setSearch:/);
  assert.match(html, /showCustomer: function \(key\) \{ showCustomerQuotes\(key\); \}/);
  assert.match(html, /openAdd: function \(\) \{ requestCustomerView\("new"\); \}/);
  assert.match(html, /addCustomer: function \(fields\)/);
  assert.match(html, /openCustomerQuote: function \(id\)/, "the duplicate guard can open the quote it found");
  assert.match(html, /file: function \(key, id\)/, "a name-only buyer can be filed under a customer");
});

test("a rename keeps the id and is stored once per customer", async () => {
  const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");
  const html = await read("../webapp/index.html");
  assert.match(html, /rename: function \(key, name\)/);
  const start = html.indexOf("rename: function (key, name)");
  const body = html.slice(start, start + 1200);
  assert.match(body, /renameCustomer\(state\.quotes, state\.customerNames, key, name\)/);
  assert.match(body, /state\.customerNames = result\.names/);
  assert.match(body, /state\.quotes = result\.quotes/);
  assert.match(body, /renderCustomers\(\)/, "the directory repaints");
  assert.match(body, /draft\.buyer = trimmed/, "the open draft follows, or a save would undo it");

  const model = await read("../lib/shop-model.mjs");
  assert.match(model, /export function renameCustomer\(/);
  assert.match(model, /export function mergeCustomerNames\(/);
  assert.match(model, /if \(quoteIsCompleted\(q\)\) return q;/, "a closed order is not rewritten");

  /* Every directory reads one name per id: the map wins over the quotes. */
  assert.match(
    await read("../lib/view-customers.mjs"),
    /customerGroups\([^;]*state\.customerNames,[^;]*state\.customerAliases,/,
  );
  assert.match(
    await read("../lib/view-orders.mjs"),
    /customerGroups\([^;]*state\.customerNames,[^;]*state\.customerAliases,/,
  );
  assert.match(
    await read("../lib/view-quotation.mjs"),
    /customerPicksFor\(book, q, state && state\.customerNames, state && state\.customerAliases\)/,
  );
  assert.match(await read("../lib/state.ts"), /mergeCustomerNames\(/);

  const panel = await read("../components/shop/customers-panel.tsx");
  assert.match(panel, /data-customer-rename=/);
  assert.match(panel, /customers\?\.rename\(row\.customerId, name\)/);
  assert.match(panel, /setEditing\(""\)/, "a saved rename closes the editor");
  const bridge = await read("../components/shop/kmlabs-shop.ts");
  assert.match(bridge, /rename: \(id: string, name: string\) => CustomerWriteResult/);
});

test("Add Customer starts a quote and mints the id, never a second record", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("addCustomer: function (fields)");
  assert.ok(start > 0);
  const body = html.slice(start, start + 2200);
  assert.match(body, /newCustomerId\(\)/, "the customer id is minted");
  assert.match(body, /setTab\("quotation"/, "the buyer card is where its details live");
  assert.match(body, /quoteDraftIsDirty\(draft, record\)/, "an unsaved draft is not destroyed silently");
  assert.match(body, /openConfirm\(/, "the replacement is asked in the shared dialog");
  assert.match(
    body,
    /findCustomerMatch\(state\.quotes, state\.customerNames, f, state\.customerAliases\)/,
    "a second id for a known name or number is warned first",
  );
  assert.doesNotMatch(body, /state\.customers/, "no customer table is invented");
});

test("the directory row cannot lose its balance or activity column", async () => {
  const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");
  const panel = await read("../components/shop/customers-panel.tsx");
  const view = await read("../lib/view-customers.mjs");

  /* The two columns the shop asks "who owes me" with: a header, a cell, and the
     marker the cell styles on. */
  assert.match(panel, />Balance</);
  assert.match(panel, />Last activity</);
  assert.match(panel, /\{row\.balanceLabel\}/);
  assert.match(panel, /\{row\.activityLabel\}/);
  assert.match(panel, /data-customer-owed=\{row\.owed \? "yes" : "no"\}/);
  assert.match(panel, /activityLabel: string/, "the row type carries the column");

  /* Both are read from the quotes already in hand, never a second money rule. */
  assert.match(view, /quotePaymentSummary\(q\)\.balance/);
  assert.match(view, /balanceLabel:/);
  assert.match(view, /activityLabel:/);

  /* The vanilla fallback paints the same directory from the same snapshot, so it
     has to carry both columns too: a page without the React peel used to read a
     six-column table that answered neither "who owes me" nor "who moved". */
  const html = await read("../webapp/index.html");
  const dirHead = html.slice(html.indexOf('id="custDirTable"'), html.indexOf('id="custDirBody"'));
  assert.match(
    dirHead,
    /<th>Value<\/th>\s*<th>Balance<\/th>\s*<th>Last quote<\/th>\s*<th>Last activity<\/th>/,
    "the fallback's header names both columns, in the panel's order",
  );
  const fallbackRow = html.slice(html.indexOf("function renderCustomers"), html.indexOf("function wireCustomers"));
  assert.match(
    fallbackRow,
    /esc\(row\.valueLabel\)[\s\S]*?esc\(row\.balanceLabel\)[\s\S]*?esc\(row\.lastQuoteLabel\)[\s\S]*?esc\(row\.activityLabel\)/,
    "the fallback's cells sit in the panel's order",
  );
  assert.match(fallbackRow, /data-customer-owed=/, "the owed marker rides the cell too");
});

test("a directory row opens that buyer's quotes, filtered and explained", async () => {
  const panel = await readFile(
    new URL("../components/shop/customers-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /customers\?\.showCustomer\(row\.key\)/);
  assert.match(panel, /aria-label=\{`Show quotes for \$\{row\.name\}`\}/);
  assert.match(panel, /data-customer-id=\{row\.customerId \|\| ""\}/, "the minted id is a reference, not a label");
  assert.match(panel, /by name/, "an unfiled row still says so");
  assert.match(panel, /Pick the customer on a quote to file a/, "the line above the table says how to file a row");
  assert.match(panel, /Test quotes are left out|test quotes are left out/);
});

test("the Customers panel has its own search, not the Orders quote search", async () => {
  const panel = await readFile(
    new URL("../components/shop/customers-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /customers\?\.setSearch\(e\.target\.value\)/);
  assert.match(panel, /aria-label="Search customers"/);
  assert.match(panel, /data-customers-panel/);
  assert.doesNotMatch(panel, /getView\("orders"\)/);
});

test("Add Customer is a real form with labels", async () => {
  const panel = await readFile(
    new URL("../components/shop/add-customer-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /<form/);
  assert.match(panel, /htmlFor="addCustomerBuyer"/);
  assert.match(panel, /htmlFor="addCustomerContact"/);
  assert.match(panel, /htmlFor="addCustomerAddress"/);
  assert.match(panel, /customers\.addCustomer\(/);
  assert.match(panel, /role="alert"/, "a refusal is announced");
});

test("the section mounts both panels, and its vanilla surface is peeled", async () => {
  const shell = await readFile(
    new URL("../components/shop/shop-shell.tsx", import.meta.url),
    "utf8",
  );
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(shell, /CustomersPanel/);
  assert.match(shell, /AddCustomerPanel/);
  assert.match(shell, /customerView === "all"/);
  assert.match(shell, /customerView === "new"/);
  assert.match(shell, /dataset\.customersReact/);

  assert.match(html, /id="panel-customers"/);
  assert.match(html, /id="customersVanillaSurface"/);
  assert.match(html, /html\[data-customers-react="1"\]\s*#customersVanillaSurface/);
  assert.match(html, /renderCustomers\(\)/, "the vanilla surface is painted, not blank");
});

/* One search rule, two screens. The directory and the Buyer card's pick list read
   the same `customerGroups` rows, so both filter on `customerSearchText` in the
   model; a haystack built inside either view is how they came to disagree on a
   spaced handle and on a customer's older numbers. */
test("both customer searches read the one haystack in the model", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const model = await read("../lib/shop-model.mjs");
  const rows = await read("../lib/view-customers.mjs");
  const picks = await read("../lib/view-quotation.mjs");
  const search = await read("../lib/customer-search.mjs");

  assert.match(model, /export function customerSearchText\(group\)/,
    "the haystack has one owner, beside the grouping it reads");
  assert.match(rows, /customerSearchText\(group\)/, "the directory filters on it");
  assert.match(picks, /text: customerSearchText\(group\)/, "and every pick carries it");
  assert.doesNotMatch(rows, /\.concat\(group\.contacts\)/,
    "the directory builds no haystack of its own");
  assert.doesNotMatch(search, /platform|socials/,
    "the picker's module owns the term only, not the cells");
});
