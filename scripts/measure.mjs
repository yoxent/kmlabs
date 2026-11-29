/* Measure what a page actually renders, not what its markup implies.

   Why this exists: "it looks misaligned" cannot be settled by reading CSS. This
   session needed three answers of that kind, and each one was improvised by hand:
   the four Customers cards' labels had to share a top edge, the digit inside the
   flag circle sat 1.16px above the circle's centre, and the cost note had to wrap
   inside its card. The first two were only found by measuring pixels; reading the
   box geometry said "centred" both times and was wrong once.

   Deliberately dependency-free. It drives the Chrome already on the machine over
   the DevTools Protocol, so the renderer is the one the shop actually looks at —
   Playwright would download its own Chromium, whose font metrics could differ from
   the browser someone is judging by eye.

   It reads a page and never writes to the shop. The one request it makes is the
   session exchange that unlocks the app, which is the same request the unlock form
   makes.

     node scripts/measure.mjs cards            # do the summary cards share a text origin?
     node scripts/measure.mjs ink              # is the glyph ink centred in its circle?
     node scripts/measure.mjs note             # does the cost note fit its card?
     node scripts/measure.mjs all              # every check
     node scripts/measure.mjs cards --url http://localhost:3000 --code test
     node scripts/measure.mjs cards --json

   Exit code is 1 when a check fails, so it can gate a change. */

import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

/* ---------------- args ---------------- */

const argv = process.argv.slice(2);
const jsonOut = argv.includes("--json");
const flag = (name, fallback) => {
  const at = argv.indexOf(name);
  return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
};
const commands = argv.filter((a) => !a.startsWith("--") && !/^http|^test$|^localhost/.test(a));
const URL_ARG = flag("--url", "http://localhost:3999/");
const CODE = flag("--code", "test");
const TAB = flag("--tab", "customers");
const TOLERANCE = Number(flag("--tolerance", "0.25"));

/* ---------------- chrome over CDP ---------------- */

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe"),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

function findChrome() {
  const found = CHROME_CANDIDATES.filter((p) => p && existsSync(p));
  if (!found.length) {
    throw new Error(
      "no Chrome or Edge found. Point at one with --chrome <path>, or install Chrome.\n"
      + "This script deliberately does not download its own browser: the point is to\n"
      + "measure the renderer the shop is actually looked at in.",
    );
  }
  return flag("--chrome", found[0]);
}

async function launch() {
  const exe = findChrome();
  const userDir = await mkdtemp(join(tmpdir(), "kmlabs-measure-"));
  const child = spawn(exe, [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--hide-scrollbars",
    /* A fixed window keeps layout deterministic between runs. */
    "--window-size=1280,900",
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });

  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Chrome did not report a DevTools endpoint in 20s")), 20000);
    child.stderr.on("data", (buf) => {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf.toString());
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on("exit", (code) => { clearTimeout(timer); reject(new Error(`Chrome exited with ${code}`)); });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error("could not open the DevTools socket"));
  });

  let nextId = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
    else resolve(msg.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const msg = { id: ++nextId, method, params };
    if (sessionId) msg.sessionId = sessionId;
    pending.set(msg.id, { resolve, reject });
    ws.send(JSON.stringify(msg));
  });

  const close = async () => {
    try { ws.close(); } catch {}
    try { child.kill(); } catch {}
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
  };

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);

  /* One evaluate helper, returning the value rather than a protocol envelope. */
  const evaluate = async (expression) => {
    const res = await send("Runtime.evaluate", {
      expression: `(() => { ${expression} })()`,
      returnByValue: true,
      awaitPromise: true,
    }, sessionId);
    if (res.exceptionDetails) {
      throw new Error("page evaluated an error: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    }
    return res.result.value;
  };

  const navigate = async (url) => {
    const loaded = new Promise((resolve) => {
      const onMsg = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
          ws.removeEventListener("message", onMsg);
          resolve();
        }
      };
      ws.addEventListener("message", onMsg);
      setTimeout(() => { ws.removeEventListener("message", onMsg); resolve(); }, 15000);
    });
    await send("Page.navigate", { url }, sessionId);
    await loaded;
  };

  const screenshot = async (clip, scale) => {
    const res = await send("Page.captureScreenshot", {
      format: "png",
      clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale },
    }, sessionId);
    return Buffer.from(res.data, "base64");
  };

  const setViewport = async (width, height) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width, height, deviceScaleFactor: 1, mobile: false,
    }, sessionId);
  };
  const clearViewport = async () => {
    await send("Emulation.clearDeviceMetricsOverride", {}, sessionId);
  };

  return { evaluate, navigate, screenshot, setViewport, clearViewport, close };
}

