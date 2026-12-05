/**
 * One-shot: compare unlocked shop chrome/labels on live vs local pg:dev.
 * Read-only (no state writes). Reads KMLABS_ACCESS_CODE from .env.local.
 * Writes test-data/_visual-compare.json — do not commit.
 */
import fs from "fs";
import path from "path";
import { chromium } from "@playwright/test";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const env = fs.readFileSync(path.join(root, ".env.local"), "utf8");
const code = (env.match(/^KMLABS_ACCESS_CODE=(.*)$/m) || [])[1]?.trim();
if (!code) throw new Error("KMLABS_ACCESS_CODE missing");

const LOCAL = process.env.LOCAL_URL || "http://localhost:3999";
const LIVE = process.env.LIVE_URL || "https://kmlabs.vercel.app";
const SECTIONS = [
  "Products",
  "Materials",
  "Calculator",
  "Quotation",
  "Customers",
  "Production",
  "Calendar",
];

function visible(el) {
  return el.evaluate((node) => {
    const s = getComputedStyle(node);
    if (s.display === "none" || s.visibility === "hidden") return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

function originOf(page) {
  return new URL(page.url()).origin;
}

async function pageFetch(page, urlPath, init) {
  return page.evaluate(
    async ({ urlPath: p, init: i }) => {
      const res = await fetch(p, {
        credentials: "same-origin",
        cache: "no-store",
        ...(i || {}),
      });
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return { ok: res.ok, status: res.status, body };
    },
    { urlPath, init },
  );
}

async function unlock(page, accessCode) {
  const origin = originOf(page);
  const stamp = await pageFetch(page, "/api/state/stamp");
  if (stamp.ok) return { already: true, stampOk: true, status: stamp.status };
  const posted = await pageFetch(page, "/api/session", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-kmlabs-code": accessCode,
    },
    body: JSON.stringify({ trust: false }),
  });
  await page.goto(`${origin}/products`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  const after = await pageFetch(page, "/api/state/stamp");
  return {
    already: false,
    posted: { ok: posted.ok, status: posted.status, role: posted.body?.role ?? null },
    stampOk: after.ok,
    status: after.status,
  };
}

async function snapSection(page, name) {
  const btn = page.getByRole("button", { name, exact: true }).first();
  if (await btn.count()) {
    await btn.click();
    await page.waitForTimeout(500);
  }
  return page.evaluate((section) => {
    const vis = (el) => {
      if (!el) return false;
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const text = (el) => (el?.innerText || "").replace(/\s+/g, " ").trim();
    const main = document.querySelector("main") || document.body;
    const nav = [...document.querySelectorAll("button, a")]
      .filter((el) => vis(el))
      .map((el) => text(el))
      .filter((t) =>
        /^(Products|Materials|Calculator|Quotation|Customers|Production|Calendar|Order form|3D Printing|Cricut|Laser|KMLabs)/i.test(
          t,
        ),
      );
    return {
      section,
      path: location.pathname,
      nav,
      headings: [...main.querySelectorAll("h1,h2,h3")].filter(vis).map((el) => text(el)).filter(Boolean),
      labels: [...main.querySelectorAll("label, th")]
        .filter(vis)
        .map((el) => text(el))
        .filter(Boolean)
        .slice(0, 50),
      primaryButtons: [...main.querySelectorAll("button")]
        .filter(vis)
        .map((el) => text(el))
        .filter((t) => t && t.length < 48)
        .filter((t, i, a) => a.indexOf(t) === i)
        .slice(0, 35),
      reactHosts: [...document.querySelectorAll('[id*="React"]')]
        .filter((el) => el.children.length)
        .map((el) => ({ id: el.id, preview: text(el).slice(0, 100) })),
      tableCols: [...main.querySelectorAll("table")]
        .filter(vis)
        .map((t) => [...t.querySelectorAll("thead th")].map((th) => text(th))),
      hasSidebar: !!document.querySelector("[data-sidebar], [data-slot=\"sidebar\"]"),
      mainStart: text(main).slice(0, 280),
      brand: text(document.querySelector("header h1, [data-slot=\"sidebar-header\"], .brand, h1")),
    };
  }, name);
}

async function snapPublic(page) {
  await page.goto(page.url().includes("localhost") ? `${LOCAL}/` : `${LIVE}/`, {
    waitUntil: "domcontentloaded",
  });
  // Prefer public surface
  const order = page.getByRole("button", { name: /order form/i });
  if (await order.count()) {
    await order.first().click();
    await page.waitForTimeout(400);
  }
  return page.evaluate(() => {
    const vis = (el) => {
      if (!el) return false;
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const text = (el) => (el?.innerText || "").replace(/\s+/g, " ").trim();
    return {
      path: location.pathname,
      headings: [...document.querySelectorAll("h1,h2,h3")].filter(vis).map((el) => text(el)),
      labels: [...document.querySelectorAll("label")].filter(vis).map((el) => text(el)),
      buttons: [...document.querySelectorAll("button")]
        .filter(vis)
        .map((el) => text(el))
        .filter((t) => t && t.length < 40)
        .slice(0, 15),
      preview: text(document.body).slice(0, 400),
    };
  });
}

async function captureSite(browser, base, accessCode, label) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  const publicSnap = await snapPublic(page);
  await page.goto(base + "/products", { waitUntil: "domcontentloaded" });
  const unlockInfo = await unlock(page, accessCode);
  await page.waitForTimeout(600);
  const sections = {};
  for (const name of SECTIONS) {
    sections[name] = await snapSection(page, name);
  }
  const calcExtras = await page.evaluate(() => {
    const vis = (el) => {
      if (!el) return false;
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const text = (el) => (el?.innerText || "").replace(/\s+/g, " ").trim();
    return [...document.querySelectorAll("button, a")]
      .filter((el) => vis(el) && /^(3D Printing|Cricut|Laser|Calculator)$/i.test(text(el)))
      .map((el) => text(el));
  });
  let role = null;
  try {
    const res = await pageFetch(page, "/api/session");
    role = res.ok ? (res.body?.role ?? null) : null;
  } catch {
    role = null;
  }
  await context.close();
  return { label, base, unlock: unlockInfo, role, publicSnap, sections, calcExtras };
}

function diffArrays(a = [], b = []) {
  const as = new Set(a);
  const bs = new Set(b);
  return {
    onlyLocal: [...as].filter((x) => !bs.has(x)),
    onlyLive: [...bs].filter((x) => !as.has(x)),
  };
}

const browser = await chromium.launch({
  headless: true,
  channel: process.env.PW_CHANNEL || "chrome",
});
try {
  const localCode = "test";
  const [local, live] = await Promise.all([
    captureSite(browser, LOCAL, localCode, "local"),
    captureSite(browser, LIVE, code, "live"),
  ]);

  const comparison = {
    generatedAt: new Date().toISOString(),
    note: "Structure/labels only — row data will differ (PGlite copy vs production).",
    localRole: local.role,
    liveRole: live.role,
    localUnlock: local.unlock,
    liveUnlock: live.unlock,
    public: {
      local: local.publicSnap,
      live: live.publicSnap,
      labelDiff: diffArrays(local.publicSnap.labels, live.publicSnap.labels),
      headingDiff: diffArrays(local.publicSnap.headings, live.publicSnap.headings),
    },
    calcExtras: { local: local.calcExtras, live: live.calcExtras },
    sections: {},
  };

  for (const name of SECTIONS) {
    const L = local.sections[name];
    const R = live.sections[name];
    comparison.sections[name] = {
      paths: { local: L.path, live: R.path },
      hasSidebar: { local: L.hasSidebar, live: R.hasSidebar },
      reactHosts: { local: L.reactHosts.map((h) => h.id), live: R.reactHosts.map((h) => h.id) },
      headingDiff: diffArrays(L.headings, R.headings),
      labelDiff: diffArrays(L.labels, R.labels),
      buttonDiff: diffArrays(L.primaryButtons, R.primaryButtons),
      tableCols: { local: L.tableCols, live: R.tableCols },
      nav: { local: L.nav, live: R.nav },
      mainStart: { local: L.mainStart, live: R.mainStart },
    };
  }

  const outPath = path.join(root, "test-data/_visual-compare.json");
  fs.writeFileSync(outPath, JSON.stringify(comparison, null, 2), "utf8");
  console.log(
    JSON.stringify(
      {
        wrote: outPath,
        localUnlock: local.unlock,
        liveUnlock: live.unlock,
        localRole: local.role,
        liveRole: live.role,
        publicLabelOnlyLocal: comparison.public.labelDiff.onlyLocal,
        publicLabelOnlyLive: comparison.public.labelDiff.onlyLive,
        sectionSummary: Object.fromEntries(
          SECTIONS.map((name) => [
            name,
            {
              sidebar: comparison.sections[name].hasSidebar,
              reactLocal: comparison.sections[name].reactHosts.local,
              reactLive: comparison.sections[name].reactHosts.live,
              onlyLocalHeadings: comparison.sections[name].headingDiff.onlyLocal,
              onlyLiveHeadings: comparison.sections[name].headingDiff.onlyLive,
              onlyLocalLabels: comparison.sections[name].labelDiff.onlyLocal.slice(0, 12),
              onlyLiveLabels: comparison.sections[name].labelDiff.onlyLive.slice(0, 12),
            },
          ]),
        ),
        calcExtras: comparison.calcExtras,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  for (const f of [
    "test-data/_tmp-live-session.cookie",
    "test-data/_tmp-live-session.meta.json",
    "test-data/_tmp-live-session.parsed.json",
    "test-data/_tmp-cdp-cookie.json",
    "test-data/_tmp-cdp-params.json",
  ]) {
    try {
      fs.unlinkSync(path.join(root, f));
    } catch {
      /* ignore */
    }
  }
}
