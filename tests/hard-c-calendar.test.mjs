import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes calendar view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /calendarView\s*\(/);
  assert.match(html, /buildCalendarShopView/);
  assert.match(html, /calendarReactPeelActive/);
  assert.match(html, /shopViews\s*=\s*\{[^}]*calendar/);
});

test("blob bridge exposes calendar actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /calendar:\s*\{/);
  assert.match(html, /prevMonth:/);
  assert.match(html, /nextMonth:/);
  assert.match(html, /goToday:/);
  assert.match(html, /peek:/);
  assert.match(html, /openCalendarModal/);
});

test("DnD stays on the panel host for React remounts", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const wire = html.indexOf("function wireCalendar");
  assert.ok(wire >= 0);
  const end = html.indexOf("\n  function ", wire + "function wireCalendar".length);
  const body = html.slice(wire, end > wire ? end : wire + 12000);
  assert.match(body, /panel\.addEventListener\("pointerdown"/);
  assert.match(body, /panel\.addEventListener\("pointermove"/);
  assert.match(body, /panel\.addEventListener\("pointerup"/);
  assert.match(body, /panel\.addEventListener\("pointercancel"/);
  assert.match(body, /panel\.addEventListener\("click"/);
  assert.match(body, /syncCalendarGridEl/);
  assert.doesNotMatch(body, /calEls\.grid\.addEventListener\("pointer(?:up|cancel)"/);
});

test("renderCalendar skips React notify while a drag is active", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const fn = html.indexOf("function renderCalendar");
  assert.ok(fn >= 0);
  const end = html.indexOf("function calendarFocusable", fn);
  const body = html.slice(fn, end > fn ? end : fn + 2500);
  assert.match(body, /Do not notify React/);
  const dragBlock = body.match(/if \(calDrag\.active\) \{[\s\S]*?\n    \}/);
  assert.ok(dragBlock, "expected calDrag.active early-return block");
  assert.doesNotMatch(dragBlock[0], /buildCalendarShopView/);
  assert.doesNotMatch(dragBlock[0], /notifyShopView/);
});

test("KmlabsShopBridge types include calendar actions", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /calendar:\s*\{/);
  assert.match(src, /prevMonth/);
  assert.match(src, /goToday/);
  assert.match(src, /peek/);
});

test("CalendarPanel portals into the section host with data-cal attrs", async () => {
  const src = await readFile(new URL("../components/shop/calendar-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /createPortal/);
  assert.match(src, /calendarReactHost/);
  assert.match(src, /data-cal-quote/);
  assert.match(src, /data-cal-kind/);
  assert.match(src, /data-cal-date/);
  assert.match(src, /data-cal-peek/);
  assert.match(src, /data-cal-day/);
});

test("CalendarPanel does not paint blob DnD classes from the snapshot", async () => {
  const src = await readFile(new URL("../components/shop/calendar-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /snap\.dragActive/);
  assert.doesNotMatch(src, /is-drop-ok|is-drop-hot|is-drop-no|is-drop-soon/);
  assert.match(src, /className="cal-grid"/);
});

test("grab cursor only lands on chips that can drag", async () => {
  const panel = await readFile(new URL("../components/shop/calendar-panel.tsx", import.meta.url), "utf8");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(panel, /event\.draggable && "is-draggable"/);
  assert.match(html, /\.cal-event\.is-draggable\{cursor:grab\}/);
  assert.doesNotMatch(html, /\.cal-event\{cursor:grab/);
  assert.match(html, /canDrag \? " is-draggable"/);
});

test("the peek shows the status of the chip that opened it", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const fn = html.indexOf("function calendarSummaryHtml");
  assert.ok(fn >= 0);
  const body = html.slice(fn, html.indexOf("function refreshCalendarModal", fn));
  /* A gear chip is production work ("Done"); a plain chip is the delivery
     promise ("Delivered"). One kind decides both the chip and its detail. */
  assert.match(body, /var trackKind = kind === "production" \? "production" : "delivery";/);
  assert.match(
    body,
    /var trackStatus = trackKind === "production" \? productionStatusOf\(q\) : q\.deliveryStatus;/,
  );
  assert.match(body, /calendarStatusHtml\(trackStatus, trackKind\)/);
  assert.doesNotMatch(body, /calendarStatusHtml\(q\.deliveryStatus, "delivery"\)/);
  /* The click carries the chip's kind into the modal, so the branch has an input. */
  assert.match(
    html,
    /openCalendarModal\(btn\.getAttribute\("data-cal-quote"\), peek, btn\.getAttribute\("data-cal-kind"\) \|\| ""\)/,
  );
});

test("a delivered order does not strike its production chips through", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const fn = html.indexOf("function calendarChipDone");
  assert.ok(fn >= 0);
  const body = html.slice(fn, html.indexOf("function calendarDayProduction", fn));
  /* The blob keeps its own copy of the calendar renderer; a delivered order's
     gear chips stay open until production says Done (§10). */
  assert.match(body, /if \(kind === "production"\) return productionStatusOf\(q\) === "Done";/);
  assert.doesNotMatch(body, /if \(q\.deliveryStatus === "Delivered" \|\| isCompleted\(q\)\) return true;/);
});

test("calendar bridge injects lineColorPieces for setKey tooltips", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const build = html.indexOf("function buildCalendarShopView");
  assert.ok(build >= 0);
  const end = html.indexOf("function syncCalendarGridEl", build);
  const body = html.slice(build, end > build ? end : build + 800);
  assert.match(body, /lineColorPieces:\s*lineColorPieces/);
});

test("ShopShell mounts CalendarPanel when calendar section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /CalendarPanel/);
  assert.match(src, /calendarReact/);
  assert.match(src, /dataset\.calendarReact/);
  assert.match(src, /getElementById\("calGrid"\)/);
  assert.match(src, /grid\.innerHTML = ""/);
});

test("under the Calendar peel the vanilla grid is cleared so data-cal chips are not twins", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /function clearCalendarVanillaGridForPeel\(\)/);
  const fn = html.indexOf("function renderCalendar");
  assert.ok(fn >= 0);
  const end = html.indexOf("function calendarFocusable", fn);
  const body = html.slice(fn, end > fn ? end : fn + 2500);
  assert.match(
    body,
    /if \(calendarReactPeelActive\(\)\) \{\s*clearCalendarVanillaGridForPeel\(\);/,
  );
  assert.match(html, /getElementById\("calGrid"\)/);
});

/* The drag note and the refused drop say one sentence per rule. Two endings for
   the same refusal made the aiming hint and the kept toast disagree. */
test("the drag note and the refused drop say the same sentence", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  /* Each sentence is read in the function that says it, so a copy in the wrong
     branch cannot pass by being counted twice in the file. */
  const bodyOf = (name) => {
    const at = html.indexOf("function " + name);
    assert.ok(at >= 0, name + " is in the blob");
    return html.slice(at, html.indexOf("\n  function ", at + 10));
  };
  const note = bodyOf("calendarDeliveryRefusal");
  const drop = bodyOf("setDeliveryDate");
  for (const sentence of [
    "so delivery must be later than that",
    "A delivery date cannot be before the quote date,",
  ]) {
    assert.ok(note.includes(sentence), "the drag note says \"" + sentence + "\"");
    assert.ok(drop.includes(sentence), "the refused drop says it too");
  }
});

/* The shell empties `#calGrid` when the peel mounts and cannot reach the blob's
   key, and the peel's grid was taken even with the flag off, so the vanilla month
   could not be painted (and so could not be checked) at all. */
test("the vanilla month paints into `#calGrid`, and an emptied grid is painted again", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const at = html.indexOf("function syncCalendarGridEl");
  assert.ok(at >= 0);
  const body = html.slice(at, html.indexOf("\n  function ", at + 10));
  assert.match(body, /var peels = calendarReactPeelActive\(\);/);
  assert.match(body, /peels \? document\.querySelector\("\[data-calendar-panel\] \.cal-grid"\) : null/);
  assert.match(html, /if \(calGridKey && calEls\.grid && !calEls\.grid\.firstChild\) calGridKey = "";/);
});

test("calendar vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="calendarVanillaSurface"/);
  assert.match(html, /html\[data-calendar-react="1"\]\s*#calendarVanillaSurface/);
  const host = html.indexOf('id="calendarReactHost"');
  const surface = html.indexOf('id="calendarVanillaSurface"');
  const grid = html.indexOf('id="calGrid"');
  const overlay = html.indexOf('id="calOverlay"');
  assert.ok(host >= 0 && surface > host, "react host sits above the vanilla surface");
  assert.ok(grid > surface, "vanilla grid sits inside the surface");
  assert.ok(overlay > surface, "peek modal stays outside the calendar surface");
});
