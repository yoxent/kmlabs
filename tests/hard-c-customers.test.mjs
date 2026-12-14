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
  assert.match(panel, /RowActionsMenu/);
  assert.match(panel, /name: "data-customer-menu"/);
  assert.match(panel, /data-customer-rename/);
  assert.match(panel, /data-customer-merge/);
  assert.match(panel, /customers\?\.rename\(row\.customerId, name\)/);
  assert.match(panel, /const close = \(\) => \{[\s\S]{0,120}?setMode\(""\)/, "a saved action closes its editor");
  /* Rename and Merge sit under one shared kebab so the actions column stays narrow. */
  assert.match(await read("../components/shop/row-actions-menu.tsx"), /RiMore2Line/);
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

/* Filing is a durable join, so it has to be reversible and it must never guess
   its target. A merge of two filed customers is the same map read one hop: both
   controls name the join before it happens, and both undo through one entry. */
test("a join is named before it is made, waits for a target, and can be undone", async () => {
  const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");
  const panel = await read("../components/shop/customers-panel.tsx");
  const html = await read("../webapp/index.html");
  const model = await read("../lib/shop-model.mjs");
  const bridge = await read("../components/shop/kmlabs-shop.ts");

  assert.match(model, /export function unfileCustomer\(aliases, key\)/);
  assert.match(model, /export function mergeCustomers\(quotes, names, aliases, fromId, toId\)/);
  assert.match(
    model,
    /group\.joins = Object\.keys\(group\.joinAt\)/,
    "the grouping names what it absorbed, so the row can offer the undo",
  );

  assert.match(panel, /<option value="">Choose customer<\/option>/, "File never preselects a customer");
  assert.doesNotMatch(panel, /filed\[0\]/, "the first filed customer is not a silent destination");
  assert.match(panel, /disabled=\{!target\}/, "the button waits for a choice");
  assert.match(panel, /data-customer-file-note=/, "File names the join it will make");
  assert.match(panel, /data-customer-unfile-note=/, "Unfile names the join it will undo");
  assert.match(panel, /data-customer-merge-note=/, "Merge names the join it will make");

  assert.match(html, /unfile: function \(key\)/);
  assert.match(html, /unfileCustomer\(state\.customerAliases, key\)/);
  assert.match(html, /merge: function \(from, to\)/);
  assert.match(
    html,
    /mergeCustomers\(state\.quotes, state\.customerNames, state\.customerAliases, from, to\)/,
  );
  assert.match(html, /state\.customerNames = result\.names/, "a merge pins the name the target keeps");

  assert.match(bridge, /unfile: \(key: string\) => CustomerWriteResult/);
  assert.match(bridge, /merge: \(from: string, to: string\) => CustomerWriteResult/);
  assert.match(await read("../lib/view-customers.mjs"), /joins: group\.joins \|\| \[\]/);
});

/* The guard answers two different facts, and the form has to say which: a filed
   customer is a duplicate, a by-name row is a buyer nobody has filed yet.
   Treating the second as the first called a spelling a customer and sent the
   shop to a quote that may be closed and locked. */
test("an unfiled buyer is offered as a customer, not as a duplicate", async () => {
  const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");
  const panel = await read("../components/shop/add-customer-panel.tsx");
  const model = await read("../lib/shop-model.mjs");

  assert.match(model, /var preferFiled = function \(current, group\)/,
    "a filed customer answers before a by-name row on the same number");
  assert.match(panel, /match\.customerId \?/, "the form branches on whether the match is a customer");
  assert.match(panel, /data-add-customer-unfiled=/, "a by-name row gets its own notice");
  assert.match(panel, /but no customer[\s\S]{0,80}yet/, "it says what the row is not");
  assert.match(panel, /Add \{match\.name\} as a customer/,
    "its offer is the add the form was already making");

  /* No quote is offered from that branch: the row's only quotes may all be
     closed, and a closed order is not where the next order is written. */
  const start = panel.indexOf("data-add-customer-unfiled");
  const offer = panel.indexOf("Add {match.name} as a customer");
  assert.ok(start > 0 && offer > start);
  assert.doesNotMatch(panel.slice(start, offer), /openExisting|newest quote/);
});

test("the directory row cannot lose its balance or activity column", async () => {
  const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");
  const panel = await read("../components/shop/customers-panel.tsx");
  const view = await read("../lib/view-customers.mjs");

  /* The two columns the shop asks "who owes me" with: a header, a cell, and the
     marker the cell styles on. */
  /* Both columns are sortable headers: the shop's question "who owes me" is
     answered by pressing one, not by reading every row. */
  const head = panel.slice(panel.indexOf("<thead>"), panel.indexOf("</thead>"));
  assert.match(head, /Balance/);
  assert.match(head, /Last activity/);
  assert.match(head, /aria-label="Sort by balance"/);
  assert.match(head, /aria-label="Sort by last activity"/);
  assert.match(head, /aria-sort=/);

  /* The order is the view's, on the raw values: a formatted label cannot be
     sorted, and a customer with no save stamp sits last either way. */
  assert.match(view, /key !== "balance" && key !== "activity"/);
  assert.match(view, /return a\.activityAt \? -1 : 1/);
  assert.match(view, /owedCents: owedCents/);
  assert.match(view, /activityAt: activity/);
  /* Each header presses its own column, read header by header: only the browser
     spec can see the press repaint the table, and a pin that just looks for
     `sortBy("balance")` somewhere in the file would pass with the balance
     header's onClick dropped and the string left in another one's. The name
     header asks for `name`, which the blob turns into the empty name order. */
  const pressOf = (label) => {
    const at = panel.indexOf(`aria-label="${label}"`);
    assert.ok(at >= 0, `the "${label}" header exists`);
    const block = panel.slice(at, panel.indexOf("</Button>", at));
    const press = /onClick=\{\(\) => customers\?\.sortBy\("([a-z]+)"\)\}/.exec(block);
    assert.ok(press, `the "${label}" header presses a customer sort`);
    return press[1];
  };
  assert.equal(pressOf("Sort by customer name"), "name", "the name header is the way back");
  assert.equal(pressOf("Sort by balance"), "balance", "the balance header sorts by what is owed");
  assert.equal(pressOf("Sort by last activity"), "activity", "and the activity header by the save stamp");

  /* The press is the blob's, so the toggle rule has one home, and the served
     model owns it for the panel and the no-peel table alike. */
  assert.match(
    await read("../lib/presentation-state.mjs"),
    /export function nextCustomerSort\(current, key\)/,
  );

  const bridge = await read("../components/shop/kmlabs-shop.ts");
  assert.match(bridge, /sortBy: \(key: string\) => void/);
  assert.match(
    await read("../webapp/index.html"),
    /sortBy: function \(key\) \{\s*sortCustomerDirectory\(key\);/,
    "the blob keeps the order as read state",
  );
  assert.match(
    await read("../webapp/index.html"),
    /ui\.custDirSort = wanted && wanted !== "name" \? nextCustomerSort\(ui\.custDirSort, wanted\) : ""/,
  );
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
    /<th class="num">Value<\/th>\s*<th class="num"><button class="th-sort"[^>]*data-cust-dir-sort="balance"/,
    "the fallback names the balance column, in the panel's order, as a header it can press",
  );
  assert.match(
    dirHead,
    /<th>Last quote<\/th>\s*<th><button class="th-sort"[^>]*data-cust-dir-sort="activity"/,
    "and the activity column beside it",
  );
  assert.match(dirHead, /data-cust-dir-sort="name"/, "the name column returns to name order");
  assert.match(
    html,
    /syncSortHeaders\("#custDirTable", "data-cust-dir-sort", snap\.sort/,
    "the fallback says which column is on, through the painter both sortable tables share",
  );
  assert.match(html, /closest\("\[data-cust-dir-sort\]"\)/, "and its headers are wired");
  const fallbackRow = html.slice(html.indexOf("function renderCustomers"), html.indexOf("function wireCustomers"));
  assert.match(
    fallbackRow,
    /esc\(row\.valueLabel\)[\s\S]*?esc\(row\.balanceLabel\)[\s\S]*?esc\(row\.lastQuoteLabel\)[\s\S]*?esc\(row\.activityLabel\)/,
    "the fallback's cells sit in the panel's order",
  );
  assert.match(fallbackRow, /data-customer-owed=/, "the owed marker rides the cell too");
  assert.match(
    html,
    /<table id="custDirTable" class="cust">/,
    "the fallback wears the Orders table's styling: without it the header labels ran together and no figure lined up with its header",
  );
  assert.match(
    fallbackRow,
    /class=\\"num\\"/,
    "its figures carry num, so header and column share an edge",
  );
  assert.match(
    fallbackRow,
    /class=\\"cust-name\\"/,
    "and the name is a plain button, not the padded one that made every row a third taller",
  );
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
  /* Same field chrome as Quotation's buyer card, including digit-only contact. */
  assert.match(panel, /fieldClass/);
  assert.match(panel, /contactDigits\(/);
  assert.match(panel, /<textarea[\s\S]*id="addCustomerAddress"/);
  assert.doesNotMatch(panel, /from "@\/components\/ui\/input"/);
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
  assert.match(model, /parts\.push\(number, migrateQuoteNumber\(number\)\)/,
    "a customer answers a quote number, in its stored and current spelling");
  assert.match(rows, /customerSearchText\(group\)/, "the directory filters on it");
  assert.match(picks, /text: customerSearchText\(group\)/, "and every pick carries it");
  assert.doesNotMatch(rows, /\.concat\(group\.contacts\)/,
    "the directory builds no haystack of its own");
  assert.doesNotMatch(search, /platform|socials/,
    "the picker's module owns the term only, not the cells");
  /* And one term rule, not two: the directory imports the normalization the
     picker matches with instead of trimming and lowercasing its own. */
  assert.match(search, /export function customerSearchTerm\(term\)/,
    "the term rule has one home");
  assert.match(search, /export function customerTextMatches\(haystack, term\)/);
  assert.match(rows, /import \{ customerSearchTerm, customerTextMatches \} from "\.\/customer-search\.mjs"/);
  assert.doesNotMatch(rows, /toLowerCase\(\)/,
    "the directory normalizes no term of its own");
  assert.match(rows, /customerTextMatches\(customerSearchText\(group\), term\)/,
    "and it answers with the shared matcher");
});
