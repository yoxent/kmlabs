import test from "node:test";
import assert from "node:assert/strict";

import {
  APPEARANCE_KEY,
  DEFAULT_APPEARANCE,
  THEME_KEY,
  accentVars,
  appearanceBootSource,
  appearanceConfigText,
  applyAppearance,
  normalizeAppearance,
  readAppearance,
  writeAppearance,
} from "../lib/appearance.mjs";

function storage(seed = {}) {
  const bag = new Map(Object.entries(seed));
  return {
    getItem(key) {
      return bag.has(key) ? bag.get(key) : null;
    },
    setItem(key, value) {
      bag.set(key, String(value));
    },
  };
}

function root() {
  const props = new Map();
  const classes = new Set();
  const dataset = {};
  return {
    dataset,
    classList: {
      toggle(name, on) {
        if (on) classes.add(name);
        else classes.delete(name);
      },
    },
    style: {
      colorScheme: "",
      setProperty(name, value) {
        props.set(name, value);
      },
      removeProperty(name) {
        props.delete(name);
      },
    },
    classes,
    props,
  };
}

test("default appearance is Light, Neutral, 0.65, Inter, floating, icon, full width", () => {
  assert.deepEqual(DEFAULT_APPEARANCE, {
    mode: "light",
    accent: "neutral",
    radius: "0.65",
    font: "inter",
    sidebar: "floating",
    collapse: "icon",
    content: "full",
  });
  const el = root();
  applyAppearance(el, {}, false);
  assert.equal(el.props.get("--primary"), "oklch(0.205 0 0)");
  assert.equal(el.props.get("--radius"), "0.65rem");
  assert.match(el.props.get("--font-sans"), /--font-inter/);
  assert.equal(el.dataset.font, "inter");
  assert.equal(el.classes.has("dark"), false);
  assert.equal(el.dataset.content, undefined);
  const text = appearanceConfigText(DEFAULT_APPEARANCE, false);
  assert.match(text, /stored on this device only/);
  assert.match(text, /--radius: 0\.65rem/);
  assert.match(text, /variant="floating" collapsible="icon"/);
  assert.match(text, /content layout: full/);
  assert.deepEqual(readAppearance(storage()), DEFAULT_APPEARANCE);
});

test("blue accent writes the same primary in light and dark", () => {
  const light = accentVars("blue", false);
  const dark = accentVars("blue", true);
  assert.equal(light.primary, "oklch(0.58 0.22 264)");
  assert.deepEqual(light, dark);
  const text = appearanceConfigText({ ...DEFAULT_APPEARANCE, accent: "blue", radius: "0.65" }, false);
  assert.match(text, /--primary: oklch\(0\.58 0\.22 264\)/);
  assert.match(text, /--radius: 0\.65rem/);
  assert.doesNotMatch(text, /\/api\/|fetch\(/);
});

test("neutral accent flips with the color scheme", () => {
  assert.equal(accentVars("neutral", false).primary, "oklch(0.205 0 0)");
  assert.equal(accentVars("neutral", true).primary, "oklch(0.922 0 0)");
});

test("appearance is stored locally and ignores junk", () => {
  const mem = storage({
    [APPEARANCE_KEY]: JSON.stringify({
      accent: "nope",
      radius: "0.5",
      sidebar: "inset",
      collapse: "offcanvas",
      content: "centered",
      font: "serif",
    }),
    [THEME_KEY]: "dark",
  });
  const read = readAppearance(mem);
  assert.equal(read.accent, "neutral");
  assert.equal(read.radius, "0.5");
  assert.equal(read.mode, "dark");
  assert.equal(read.sidebar, "inset");
  const written = writeAppearance(mem, { ...read, accent: "rose" });
  assert.equal(written.accent, "rose");
  assert.equal(JSON.parse(mem.getItem(APPEARANCE_KEY)).accent, "rose");
  assert.equal(mem.getItem(THEME_KEY), "dark");
  assert.deepEqual(normalizeAppearance({ mode: "nope", content: "centered" }).mode, "light");
});

/* One word per mode, the same word in both switches: the sheet and the vanilla
   radiogroup are one choice, and "Auto" did not say which signal it followed. */
test("the mode chips say Light, Dark and System, the vanilla switch's words", async () => {
  const { readFile } = await import("node:fs/promises");
  const sheet = await readFile(new URL("../components/shop/theme-customizer.tsx", import.meta.url), "utf8");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const labels = [...sheet.matchAll(/\["(light|dark|system)", "([^"]+)",/g)].map((m) => m[2]);
  assert.deepEqual(labels, ["Light", "Dark", "System"]);
  assert.doesNotMatch(sheet, /"Auto"/, "the old word is gone");
  for (const word of ["Light", "Dark", "System"]) {
    assert.match(
      html,
      new RegExp(`data-theme-value="${word.toLowerCase()}"[^>]*>${word}<`),
      "the vanilla switch says " + word,
    );
  }
});

test("boot script reads local storage and does not call the shop", () => {
  const src = appearanceBootSource();
  assert.match(src, new RegExp(APPEARANCE_KEY));
  assert.match(src, /oklch\(0\.58 0\.22 264\)/);
  assert.doesNotMatch(src, /\/api\/|fetch\(|POSTGRES/);
});

test("centered content and font land on the document element", () => {
  const el = root();
  applyAppearance(
    el,
    { ...DEFAULT_APPEARANCE, content: "centered", font: "serif", radius: "0" },
    true,
  );
  assert.equal(el.dataset.content, "centered");
  assert.equal(el.dataset.font, "serif");
  assert.equal(el.props.get("--radius"), "0rem");
  assert.match(el.props.get("--font-sans"), /ui-serif/);
  applyAppearance(el, DEFAULT_APPEARANCE, false);
  assert.equal(el.dataset.content, undefined);
  assert.equal(el.dataset.font, "inter");
  assert.match(el.props.get("--font-sans"), /--font-inter/);
});
