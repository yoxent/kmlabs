/** Device-local shop chrome. Never written to app state. */

export const THEME_KEY = "kmlabs-theme";
export const APPEARANCE_KEY = "kmlabs-appearance";

/* Ledger Desk north star: Inter on paper (light). Customize still overrides
   per device; Reset returns here. */
export const DEFAULT_APPEARANCE = {
  mode: "light",
  accent: "neutral",
  radius: "0.65",
  font: "inter",
  sidebar: "floating",
  collapse: "icon",
  content: "full",
};

const MODES = ["light", "dark", "system"];
const ACCENT_IDS = ["neutral", "blue", "violet", "green", "teal", "amber", "orange", "rose"];
const RADII = ["0", "0.3", "0.5", "0.65", "0.75", "1"];
const FONTS = ["inter", "geist", "system", "serif", "mono"];
const SIDEBARS = ["inset", "sidebar", "floating"];
const COLLAPSES = ["icon", "offcanvas"];
const CONTENTS = ["full", "centered"];

/** Swatch shown on the chip. Neutral and the colored accents override --primary. */
export const ACCENT_SWATCH = {
  neutral: "oklch(0.45 0 0)",
  blue: "oklch(0.6 0.2 264)",
  violet: "oklch(0.61 0.22 292)",
  green: "oklch(0.62 0.17 152)",
  teal: "oklch(0.64 0.12 195)",
  amber: "oklch(0.77 0.16 70)",
  orange: "oklch(0.67 0.2 42)",
  rose: "oklch(0.64 0.24 16)",
};

const COLORED = {
  blue: ["oklch(0.58 0.22 264)", "oklch(0.985 0 0)"],
  violet: ["oklch(0.61 0.22 292)", "oklch(0.985 0 0)"],
  green: ["oklch(0.58 0.16 152)", "oklch(0.985 0 0)"],
  teal: ["oklch(0.58 0.11 195)", "oklch(0.985 0 0)"],
  amber: ["oklch(0.77 0.15 70)", "oklch(0.245 0.03 70)"],
  orange: ["oklch(0.64 0.2 42)", "oklch(0.985 0 0)"],
  rose: ["oklch(0.62 0.24 16)", "oklch(0.985 0 0)"],
};

export const FONT_STACK = {
  inter: 'var(--font-inter), ui-sans-serif, system-ui, sans-serif',
  geist: 'var(--font-geist), ui-sans-serif, system-ui, sans-serif',
  system: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
  mono: 'var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace',
};

const ACCENT_PROPS = ["--primary", "--primary-foreground", "--ring", "--sidebar-primary", "--sidebar-ring"];

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

export function normalizeAppearance(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    mode: oneOf(src.mode, MODES, DEFAULT_APPEARANCE.mode),
    accent: oneOf(src.accent, ACCENT_IDS, DEFAULT_APPEARANCE.accent),
    radius: oneOf(src.radius, RADII, DEFAULT_APPEARANCE.radius),
    font: oneOf(src.font, FONTS, DEFAULT_APPEARANCE.font),
    sidebar: oneOf(src.sidebar, SIDEBARS, DEFAULT_APPEARANCE.sidebar),
    collapse: oneOf(src.collapse, COLLAPSES, DEFAULT_APPEARANCE.collapse),
    content: oneOf(src.content, CONTENTS, DEFAULT_APPEARANCE.content),
  };
}

export function isDarkMode(mode, matchesDark) {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return !!matchesDark;
}

/** CSS variables for an accent. `shop` keeps the stylesheet primary. */
export function accentVars(accent, dark) {
  if (accent === "shop" || !ACCENT_IDS.includes(accent)) return null;
  if (accent === "neutral") {
    return dark
      ? {
          primary: "oklch(0.922 0 0)",
          foreground: "oklch(0.205 0 0)",
          ring: "oklch(0.556 0 0)",
        }
      : {
          primary: "oklch(0.205 0 0)",
          foreground: "oklch(0.985 0 0)",
          ring: "oklch(0.708 0 0)",
        };
  }
  const pair = COLORED[accent];
  if (!pair) return null;
  return { primary: pair[0], foreground: pair[1], ring: pair[0] };
}

function setProp(style, name, value) {
  if (value) style.setProperty(name, value);
  else style.removeProperty(name);
}

export function applyAppearance(root, pref, matchesDark) {
  const next = normalizeAppearance(pref);
  const dark = isDarkMode(next.mode, matchesDark);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  const accent = accentVars(next.accent, dark);
  if (!accent) {
    for (const prop of ACCENT_PROPS) root.style.removeProperty(prop);
  } else {
    setProp(root.style, "--primary", accent.primary);
    setProp(root.style, "--primary-foreground", accent.foreground);
    setProp(root.style, "--ring", accent.ring);
    setProp(root.style, "--sidebar-primary", accent.primary);
    setProp(root.style, "--sidebar-ring", accent.ring);
  }
  setProp(root.style, "--radius", next.radius ? `${next.radius}rem` : "");
  setProp(root.style, "--font-sans", next.font ? FONT_STACK[next.font] : "");
  if (next.content === "centered") root.dataset.content = "centered";
  else delete root.dataset.content;
  if (next.font) root.dataset.font = next.font;
  else delete root.dataset.font;
  return next;
}

