export const SHOP_SECTIONS = Object.freeze([
  "products",
  "materials",
  "calculator",
  "quotation",
  "customers",
  "production",
  "calendar",
]);

export const DEFAULT_SECTION = "products";

export function isShopSection(id) {
  return typeof id === "string" && SHOP_SECTIONS.indexOf(id) >= 0;
}

export function pathForSection(id) {
  if (!isShopSection(id)) return null;
  return "/" + id;
}

export function sectionFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (path === "/" || path === "") return null;
  var parts = path.split("/").filter(Boolean);
  if (parts.length !== 1) return null;
  return isShopSection(parts[0]) ? parts[0] : null;
}