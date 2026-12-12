export const SHOP_SECTIONS = Object.freeze([
  "overview",
  "products",
  "materials",
  "inventory",
  "calculator",
  "quotation",
  "orders",
  "customers",
  "invoices",
  "production",
  "calendar",
]);

/* The shop opens on the day's picture. `overview` is a section of its own; the
   Inventory's Stock view keeps its own `overview` view id, a different namespace. */
export const DEFAULT_SECTION = "overview";

export function isShopSection(id) {
  return typeof id === "string" && SHOP_SECTIONS.indexOf(id) >= 0;
}

export function pathForSection(id) {
  if (!isShopSection(id)) return null;
  return "/" + id;
}

export const CALCULATOR_KINDS = Object.freeze(["3d", "cricut", "laser"]);
export const EDDYB_ONLY_CALCULATOR_KINDS = Object.freeze(["cricut", "laser"]);
export const DEFAULT_CALCULATOR_KIND = "3d";

export function isCalculatorKind(id) {
  return typeof id === "string" && CALCULATOR_KINDS.indexOf(id) >= 0;
}

export function pathForCalculator(kind) {
  if (!isCalculatorKind(kind)) return null;
  if (kind === "3d") return "/calculator";
  return "/calculator/" + kind;
}

export function calculatorKindFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  var parts = path.split("/").filter(Boolean);
  if (parts[0] !== "calculator") return null;
  if (parts.length === 1) return DEFAULT_CALCULATOR_KIND;
  if (parts.length === 2 && isCalculatorKind(parts[1])) return parts[1];
  return null;
}

/* Inventory is nested like the Calculator: `/inventory` is Stock (view id
   `overview`), `/inventory/history` is History. Both roles see both. `/inventory/overview` is
   accepted here because the server redirects it to `/inventory`; no other child
   exists. */
export const INVENTORY_VIEWS = Object.freeze(["overview", "history"]);
export const DEFAULT_INVENTORY_VIEW = "overview";

export function isInventoryView(id) {
  return typeof id === "string" && INVENTORY_VIEWS.indexOf(id) >= 0;
}

export function pathForInventory(view) {
  if (!isInventoryView(view)) return null;
  return view === "overview" ? "/inventory" : "/inventory/" + view;
}

export function inventoryViewFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  var parts = path.split("/").filter(Boolean);
  if (parts[0] !== "inventory") return null;
  if (parts.length === 1) return DEFAULT_INVENTORY_VIEW;
  if (parts.length === 2 && isInventoryView(parts[1])) return parts[1];
  return null;
}

/* Customers is nested like Inventory: `/customers` is All Customers and
   `/customers/new` is Add Customer. Both roles see both; a customer is a quote's
   `customerId`, so the section is a read of the quote book plus the one form that
   starts a quote for a new buyer. `/customers/all` is accepted here because the
   server redirects it to `/customers`; no other child exists. */
export const CUSTOMER_VIEWS = Object.freeze(["all", "new"]);
export const DEFAULT_CUSTOMER_VIEW = "all";

export function isCustomerView(id) {
  return typeof id === "string" && CUSTOMER_VIEWS.indexOf(id) >= 0;
}

export function pathForCustomers(view) {
  if (!isCustomerView(view)) return null;
  return view === "all" ? "/customers" : "/customers/" + view;
}

export function customersViewFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  var parts = path.split("/").filter(Boolean);
  if (parts[0] !== "customers") return null;
  if (parts.length === 1) return DEFAULT_CUSTOMER_VIEW;
  if (parts.length === 2 && isCustomerView(parts[1])) return parts[1];
  return null;
}

export function sectionFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (path === "/" || path === "") return null;
  var parts = path.split("/").filter(Boolean);
  if (parts.length === 1) return isShopSection(parts[0]) ? parts[0] : null;
  if (parts.length === 2 && parts[0] === "calculator" && isCalculatorKind(parts[1])) {
    return "calculator";
  }
  if (parts.length === 2 && parts[0] === "inventory" && isInventoryView(parts[1])) {
    return "inventory";
  }
  if (parts.length === 2 && parts[0] === "customers" && isCustomerView(parts[1])) {
    return "customers";
  }
  if (parts.length === 2 && parts[0] === "invoices") return null;
  return null;
}