export function appearanceConfigText(pref, matchesDark) {
  const next = normalizeAppearance(pref);
  const dark = isDarkMode(next.mode, matchesDark);
  const lines = ["/* KMLabs theme — stored on this device only. */", ":root {"];
  if (next.radius) lines.push(`  --radius: ${next.radius}rem;`);
  const accent = accentVars(next.accent, dark);
  if (accent) {
    lines.push(`  --primary: ${accent.primary};`);
    lines.push(`  --primary-foreground: ${accent.foreground};`);
    lines.push(`  --ring: ${accent.ring};`);
    lines.push(`  --sidebar-primary: ${accent.primary};`);
    lines.push(`  --sidebar-ring: ${accent.ring};`);
  }
  if (next.font) lines.push(`  --font-sans: ${FONT_STACK[next.font]};`);
  lines.push("}");
  lines.push("");
  lines.push(`/* <Sidebar variant="${next.sidebar}" collapsible="${next.collapse}" /> */`);
  lines.push(`/* content layout: ${next.content} */`);
  return lines.join("\n");
}

function memory() {
  const bag = new Map();
  return {
    getItem(key) {
      return bag.has(key) ? bag.get(key) : null;
    },
    setItem(key, value) {
      bag.set(key, String(value));
    },
  };
}

function browserStorage() {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    /* private mode */
  }
  return memory();
}

export function readAppearance(storage) {
  const store = storage || browserStorage();
  let parsed = {};
  try {
    const raw = store.getItem(APPEARANCE_KEY);
    if (raw) parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }
  const next = normalizeAppearance(parsed);
  try {
    const mode = store.getItem(THEME_KEY);
    if (MODES.includes(mode)) next.mode = mode;
  } catch {
    /* ignore */
  }
  return next;
}

export function writeAppearance(storage, pref) {
  const store = storage || browserStorage();
  const next = normalizeAppearance(pref);
  store.setItem(APPEARANCE_KEY, JSON.stringify(next));
  store.setItem(THEME_KEY, next.mode);
  return next;
}

let current = null;
const listeners = new Set();

export function getAppearance() {
  if (!current) current = readAppearance();
  return current;
}

export function replaceAppearance(pref) {
  current = writeAppearance(browserStorage(), pref);
  if (typeof document !== "undefined") {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyAppearance(document.documentElement, current, dark);
  }
  for (const fn of listeners) fn();
  return current;
}

export function patchAppearance(patch) {
  return replaceAppearance({ ...getAppearance(), ...patch });
}

export function subscribeAppearance(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function bindAppearance() {
  current = readAppearance();
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const paint = () => applyAppearance(document.documentElement, getAppearance(), mq.matches);
  paint();
  for (const fn of listeners) fn();
  const onScheme = () => {
    if (getAppearance().mode === "system") paint();
  };
  mq.addEventListener("change", onScheme);
  return () => mq.removeEventListener("change", onScheme);
}

export function appearanceBootSource() {
  const data = JSON.stringify({
    colored: COLORED,
    neutral: {
      light: { primary: "oklch(0.205 0 0)", foreground: "oklch(0.985 0 0)", ring: "oklch(0.708 0 0)" },
      dark: { primary: "oklch(0.922 0 0)", foreground: "oklch(0.205 0 0)", ring: "oklch(0.556 0 0)" },
    },
    fonts: FONT_STACK,
    defaults: DEFAULT_APPEARANCE,
  });
  return `(function(){try{
var DATA=${data};
var theme=localStorage.getItem(${JSON.stringify(THEME_KEY)})||"system";
var raw=localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)});
var pref={};
try{if(raw)pref=JSON.parse(raw)||{};}catch(err){pref={};}
var fallback=DATA.defaults;
Object.keys(fallback).forEach(function(k){if(pref[k]==null||pref[k]===""||pref[k]==="shop")pref[k]=fallback[k];});
if(theme==="light"||theme==="dark"||theme==="system")pref.mode=theme;
var h=document.documentElement;
function dark(){return pref.mode==="dark"||(pref.mode!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);}
function setProp(name,value){if(value)h.style.setProperty(name,value);else h.style.removeProperty(name);}
function paint(){
  var d=dark();
  h.classList.toggle("dark",d);
  h.style.colorScheme=d?"dark":"light";
  var accent=pref.accent;
  var vars=null;
  if(accent==="neutral")vars=d?DATA.neutral.dark:DATA.neutral.light;
  else if(DATA.colored[accent]){var pair=DATA.colored[accent];vars={primary:pair[0],foreground:pair[1],ring:pair[0]};}
  if(!vars){["--primary","--primary-foreground","--ring","--sidebar-primary","--sidebar-ring"].forEach(function(p){h.style.removeProperty(p);});}
  else{setProp("--primary",vars.primary);setProp("--primary-foreground",vars.foreground);setProp("--ring",vars.ring);setProp("--sidebar-primary",vars.primary);setProp("--sidebar-ring",vars.ring);}
  setProp("--radius",pref.radius?pref.radius+"rem":"");
  setProp("--font-sans",pref.font&&DATA.fonts[pref.font]?DATA.fonts[pref.font]:"");
  if(pref.font)h.dataset.font=pref.font;else delete h.dataset.font;
  if(pref.content==="centered")h.dataset.content="centered";else delete h.dataset.content;
}
paint();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change",function(){if(pref.mode==="system")paint();});
}catch(e){}})();`;
}
