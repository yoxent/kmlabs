import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("client exposes __kmlabsShop bridge", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /__kmlabsShop/);
  assert.match(html, /requestSection/);
  assert.match(html, /getSection/);
  assert.match(html, /subscribe/);
  assert.match(html, /requestShopSection/);
  assert.match(html, /notifyShopSection/);
  assert.match(html, /isUnlocked/);
  assert.match(html, /subscribeUnlocked/);
  assert.match(html, /notifyShopUnlocked/);
});

test("shop shell withholds sidebar until unlock", async () => {
  const src = await readFile(
    new URL("../components/shop/shop-shell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /isUnlocked|subscribeUnlocked|useShopUnlocked/);
  assert.match(src, /unlocked\s*\?\s*<AppSidebar/);
});

test("shell CSS hides tabbarShell under data-shop-shell", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /data-shop-shell/);
  assert.match(html, /html\[data-shop-shell="1"\]\s*#tabbarShell/);
});

test("AppScript marks the document for the shop shell", async () => {
  const src = await readFile(new URL("../app/AppScript.tsx", import.meta.url), "utf8");
  assert.match(src, /dataset\.shopShell\s*=\s*["']1["']/);
});

test("shop layout wraps ShopUI in ShopShell", async () => {
  const src = await readFile(
    new URL("../app/(shop)/layout.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /ShopShell/);
  assert.match(src, /ShopUI/);
});

test("shop-nav covers every Stage A section", async () => {
  const { SHOP_SECTIONS } = await import("../lib/section-path.mjs");
  const src = await readFile(
    new URL("../components/shop/shop-nav.ts", import.meta.url),
    "utf8",
  );
  for (const id of SHOP_SECTIONS) {
    assert.match(src, new RegExp(`id:\\s*"${id}"`));
  }
});

test("pglite copy includes hooks for the shadcn sidebar", async () => {
  const src = await readFile(new URL("../scripts/pglite-dev.mjs", import.meta.url), "utf8");
  assert.match(src, /COPY\s*=\s*\[[^\]]*["']hooks["']/s);
});