/* ---------------- PNG decode, for the pixel measurements ----------------
   A small non-interlaced PNG reader. Node has no image decoding built in and the
   alternative is a dependency for one function; this handles what CDP produces
   (8-bit RGB or RGBA). */

function decodePng(buf) {
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (bitDepth !== 8) throw new Error(`unsupported PNG bit depth ${bitDepth}`);
      if (data[12] !== 0) throw new Error("interlaced PNG is not supported");
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`unsupported PNG colour type ${colorType}`);
  const bpp = channels;
  const stride = width * bpp;
  const out = Buffer.alloc(width * height * bpp);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
  }
  return {
    width,
    height,
    pixel: (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const i = (y * width + x) * bpp;
      return [out[i], out[i + 1], out[i + 2]];
    },
  };
}

/* ---------------- opening the shop ---------------- */

async function openShop(page) {
  await page.navigate(URL_ARG);

  const ready = await page.evaluate(`
    return typeof window.KM === "object" && window.KM !== null;
  `);
  if (!ready) {
    /* The gate screen is a normal first state, not a failure: the app script has
       not been started yet, so window.KM is absent until the session exists. */
    const gated = await page.evaluate(`
      return !!document.getElementById("gate") || /Access code/i.test(document.body.innerText || "");
    `);
    if (!gated) {
      throw new Error(
        `${URL_ARG} did not start the shop (window.KM is absent).\n`
        + `Is the dev server on ${URL_ARG} running?`,
      );
    }
  }

  /* The unlock form is in the way on a first visit. The session route accepts the
     code as a header, so the page never has to be typed into — but the cookie has
     to belong to this browser, hence doing it from inside the page. */
  const unlocked = await page.evaluate(`
    return fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json", "x-kmlabs-code": ${JSON.stringify(CODE)} },
      body: JSON.stringify({ trust: false }),
    }).then((r) => r.ok).catch(() => false);
  `);
  if (!unlocked) {
    throw new Error(
      `could not unlock ${URL_ARG} with the code "${CODE}".\n`
      + "Pass the right one with --code <code>.",
    );
  }

  /* A fresh document now carries the cookie, so this is the unlocked shop. */
  await page.navigate(URL_ARG);

  /* The app script mounts after the markup paints, so `KM` appearing is the real
     "shop is ready" signal — not the load event, and not a fixed sleep. Measured
     naively, every card rect came back zero because the panels were still hidden. */
  let mounted = false;
  for (let i = 0; i < 60; i++) {
    mounted = await page.evaluate(`return typeof window.KM === "object" && window.KM !== null;`);
    if (mounted) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!mounted) {
    throw new Error(
      `the shop did not finish starting at ${URL_ARG}.\n`
      + "It opened, but window.KM never appeared — check the dev server's console for an error.",
    );
  }

  await page.evaluate(`
    if (window.KM.setTab) window.KM.setTab(${JSON.stringify(TAB)});
    return true;
  `);

  /* Switching a tab is instant, but the numbers on it arrive from the server after
     the first paint. Waiting for the tab to be *selected* is not the same as the
     card being *filled*: the cost card starts at ₱0.00. */
  for (let i = 0; i < 40; i++) {
    const settled = await page.evaluate(`
      const panel = document.getElementById("panel-${TAB}");
      if (!panel || panel.hidden) return false;
      const el = document.getElementById("custCost");
      const shown = el && el.textContent.trim();
      return !!shown && shown !== "₱0.00";
    `);
    if (settled) return;
    await new Promise((r) => setTimeout(r, 150));
  }

  /* If it never fills, the measurement would report zeros as if they were real
     geometry, so say so instead. */
  const filled = await page.evaluate(`
    const el = document.getElementById("custCost");
    return !!(el && el.textContent.trim() && el.textContent.trim() !== "₱0.00");
  `);
  if (!filled) {
    throw new Error(
      `the ${TAB} tab never showed its figures at ${URL_ARG}.\n`
      + "An empty record reads as zero everywhere, which would make every check pass for the wrong reason.",
    );
  }
}

/* ---------------- the checks ---------------- */

const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
}

/* Do the summary cards start their text at the same place?
   This is the check that caught Recorded orders sitting 16px low: its wrapper was
   vertically centred while its siblings were not. */
