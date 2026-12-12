import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("root page redirects to /overview", async () => {
  const src = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(src, /redirect\(\s*["']\/overview["']\s*\)/);
});

test("shop layout mounts ShopUI once", async () => {
  const src = await readFile(
    new URL("../app/(shop)/layout.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /ShopUI/);
});

test("section page validates with section-path and calls notFound", async () => {
  const src = await readFile(
    new URL("../app/(shop)/[section]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /isShopSection/);
  assert.match(src, /notFound/);
  assert.match(src, /section-path/);
  assert.match(src, /export const dynamic\s*=\s*["']force-dynamic["']/);
  assert.match(src, /await params/);
  assert.doesNotMatch(src, /<ShopUI\s*\/>/);
});

test("shop-ui holds the shared shop shell", async () => {
  const src = await readFile(new URL("../app/shop-ui.tsx", import.meta.url), "utf8");
  assert.match(src, /appMarkup/);
  assert.match(src, /AppScript/);
  assert.match(src, /dangerouslySetInnerHTML/);
});

test("calculator kind page redirects KMLabs away from eddyb kinds", async () => {
  const src = await readFile(
    new URL("../app/(shop)/calculator/[[...kind]]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /redirect\(/);
  assert.match(src, /canAccessCalculatorKind|EDDYB_ONLY|cricut|laser/);
  assert.match(src, /readSessionRoleFromToken|readSessionRole/);
  assert.doesNotMatch(src, /<ShopUI\s*\/>/);
});

test("customers page: All Customers at /customers, Add Customer child, all redirects, rest 404", async () => {
  const src = await readFile(
    new URL("../app/(shop)/customers/[[...view]]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /isCustomerView/);
  assert.match(src, /section-path/);
  assert.match(src, /export const dynamic\s*=\s*["']force-dynamic["']/);
  assert.match(src, /await params/);
  assert.match(src, /redirect\(\s*["']\/customers["']\s*\)/);
  assert.match(src, /parts\.length > 1\)\s*notFound\(\)/, "a third segment is not a page");
  assert.match(src, /!isCustomerView\(raw\)\)\s*notFound\(\)/, "an unknown child is not a page");
  assert.match(src, /raw === "all"\)\s*redirect\(/, "all is the same page as /customers");
  assert.doesNotMatch(src, /readSessionRole/, "both roles see both views: no role gate");
  assert.doesNotMatch(src, /<ShopUI\s*\/>/);
});

test("inventory page: Overview at /inventory, History child, overview redirects, rest 404", async () => {
  const src = await readFile(
    new URL("../app/(shop)/inventory/[[...view]]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /isInventoryView/);
  assert.match(src, /section-path/);
  assert.match(src, /export const dynamic\s*=\s*["']force-dynamic["']/);
  assert.match(src, /await params/);
  assert.match(src, /redirect\(\s*["']\/inventory["']\s*\)/);
  assert.match(src, /parts\.length > 1\)\s*notFound\(\)/, "a third segment is not a page");
  assert.match(src, /!isInventoryView\(raw\)\)\s*notFound\(\)/, "an unknown child is not a page");
  assert.match(src, /raw === "overview"\)\s*redirect\(/, "overview is the same page as /inventory");
  assert.doesNotMatch(src, /readSessionRole/, "both roles see both views: no role gate");
  assert.doesNotMatch(src, /<ShopUI\s*\/>/);
});
