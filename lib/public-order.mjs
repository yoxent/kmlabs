/* A public order is one pending quote. Buyer fields, delivery mode, and item
   intents come from the request. Product names, prices, and color name/hex are
   taken from shop state so the client cannot invent them. */

import {
  deriveRates,
  filamentsFromInputs,
  materialRequirementsFor,
  normalizeHex,
  num,
  pieceCost,
  productsWithRateSet,
} from "./shop-model.mjs";
import { contactDigitsOnly } from "./contact-digits.mjs";

export function manilaToday(now) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now || new Date());
}

function text(value) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim();
}

/* A person's name: letters (any language), spaces, and the punctuation real
   names use. Digits are not part of a name. Repeated spaces collapse to one;
   a single space between letters is kept. Keep the client filter in
   webapp/index.html in step with this. */
var PERSON_NAME = /^[\p{L}][\p{L}\s.'’\-]*$/u;
var DELIVERY_MODES = ["Courier", "Grab", "Lalamove"];
var SOCIAL_PLATFORMS = ["Facebook", "Instagram", "Threads", "Personal"];
var SOCIAL_MAX = 8;
var SOCIAL_HANDLE_MAX = 80;

function personName(value) {
  return text(value).replace(/\s+/g, " ");
}

function realDate(value) {
  var s = text(value);
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return "";
  var y = Number(m[1]);
  var mo = Number(m[2]);
  var d = Number(m[3]);
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return "";
  return s;
}

function unitPriceFor(product, inputs) {
  var totals = pieceCost(product, deriveRates(inputs || {}));
  if (!totals || totals.totalLoss) return 0;
  var n = Number(totals.priceAtMargin);
  if (!isFinite(n)) return 0;
  if (product && product.roundPrice) n = Math.round(n);
  return Math.max(0, Math.round(n * 100) / 100);
}

/* The cost this order was priced against, recorded on its line so a later spool
   price or product edit cannot rewrite the margin on a web order either. Same
   `pieceCost` result as the price above, so the two can never disagree. */
function costSnapshotFor(product, inputs) {
  var totals = pieceCost(product, deriveRates(inputs || {}));
  if (!totals) return undefined;
  var totalLoss = totals.totalLoss === true;
  var unit = totalLoss ? null : Number(totals.cost);
  if (!totalLoss && !isFinite(unit)) return undefined;
  var snap = {
    productId: typeof product.id === "string" ? product.id : "",
    unitCost: totalLoss ? null : Math.max(0, unit),
    totalLoss: totalLoss,
    at: new Date().toISOString(),
  };
  /* Only a total-loss line reads this, so a normal line does not carry it. */
  if (totalLoss) snap.batchCost = Math.max(0, Number(totals.batchCost) || 0);
  return snap;
}

function materialIdsFor(product) {
  var ids = [];
  var seen = {};
  (Array.isArray(product && product.parts) ? product.parts : []).forEach(function (part) {
    var id = part && typeof part.materialId === "string" ? part.materialId : "";
    if (!id || seen[id]) return;
    seen[id] = true;
    ids.push(id);
  });
  return ids;
}

function productionSummary(product) {
  if (!product) return "";
  var bits = [];
  (Array.isArray(product.parts) ? product.parts : []).forEach(function (part) {
    if (!part) return;
    var label = typeof part.name === "string" && part.name.trim() ? part.name.trim() : "Part";
    var mins = Math.max(0, num(part.minutes, 0));
    bits.push(label + (mins ? " " + mins + "m" : ""));
  });
  return bits.join("; ");
}

/* The quotation color set addresses a part by the material requirement id at
   the same index, falling back to the part id. A colour stored under the
   part's name never matches that lookup, so the picker stays on "Choose
   color" even though the quantity and the print text arrived. */
function colorPartKey(product, part, index) {
  var reqs = materialRequirementsFor(product);
  var req = Array.isArray(reqs) ? reqs[index] : null;
  if (req && typeof req.id === "string" && req.id) return req.id;
  if (part && typeof part.id === "string" && part.id) return part.id;
  return "p" + index;
}

function publicSocials(raw) {
  if (raw == null) return { ok: true, socials: [{ platform: SOCIAL_PLATFORMS[0], handle: "" }] };
  if (!Array.isArray(raw)) return { ok: false, message: "Socials could not be read." };
  if (raw.length > SOCIAL_MAX) return { ok: false, message: "Too many socials." };
  var list = [];
  for (var i = 0; i < raw.length; i++) {
    var item = raw[i];
    if (!item || typeof item !== "object") return { ok: false, message: "One of the socials could not be read." };
    var platform = text(item.platform);
    if (SOCIAL_PLATFORMS.indexOf(platform) < 0) return { ok: false, message: "Choose a social platform." };
    var handle = text(item.handle);
    if (handle.length > SOCIAL_HANDLE_MAX) return { ok: false, message: "A social name is too long." };
    list.push({ platform: platform, handle: handle });
  }
  if (!list.length) list.push({ platform: SOCIAL_PLATFORMS[0], handle: "" });
  return { ok: true, socials: list };
}

function inStockColors(fil) {
  var out = [];
  (fil && Array.isArray(fil.colors) ? fil.colors : []).forEach(function (c) {
    if (!c || c.inStock === false) return;
    var hex = normalizeHex(c.hex);
    if (!hex || typeof c.id !== "string" || !c.id) return;
    out.push({
      id: c.id,
      name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : hex,
      hex: hex,
    });
  });
  return out;
}

/* The newest rate slot, and the figures it holds. A web order is the one quote
   with nobody choosing a basis, so it takes the shop's current slot rather than
   whatever `state.inputs` happens to hold: an order placed during a rate edit must
   be priced at a rate the shop actually saved.

   An empty library is the honest exception — there is no slot to name, so the live
   figures price the order and its `rateSetId` stays empty. */
function newestRateSet(shopState) {
  var sets = shopState && Array.isArray(shopState.rateSets) ? shopState.rateSets : [];
  var valid = sets.filter(function (s) { return s && s.inputs && typeof s.id === "string" && s.id; });
  return valid.length ? valid[valid.length - 1] : null;
}

function buildLines(items, shopState, quoteId) {
  var slot = newestRateSet(shopState);
  var inputs = slot ? slot.inputs : ((shopState && shopState.inputs) || {});
  var filaments = filamentsFromInputs(inputs);
  var byFil = {};
  filaments.forEach(function (f) {
    if (f && f.id) byFil[f.id] = f;
  });
  /* A product edited on a device is priced from its slot's figures, so a web order
     does not see a pending edit any more than a saved order does. */
  var products = slot && Array.isArray(slot.products) && slot.products.length
    ? productsWithRateSet((shopState && shopState.products) || [], slot.products)
    : ((shopState && shopState.products) || []);
  var byProduct = {};
  products.forEach(function (p) {
    if (p && typeof p.id === "string" && p.id) byProduct[p.id] = p;
  });

  if (!Array.isArray(items) || items.length < 1) {
    return { ok: false, message: "Add at least one product." };
  }

  var lines = [];
  for (var i = 0; i < items.length; i++) {
    var intent = items[i];
    if (!intent || typeof intent !== "object") {
      return { ok: false, message: "One of the items could not be read." };
    }
    var productId = typeof intent.productId === "string" ? intent.productId : "";
    var product = byProduct[productId];
    if (!product || product.showInOrderForm !== true) {
      return { ok: false, message: "One of the products is not available to order." };
    }
    var qty = Math.max(1, Math.round(num(intent.qty, 1)));
    var colorIntents = Array.isArray(intent.colors) ? intent.colors : [];
    var printIntents = Array.isArray(intent.printTexts) ? intent.printTexts : [];
    var colors = [];
    var printTexts = [];
    var parts = Array.isArray(product.parts) ? product.parts : [];

    for (var p = 0; p < parts.length; p++) {
      var part = parts[p];
      if (!part || typeof part.id !== "string") continue;
      var partName = typeof part.name === "string" && part.name.trim() ? part.name.trim() : "Part";
      var matId = typeof part.materialId === "string" ? part.materialId : "";
      var stock = inStockColors(byFil[matId]);
      if (stock.length) {
        var chosen = null;
        for (var c = 0; c < colorIntents.length; c++) {
          var ci = colorIntents[c];
          if (!ci || ci.partId !== part.id) continue;
          for (var s = 0; s < stock.length; s++) {
            if (stock[s].id === ci.colorId) {
              chosen = stock[s];
              break;
            }
          }
          break;
        }
        if (!chosen) {
          return { ok: false, message: "Choose a color for " + partName + "." };
        }
        colors.push({
          part: colorPartKey(product, part, p),
          materialId: matId,
          colorId: chosen.id,
          name: chosen.name,
          hex: chosen.hex,
        });
      }
      if (part.isPrintText === true) {
        var printRow = null;
        for (var t = 0; t < printIntents.length; t++) {
          if (printIntents[t] && printIntents[t].partId === part.id) {
            printRow = printIntents[t];
            break;
          }
        }
        var printVal = text(printRow && printRow.text);
        if (!printVal) {
          return { ok: false, message: "Enter the print text for " + partName + "." };
        }
        if (printVal.length > 200) {
          return { ok: false, message: "Print text for " + partName + " is too long." };
        }
        printTexts.push({
          part: typeof part.id === "string" && part.id.trim() ? part.id.trim() : partName,
          text: printVal,
        });
      }
    }

    var notes = text(intent.notes);
    if (notes.length > 400) {
      return { ok: false, message: "A product note is too long." };
    }

    lines.push({
      id: "l" + quoteId + "_" + i,
      productId: product.id,
      materialIds: materialIdsFor(product),
      name: typeof product.name === "string" && product.name.trim() ? product.name.trim() : "Item",
      qty: qty,
      unitPrice: unitPriceFor(product, inputs),
      costSnapshot: costSnapshotFor(product, inputs),
      /* The buyer's order carries no discount: the shop adds one later, in
         whichever unit it chooses. */
      discountMode: "pct",
      discountPct: 0,
      production: productionSummary(product),
      colors: colors,
      colorways: colors.length
        ? [{ id: "cw" + quoteId + "_" + i, qty: qty, colors: colors.slice() }]
        : [],
      printTexts: printTexts,
      notes: notes,
    });
  }

  return {
    ok: true,
    lines: lines,
    /* Carried so the quote can name the rates it was costed at. */
    rateSetId: slot ? slot.id : "",
    rateSetAt: slot ? new Date().toISOString() : "",
  };
}

export function buildPublicOrder(input, today, id, savedAt, shopState) {
  var src = input && typeof input === "object" ? input : {};
  var name = personName(src.name);
  var address = text(src.address);
  var needed = realDate(src.neededBy);
  if (!name) return { ok: false, message: "Enter your name." };
  if (name.length > 80) return { ok: false, message: "Name is too long." };
  if (!PERSON_NAME.test(name)) return { ok: false, message: "Use letters in your name. Numbers are not part of a name." };
  var phone = contactDigitsOnly(src.contact);
  if (!/^\d{11}$/.test(phone)) return { ok: false, message: "Enter an 11-digit contact number." };
  if (!address) return { ok: false, message: "Enter an address." };
  if (address.length > 400) return { ok: false, message: "Address is too long." };
  if (!needed) return { ok: false, message: "Choose the date you need the item." };
  if (needed < today) return { ok: false, message: "That date has already passed." };

  var deliveryMode = text(src.deliveryMode);
  if (DELIVERY_MODES.indexOf(deliveryMode) < 0) {
    return { ok: false, message: "Choose a delivery mode." };
  }

  var builtLines = buildLines(src.items, shopState || {}, id);
  if (!builtLines.ok) return { ok: false, message: builtLines.message };

  var socials = publicSocials(src.socials);
  if (!socials.ok) return { ok: false, message: socials.message };

  return {
    ok: true,
    quote: {
      id: id,
      number: "",
      date: today,
      deliveryDate: needed,
      buyer: name,
      contact: phone,
      address: address,
      socials: socials.socials,
      socialHandle: socials.socials[0] ? socials.socials[0].handle : "",
      deliveryMode: deliveryMode,
      notes: "",
      showNumber: true,
      showProduction: false,
      showSpecialRequest: true,
      showNotes: false,
      orderStatus: "Pending",
      payStatus: "Pending",
      deliveryStatus: "Pending",
      isDraft: false,
      savedAt: savedAt,
      packing: 0,
      rushFee: 0,
      shipping: 0,
      specialRequests: [],
      payments: [],
      lines: builtLines.lines,
      /* Which rates this order is costed at. Empty only when the shop has no slot,
         in which case the live figures priced it. */
      rateSetId: builtLines.rateSetId,
      rateSetAt: builtLines.rateSetAt,
    },
  };
}