async function checkCards(page) {
  const measured = await page.evaluate(`
    const cards = [...document.querySelectorAll("#panel-customers .cust-stat")];
    return cards.map((card) => {
      const box = card.getBoundingClientRect();
      const label = card.querySelector(".lab");
      const value = card.querySelector(".val");
      const at = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: +(r.left - box.left).toFixed(3), top: +(r.top - box.top).toFixed(3) };
      };
      return {
        name: (label ? label.textContent : "").trim().split("\\n")[0].slice(0, 26),
        height: Math.round(box.height),
        width: Math.round(box.width),
        label: at(label),
        value: at(value),
      };
    });
  `);

  if (measured.length < 2) {
    record("summary cards share a text origin", false, `only ${measured.length} card(s) found on the Customers tab`);
    return;
  }

  /* A hidden panel measures zero. Four cards all at (0,0) is not alignment, it is
     an unrendered panel, and reporting it as a pass is how a broken selector goes
     unnoticed for months. */
  if (measured.every((c) => c.label.left === 0 && c.label.top === 0)) {
    record(
      "summary cards share a text origin",
      false,
      "every card measured at (0,0) — the panel is hidden, so there is no geometry to judge",
    );
    return;
  }

  const labelLeft = measured.map((c) => c.label.left);
  const labelTop = measured.map((c) => c.label.top);
  const valueTop = measured.map((c) => c.value.top);
  const spread = (list) => Math.max(...list) - Math.min(...list);
  const worst = Math.max(spread(labelLeft), spread(labelTop), spread(valueTop));
  const pass = worst <= TOLERANCE;

  record(
    "summary cards share a text origin",
    pass,
    pass
      ? `${measured.length} cards, all labels at (${labelLeft[0]}, ${labelTop[0]}), values at ${valueTop[0]}`
      : `spread of ${worst.toFixed(3)}px — ` + measured.map((c) => `${c.name}: label (${c.label.left}, ${c.label.top})`).join(" · "),
  );
}

/* Is the glyph's ink actually centred inside its circle?
   A digit draws no descender, so its ink sits at the top of the font's line box.
   Centring the box — which is what align-items:center does — leaves the digit
   visibly high. Box geometry says "centred" and is wrong; only pixels show it. */
async function checkInk(page) {
  const target = await page.evaluate(`
    const mark = document.querySelector("#custBody .issue-mark");
    if (!mark) return null;
    const r = mark.getBoundingClientRect();
    const span = mark.querySelector("span[aria-hidden]");
    return {
      x: r.left, y: r.top, width: r.width, height: r.height,
      text: span ? span.textContent.trim() : "",
      fontSize: span ? getComputedStyle(span).fontSize : "",
    };
  `);

  if (!target) {
    record("glyph ink is centred in its circle", true, "no issue mark on this record — nothing to measure");
    return;
  }

  /* Supersample so a sub-pixel offset is measurable rather than lost in rounding. */
  const SCALE = 20;
  const PAD = 3;
  const png = await page.screenshot(
    { x: target.x - PAD, y: target.y - PAD, width: target.width + PAD * 2, height: target.height + PAD * 2 },
    SCALE,
  );
  const img = decodePng(png);

  const cx = (PAD + target.width / 2) * SCALE;
  const cy = (PAD + target.height / 2) * SCALE;
  const radius = (target.width / 2) * SCALE;

  /* The face colour is whatever fills the circle, which is the most common colour
     near its centre. Classifying by luminance instead picks up the border ring and
     merges it with the glyph — that mistake produced a confident wrong answer. */
  const tally = new Map();
  for (let y = Math.round(cy - radius * 0.7); y <= Math.round(cy + radius * 0.7); y++) {
    for (let x = Math.round(cx - radius * 0.7); x <= Math.round(cx + radius * 0.7); x++) {
      const p = img.pixel(x, y);
      if (!p) continue;
      const key = p.join(",");
      tally.set(key, (tally.get(key) || 0) + 1);
    }
  }
  const face = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!face) {
    record("glyph ink is centred in its circle", false, "could not sample the circle's face colour");
    return;
  }
  const [fr, fg, fb] = face[0].split(",").map(Number);

  /* Ink is anything that differs from the face, strictly inside the ring. */
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, pixels = 0;
  /* Stay off the border ring: it is a different colour from the face, so it would
     otherwise be counted as ink and drag the measured centre outwards. */
  const inner = radius - target.width * SCALE * 0.12;
  for (let y = Math.round(cy - inner); y <= Math.round(cy + inner); y++) {
    for (let x = Math.round(cx - inner); x <= Math.round(cx + inner); x++) {
      if (Math.hypot(x - cx, y - cy) > inner) continue;
      const p = img.pixel(x, y);
      if (!p) continue;
      if (Math.abs(p[0] - fr) + Math.abs(p[1] - fg) + Math.abs(p[2] - fb) < 40) continue;
      pixels++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }

  if (!pixels) {
    record("glyph ink is centred in its circle", false, 'no ink found inside the circle for "' + target.text + '"');
    return;
  }

  const inkCx = (x0 + x1) / 2;
  const inkCy = (y0 + y1) / 2;
  const dx = (inkCx - cx) / SCALE;
  const dy = (inkCy - cy) / SCALE;
  const offset = Math.hypot(dx, dy);
  const pass = offset <= TOLERANCE;

  record(
    "glyph ink is centred in its circle",
    pass,
    pass
      ? `"${target.text}" ink centred (dx ${dx.toFixed(3)}, dy ${dy.toFixed(3)}px)`
      : `"${target.text}" ink is off by (dx ${dx.toFixed(3)}, dy ${dy.toFixed(3)}px) — `
        + (Math.abs(dy) > Math.abs(dx) ? "nudge the digit vertically" : "nudge the digit horizontally"),
  );
}

