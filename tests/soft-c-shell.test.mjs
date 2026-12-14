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

test("shell CSS hides vanilla topbar under data-shop-shell", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /html\[data-shop-shell="1"\]\s*header\.topbar/);
});

test("AppSidebar uses floating Orbyn brand shape", async () => {
  const src = await readFile(
    new URL("../components/shop/app-sidebar.tsx", import.meta.url),
    "utf8",
  );
  const appearance = await readFile(
    new URL("../lib/appearance.mjs", import.meta.url),
    "utf8",
  );
  assert.match(src, /useAppearance/);
  assert.match(src, /appearance\.sidebar === "inset" \|\| appearance\.sidebar === "sidebar"/);
  assert.match(src, /: "floating"/);
  assert.match(appearance, /sidebar:\s*"floating"/);
  assert.match(src, /size="lg"/);
  assert.match(src, /KMLabs/);
});

test("AppHeader is h-16 with shop actions", async () => {
  const src = await readFile(
    new URL("../components/shop/app-header.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /h-16/);
  assert.match(src, /app-header-bar/);
  assert.match(src, /px-3 md:px-4/);
  assert.match(src, /storeBack/);
  assert.match(src, /ThemeCustomizer/);
  /* Mode lives in Customize only — no duplicate Light/Dark/System in the header. */
  assert.doesNotMatch(src, /Color theme/);
  assert.doesNotMatch(src, /data-theme-value/);
});

test("centered content constrains the header bar with app-main", async () => {
  const css = await readFile(new URL("../styles/shadcn.css", import.meta.url), "utf8");
  assert.match(
    css,
    /html\[data-content="centered"\] \.app-main,\s*html\[data-content="centered"\] \.app-header-bar/,
  );
});

test("AppScript marks the document for the shop shell", async () => {
  const src = await readFile(new URL("../app/AppScript.tsx", import.meta.url), "utf8");
  assert.match(src, /dataset\.shopShell\s*=\s*["']1["']/);
});

/* The reload gate is source-only: a dropped condition still compiles and the
   loss shows up as one lost draft, not a red build. Pin the three holds, the
   fields that count as text, and the overlay selector, so a later edit that
   removes one has to remove an assertion on purpose. */
test("AppScript reload gate holds on unsaved sync, text field and overlay", async () => {
  const src = await readFile(new URL("../app/AppScript.tsx", import.meta.url), "utf8");
  assert.match(
    src,
    /return unsavedEdit\(\) \|\| fieldInProgress\(document\.activeElement\) \|\| overlayOpen\(\)/,
  );

  // Unsaved sync: the dirty flag, read from the bridge, not from a local copy.
  assert.match(src, /sync\?\.dirty/);
  assert.match(src, /return res\?\.flag !== false/);
  // No bridge means no draft in this tab; holding would trap a failed blob.
  assert.match(src, /typeof dirty !== "function"\) return false/);

  // Focused text field: textarea, text-like input, contenteditable.
  assert.match(src, /el\.tagName === "TEXTAREA"/);
  assert.match(src, /TEXT_ENTRY\.has\(\(el as HTMLInputElement\)\.type\.toLowerCase\(\)\)/);
  assert.match(src, /isContentEditable === true/);
  for (const type of ["text", "search", "email", "password", "number", "date"]) {
    assert.match(src, new RegExp(`"${type}"`), `TEXT_ENTRY must keep ${type}`);
  }

  // Open overlay: blob modal shells plus Base UI sheets, judged by a painted box.
  assert.match(
    src,
    /querySelectorAll\("\.modal-overlay[^"]*\[role='dialog'\]"\)/,
  );
  assert.match(src, /getClientRects\(\)\.length > 0/);

  // The gate is what the 2 s retry loop asks, not a function nobody calls.
  assert.match(src, /if \(holdReload\(\)\)/);
  assert.match(src, /window\.setTimeout\(check, 2000\)/);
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

test("AppSidebar nests Calculator children", async () => {
  const src = await readFile(
    new URL("../components/shop/app-sidebar.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /Collapsible|SidebarMenuSub/);
  assert.match(src, /3D Printing|cricut|Cricut/);
  assert.match(src, /getRole|subscribeRole/);
  assert.match(src, /requestCalculatorKind/);
});

test("shop-nav lists calculator children", async () => {
  const src = await readFile(
    new URL("../components/shop/shop-nav.ts", import.meta.url),
    "utf8",
  );
  assert.match(src, /CALCULATOR_NAV_CHILDREN|cricut|laser/);
});

test("blob wires calculator kind, role, and paths", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /requestCalculatorKind/);
  assert.match(html, /getRole|shopAccessRole/);
  assert.match(html, /pathForCalculator/);
  assert.match(html, /refreshSessionRole/);
});

test("shop shell mounts 3D peel vs placeholder by kind", async () => {
  const src = await readFile(
    new URL("../components/shop/shop-shell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /CalculatorPlaceholderPanel/);
  assert.match(src, /calculatorKind === "3d"/);
  assert.match(src, /calculatorKind === "cricut"|calculatorKind === "laser"/);
  assert.match(src, /calculatorReact\s*\|\|\s*calculatorPlaceholder/);
  assert.match(src, /calculatorReactLayer/);
});

test("AppSidebar avoids node:crypto access-role import", async () => {
  const src = await readFile(
    new URL("../components/shop/app-sidebar.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /calculator-access\.mjs/);
  assert.doesNotMatch(src, /access-role\.mjs/);
});
