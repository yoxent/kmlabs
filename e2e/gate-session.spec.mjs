/* The front door: who sees the public order form, who gets the gate, and what a
   full reload does to a device that is already signed in.

   These use bare Playwright rather than the shared fixture: that fixture unlocks
   every page before the test starts and fails on any request above 399, which is
   the opposite of what a signed-out visit and a dropped session check need.

   The rule under test (`sessionProbe` in webapp/index.html): the boot asks the
   server whether the cookie still opens the shop. Only 401/403 means "signed
   out". A request the dev server drops while it recompiles must not be read as a
   sign-out, and a server that cannot answer at all must not look like a public
   visitor either. */

import { test, expect } from "@playwright/test";

const CODE = process.env.KMLABS_TEST_CODE || "test";

const visible = (page, id) => page.locator(`#${id}`).isVisible();

async function unlock(page, baseURL) {
  /* 60 s: the first POST after a copy is built compiles the route, and Next dev
     can hold it while it does. The same budget as a navigation, not the 10 s
     action timeout that would fail a working server. */
  const reply = await page.request.post(`${baseURL}/api/session`, {
    timeout: 60_000,
    headers: { "x-kmlabs-code": CODE, "content-type": "application/json" },
    data: { trust: false },
  });
  expect(reply.ok(), `the copy accepted the test code (HTTP ${reply.status()})`).toBe(true);
}

test("a signed-out visit shows the public order form and its Log in opens the gate", async ({ page }) => {
  /* The public form is static markup, so a page whose shop script never booted
     looks exactly like this one — until the button does nothing. Collect the
     reason and wait for the script before pressing anything. */
  const bootErrors = [];
  page.on("pageerror", (error) => bootErrors.push(String(error)));
  await page.goto("/");
  const booted = await page
    .waitForFunction(() => typeof window.KM === "object" && window.KM !== null, null, { timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
  expect(booted, "the shop script booted on a signed-out visit: " + bootErrors.join(" | ")).toBe(true);
  await expect(page.locator("#store")).toBeVisible();
  await expect(page.locator("#appRoot")).toBeHidden();
  await expect(page.locator("#gate")).toBeHidden();

  await page.locator("#storeLogin").click();
  await expect(page.locator("#gate")).toBeVisible();
  await expect(page.locator("#store")).toBeHidden();

  /* The real unlock form, not the fixture's header shortcut: this is the path a
     person takes after the session ends. */
  await page.locator("#gateCode").fill(CODE);
  await page.locator("#gateSubmit").click();
  await expect(page.locator("#appRoot")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#gate")).toBeHidden();
  await expect.poll(() => page.evaluate(() => typeof window.KM === "object")).toBe(true);
});

test("one failed session check on boot keeps a signed-in device in the shop", async ({ page, baseURL }) => {
  await page.goto("/");
  await unlock(page, baseURL);
  await page.goto("/overview");
  await expect(page.locator("#appRoot")).toBeVisible({ timeout: 20_000 });

  /* The first ask fails the way a dev recompile drops a request; the retry must
     answer with the session that is still valid. */
  let failed = 0;
  await page.route("**/api/state/stamp", async (route) => {
    if (failed === 0) {
      failed += 1;
      return route.fulfill({ status: 500, contentType: "text/plain", body: "compile error" });
    }
    return route.continue();
  });
  await page.goto("/overview");
  await expect(page.locator("#appRoot")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#store")).toBeHidden();
  await expect(page.locator("#gate")).toBeHidden();
  expect(failed, "the interrupted check really ran").toBe(1);
  await page.unroute("**/api/state/stamp");

  /* And the session is still the same one: a later reload opens without a code. */
  await page.goto("/overview");
  await expect(page.locator("#appRoot")).toBeVisible({ timeout: 20_000 });
});

test("a boot that never reaches the server shows the gate, not the public form", async ({ page, baseURL }) => {
  await page.goto("/");
  await unlock(page, baseURL);
  await page.goto("/overview");
  await expect(page.locator("#appRoot")).toBeVisible({ timeout: 20_000 });

  await page.route("**/api/state/stamp", (route) =>
    route.fulfill({ status: 500, contentType: "text/plain", body: "down" }));
  await page.goto("/overview");
  await expect(page.locator("#gate")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#gateError")).toContainText("Couldn't reach the shop");
  await expect(page.locator("#store")).toBeHidden();

  /* The public form is still one press away, and the session is not treated as
     ended: once the server answers again, the shop opens without a code. */
  await page.locator("#gateBack").click();
  await expect(page.locator("#store")).toBeVisible();
  await page.unroute("**/api/state/stamp");
  await page.goto("/overview");
  await expect(page.locator("#appRoot")).toBeVisible({ timeout: 20_000 });
});
