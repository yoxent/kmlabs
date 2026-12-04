import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { APP_CSS_LAYER } from "../scripts/prebuild.mjs";

/* The shop sheet used to be injected unlayered, so it beat every Tailwind
   utility regardless of specificity. The peels compensated with `!` escapes.
   These tests pin the wrapper in the ONE place it is applied, because the
   generated sheet is what the browser reads. */

test("the layer sits between base and utilities in Tailwind's order", async () => {
  const tailwindCss = await readFile("node_modules/tailwindcss/index.css", "utf8");
  const match = tailwindCss.match(/@layer\s+([^;]+);/);
  assert.ok(match, "Tailwind index.css must declare @layer order");
  const layers = match[1].split(",").map((s) => s.trim());
  const layerIndex = layers.indexOf(APP_CSS_LAYER);
  assert.ok(layerIndex >= 0, APP_CSS_LAYER + " must appear in Tailwind's @layer declaration");
  const baseIndex = layers.indexOf("base");
  const utilitiesIndex = layers.indexOf("utilities");
  assert.ok(
    layerIndex > baseIndex && layerIndex < utilitiesIndex,
    "the shop sheet must beat preflight but lose to utilities",
  );
});

test("generated globals.css wraps the shop sheet in the layer", async () => {
  const css = await readFile("app/globals.css", "utf8");
  const open = "@layer " + APP_CSS_LAYER + " {";
  const at = css.indexOf(open);
  assert.ok(at > 0, "the shop sheet must be wrapped in " + open);

  /* The wrapper must open before the first shop rule and close after the last.
     Measuring the span, not just the presence of the token, is what makes this
     a guard: a stray wrapper around an empty block would pass a presence check. */
  const braceOpen = at + open.length - 1;
  let depth = 0;
  let close = -1;
  for (let i = braceOpen; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  assert.ok(close > braceOpen, "the layer wrapper must have a matching close brace");

  const shopRoot = css.indexOf("--km-accent");
  assert.ok(
    shopRoot > braceOpen && shopRoot < close,
    "shop :root sits inside the wrapper",
  );

  for (const decl of ["--text-xs:11px", "--text-sm:12.5px", "--text-md:14px"]) {
    const declAt = css.indexOf(decl);
    assert.ok(declAt > braceOpen && declAt < close, decl + " must be inside the wrapper");
  }

  /* `.back-to-top` also appears in the shop payload; indexOf would hit that copy
     inside the wrapper and prove nothing about the shell rules in shadcn.css. */
  const shellBackToTop = css.lastIndexOf(".back-to-top");
  assert.ok(
    shellBackToTop > close,
    "the shell's own rules stay outside the wrapper",
  );

  const themeInline = css.indexOf("@theme inline");
  assert.ok(themeInline > close, "@theme inline stays outside the wrapper");
});

test("the source HTML is not wrapped, so the layer is applied in exactly one place", async () => {
  const html = await readFile("webapp/index.html", "utf8");
  const styleOpen = html.indexOf("<style>");
  const styleClose = html.indexOf("</style>");
  assert.ok(styleOpen >= 0, "webapp/index.html must contain <style>");
  assert.ok(styleClose > styleOpen, "webapp/index.html must contain </style> after <style>");
  const style = html.slice(styleOpen, styleClose);
  assert.ok(style.length > 0, "style block slice must be non-empty");
  assert.doesNotMatch(
    style,
    /@layer\s+[\w-]+\s*\{/,
    "webapp/index.html must stay a plain stylesheet — prebuild applies the layer",
  );
});
