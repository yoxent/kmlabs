import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("root page redirects to /products", async () => {
  const src = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(src, /redirect\(\s*["']\/products["']\s*\)/);
});

test("section page validates with section-path and calls notFound", async () => {
  const src = await readFile(
    new URL("../app/[section]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /isShopSection/);
  assert.match(src, /notFound/);
  assert.match(src, /section-path/);
  assert.match(src, /export const dynamic\s*=\s*["']force-dynamic["']/);
  assert.match(src, /await params/);
  assert.match(src, /<ShopUI\s*\/>/);
});

test("shop-ui holds the shared shop shell", async () => {
  const src = await readFile(new URL("../app/shop-ui.tsx", import.meta.url), "utf8");
  assert.match(src, /appMarkup/);
  assert.match(src, /AppScript/);
  assert.match(src, /dangerouslySetInnerHTML/);
});