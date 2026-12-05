import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  SOCIAL_PLATFORMS,
  customerSocialCell,
  quoteSocialFilled,
  quoteSocialList,
  socialPlatformIconSvg,
  socialRowsComplete,
} from "../lib/quotation-social.mjs";

test("module exports one platform list and the four social helpers", async () => {
  const src = await readFile(new URL("../lib/quotation-social.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(exports, [
    "SOCIAL_PLATFORMS",
    "customerSocialCell",
    "quoteSocialFilled",
    "quoteSocialList",
    "socialPlatformIconSvg",
    "socialRowsComplete",
  ]);
});

test("module reads no DOM, storage, or fetch", async () => {
  const src = await readFile(new URL("../lib/quotation-social.mjs", import.meta.url), "utf8");
  const code = src.replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\bdocument\b/);
  assert.doesNotMatch(code, /\bwindow\b/);
  assert.doesNotMatch(code, /\blocalStorage\b/);
  assert.doesNotMatch(code, /\bfetch\s*\(/);
});

test("an empty quote still yields one blank Facebook row", () => {
  assert.deepEqual(quoteSocialList(null), [{ platform: "Facebook", handle: "" }]);
  assert.deepEqual(quoteSocialList({}), [{ platform: "Facebook", handle: "" }]);
  assert.deepEqual(quoteSocialList({ socials: [] }), [{ platform: "Facebook", handle: "" }]);
});

test("socials keep their platform and fall back to Facebook", () => {
  assert.deepEqual(
    quoteSocialList({ socials: [{ platform: "Instagram", handle: "@km" }, { platform: "Nope", handle: "x" }] }),
    [
      { platform: "Instagram", handle: "@km" },
      { platform: "Facebook", handle: "x" },
    ],
  );
  assert.deepEqual(SOCIAL_PLATFORMS, ["Facebook", "Instagram", "Threads", "Personal"]);
});

test("legacy single handle becomes the first Facebook row", () => {
  assert.deepEqual(quoteSocialList({ socialHandle: "km.labs" }), [
    { platform: "Facebook", handle: "km.labs" },
  ]);
  assert.deepEqual(quoteSocialList({ socials: ["km.labs"] }), [
    { platform: "Facebook", handle: "km.labs" },
  ]);
});

test("filled ignores blank handles", () => {
  assert.equal(quoteSocialFilled({}), false);
  assert.equal(quoteSocialFilled({ socials: [{ platform: "Instagram", handle: "   " }] }), false);
  assert.equal(quoteSocialFilled({ socials: [{ platform: "Instagram", handle: "@km" }] }), true);
});

test("each platform gets its own mark and unknown names get Facebook", () => {
  for (const platform of SOCIAL_PLATFORMS) {
    const svg = socialPlatformIconSvg(platform);
    assert.match(svg, /^<svg viewBox="0 0 24 24" aria-hidden="true"/);
    assert.match(svg, /<\/svg>$/);
  }
  assert.equal(socialPlatformIconSvg("Myspace"), socialPlatformIconSvg("Facebook"));
});

test("customer cell dedupes platforms, escapes the handle, and shows a dash when empty", () => {
  assert.equal(customerSocialCell({}), "<span class=\"social-empty\">-</span>");
  const cell = customerSocialCell({
    socials: [
      { platform: "Instagram", handle: "@a\"b" },
      { platform: "Instagram", handle: "@second" },
      { platform: "Threads", handle: "t" },
    ],
  });
  assert.equal((cell.match(/class="social-icon"/g) || []).length, 2);
  assert.match(cell, /&quot;|&#34;/);
  assert.doesNotMatch(cell, /@a"b/);
});

test("another social needs every existing row filled", () => {
  assert.equal(socialRowsComplete([]), true);
  assert.equal(socialRowsComplete([{ platform: "Facebook", handle: "" }]), false);
  assert.equal(socialRowsComplete([{ platform: "Facebook", handle: "   " }]), false);
  assert.equal(socialRowsComplete([{ platform: "Facebook", handle: "ada" }]), true);
  assert.equal(
    socialRowsComplete([
      { platform: "Facebook", handle: "ada" },
      { platform: "Instagram", handle: "" },
    ]),
    false,
  );
  assert.equal(socialRowsComplete(null), true);
});

test("blankWhenEmpty false keeps an empty list empty for the customers table", () => {
  assert.deepEqual(quoteSocialList({}, { blankWhenEmpty: false }), []);
  assert.deepEqual(quoteSocialList({ socials: [] }, { blankWhenEmpty: false }), []);
  assert.deepEqual(quoteSocialList({ socialHandle: "x" }, { blankWhenEmpty: false }), [
    { platform: "Facebook", handle: "x" },
  ]);
});
