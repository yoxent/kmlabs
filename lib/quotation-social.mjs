import { esc } from "./dom.mjs";

/* Quotation socials: one row per platform, copied onto the quote record.

   Extracted from the shop client script (webapp/index.html) as the first slice
   of the responsibility split. Nothing here reads `state`, the DOM, or storage:
   the functions take a quote-shaped object and return rows or text, so the
   views and the client can share one definition. No client module keeps a
   copy of the platform list or the row list; both view models import them
   from here. */

export var SOCIAL_PLATFORMS = ["Facebook", "Instagram", "Threads", "Personal"];

/* One row per social. An older quote stored a single socialHandle, which becomes
   the first row, and an even older row stored only a handle string with no
   platform, which is the Facebook handle it was saved as.

   `blankWhenEmpty` defaults on because the editor needs one editable row. The
   Customers table passes false: an empty list is empty there, and inventing a
   blank row would make its search match the word "Facebook". */
export function quoteSocialList(q, opts) {
  var blankWhenEmpty = !opts || opts.blankWhenEmpty !== false;
  var list = [];
  var push = function (item) {
    if (typeof item === "string") {
      list.push({ platform: SOCIAL_PLATFORMS[0], handle: item });
    } else if (item && typeof item === "object") {
      var platform = SOCIAL_PLATFORMS.indexOf(item.platform) >= 0 ? item.platform : SOCIAL_PLATFORMS[0];
      list.push({ platform: platform, handle: typeof item.handle === "string" ? item.handle : "" });
    }
  };
  if (q && Array.isArray(q.socials)) {
    q.socials.forEach(push);
  } else if (q && typeof q.socialHandle === "string" && q.socialHandle) {
    list.push({ platform: SOCIAL_PLATFORMS[0], handle: q.socialHandle });
  }
  if (!list.length && blankWhenEmpty) list.push({ platform: SOCIAL_PLATFORMS[0], handle: "" });
  return list;
}

/* True when every row has a handle. Both Add buttons stay off until it is, so
   a second blank row cannot be stacked on top of the first. An empty list is
   complete: the first row is what Add is for. */
export function socialRowsComplete(list) {
  var rows = Array.isArray(list) ? list : [];
  for (var i = 0; i < rows.length; i++) {
    var handle = rows[i] && rows[i].handle != null ? rows[i].handle : "";
    if (!String(handle).trim()) return false;
  }
  return true;
}

export function quoteSocialFilled(q) {
  var list = quoteSocialList(q);
  for (var i = 0; i < list.length; i++) if (String(list[i].handle).trim()) return true;
  return false;
}

/* Small monochrome marks for the customers table. Text would not fit in the
   column, so each platform is an icon sized to the cell. */
export function socialPlatformIconSvg(platform) {
  var common = " viewBox=\"0 0 24 24\" aria-hidden=\"true\"";
  if (platform === "Instagram") {
    return "<svg" + common + " fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\""
      + " stroke-linecap=\"round\" stroke-linejoin=\"round\">"
      + "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"5\"/>"
      + "<circle cx=\"12\" cy=\"12\" r=\"4\"/>"
      + "<circle cx=\"17.5\" cy=\"6.5\" r=\"1\" fill=\"currentColor\" stroke=\"none\"/></svg>";
  }
  if (platform === "Threads") {
    return "<svg" + common + " fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\""
      + " stroke-linecap=\"round\" stroke-linejoin=\"round\">"
      + "<path d=\"M15.7 7.4A5.2 5.2 0 0 0 12 6.2c-3.2 0-5.8 2.4-5.8 5.8S8.8 17.8 12 17.8c2.7 0 4.6-1.5 4.6-3.8 0-2.1-1.5-3.3-3.5-3.3-1.3 0-2.3.6-2.7 1.5\"/>"
      + "<path d=\"M9.8 11.8c.5 2.8 2.3 4.3 4.7 4.3\"/></svg>";
  }
  if (platform === "Personal") {
    return "<svg" + common + " fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\""
      + " stroke-linecap=\"round\" stroke-linejoin=\"round\">"
      + "<circle cx=\"12\" cy=\"8\" r=\"3.5\"/>"
      + "<path d=\"M5 19.5c1.6-3.2 4-4.8 7-4.8s5.4 1.6 7 4.8\"/></svg>";
  }
  /* Facebook is the default mark for any other / legacy platform name. */
  return "<svg" + common + " fill=\"currentColor\">"
    + "<path d=\"M14.5 22v-8.2h2.8l.4-3.3h-3.2V8.4c0-.9.3-1.6 1.6-1.6H18V3.1C17.4 3 16.3 2.9 15 2.9c-2.8 0-4.7 1.7-4.7 4.9v2.7H7.5v3.3h2.8V22h4.2z\"/></svg>";
}

export function customerSocialCell(q) {
  var seen = {};
  var icons = [];
  quoteSocialList(q).forEach(function (s) {
    var handle = String(s.handle || "").trim();
    if (!handle) return;
    var platform = SOCIAL_PLATFORMS.indexOf(s.platform) >= 0 ? s.platform : SOCIAL_PLATFORMS[0];
    if (seen[platform]) return;
    seen[platform] = true;
    icons.push("<span class=\"social-icon\" title=\"" + esc(platform + ": " + handle) + "\""
      + " aria-label=\"" + esc(platform) + "\">" + socialPlatformIconSvg(platform) + "</span>");
  });
  if (!icons.length) return "<span class=\"social-empty\">-</span>";
  return "<span class=\"social-icons\">" + icons.join("") + "</span>";
}