/* Does the cost note fit its card, with one basis per line? */
async function checkNote(page) {
  const note = await page.evaluate(`
    const el = document.getElementById("custCostNote");
    if (!el) return null;
    const card = el.closest(".cust-stat");
    const box = el.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      text: el.textContent,
      hidden: el.hidden || box.height === 0,
      lines: el.textContent.split("\\n").filter((s) => s.trim()).length,
      renderedLines: Math.round(box.height / parseFloat(cs.lineHeight || "1")),
      whiteSpace: cs.whiteSpace,
      overflowsX: el.scrollWidth > el.clientWidth + 1,
      escapesCard: box.bottom > cardBox.bottom + 1 || box.right > cardBox.right + 1,
    };
  `);

  if (!note || note.hidden) {
    record("cost note fits its card", true, "no note shown on this record");
    return;
  }

  const pass = !note.overflowsX && !note.escapesCard;
  record(
    "cost note fits its card",
    pass,
    pass
      ? `${note.lines} basis line(s) in ${note.renderedLines} rendered row(s), nothing clipped`
      : `overflows: ${note.overflowsX ? "horizontally " : ""}${note.escapesCard ? "past the card " : ""}`,
  );
}

/* Three viewports, because the cards stack on a phone and a rule that holds at
   1280px can clip at 390px. */
async function checkResponsive(page) {
  for (const [w, h] of [[1280, 900], [768, 900], [390, 844]]) {
    await page.setViewport(w, h);
    await new Promise((r) => setTimeout(r, 120));
    const state = await page.evaluate(`
      const cards = [...document.querySelectorAll("#panel-customers .cust-stat")];
      const note = document.getElementById("custCostNote");
      const box = note ? note.getBoundingClientRect() : null;
      const card = note ? note.closest(".cust-stat").getBoundingClientRect() : null;
      return {
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        cards: cards.length,
        noteClipped: !!(note && !note.hidden && (box.right > card.right + 1 || box.bottom > card.bottom + 1)),
      };
    `);
    record(
      `no clipping at ${w}x${h}`,
      !state.docOverflow && !state.noteClipped,
      state.docOverflow ? "the page scrolls horizontally" : state.noteClipped ? "the cost note escapes its card" : `${state.cards} cards fit`,
    );
  }
  await page.clearViewport();
}

/* ---------------- run ---------------- */

const CHECKS = {
  cards: checkCards,
  ink: checkInk,
  note: checkNote,
  responsive: checkResponsive,
};

function print() {
  if (jsonOut) {
    console.log(JSON.stringify({ url: URL_ARG, tab: TAB, results, pass: results.every((r) => r.pass) }, null, 2));
    return;
  }
  console.log(`\nMeasuring ${URL_ARG}  (tab: ${TAB}, tolerance: ${TOLERANCE}px)\n`);
  for (const r of results) {
    console.log(`  ${r.pass ? "ok  " : "FAIL"}  ${r.name}`);
    console.log(`        ${r.detail}`);
  }
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n  ${failed ? `${failed} of ${results.length} checks failed` : `all ${results.length} checks pass`}`);
}

async function main() {
  const wanted = commands.length ? commands : ["all"];
  const known = new Set([...Object.keys(CHECKS), "all"]);
  const unknown = wanted.filter((c) => !known.has(c));
  if (unknown.length) {
    console.error(`unknown check: ${unknown.join(", ")}\n\n  checks: ${Object.keys(CHECKS).join(", ")}, all`);
    process.exit(2);
  }

  const page = await launch();
  try {
    await openShop(page);
    const run = wanted.includes("all") ? Object.keys(CHECKS) : wanted;
    for (const name of run) await CHECKS[name](page);
  } finally {
    await page.close();
  }

  print();
  process.exit(results.every((r) => r.pass) ? 0 : 1);
}

main().catch((e) => {
  console.error("\n  " + (e && e.message ? e.message : e) + "\n");
  process.exit(2);
});
