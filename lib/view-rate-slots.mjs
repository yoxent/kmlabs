import { esc, nf } from "./dom.mjs";
import {
  rateSetLabel,
  rateSetDigest,
  rateSetUsage,
  perHundredGrams,
  findRateSetById,
} from "./shop-model.mjs";

/**
 * Rate-slot chrome + dialogs. Persist orchestration stays in the client (deps).
 * Export surface locked: createRateSlotUi only (prebuild auto-imports every export).
 */
export function createRateSlotUi(deps) {
  function getState() { return deps.getState(); }
  function openSlot() { return deps.openSlot(); }
  function rateSetsList() { return deps.rateSetsList(); }
  function rateIsDirty() { return deps.rateIsDirty(); }
  function rateDirtySummary() { return deps.rateDirtySummary(); }
  function defaultRateSetName() { return deps.defaultRateSetName(); }
  function findProduct(id) { return deps.findProduct(id); }
  function newestRateSetId() { return deps.newestRateSetId(); }
  function shortDate(iso) { return deps.shortDate(iso); }
  function kgText(grams) { return deps.kgText(grams); }
  function openConfirm(opts) { return deps.openConfirm(opts); }
  function toast(msg) { return deps.toast(msg); }
  function openRateSlot(id, opts) { return deps.openRateSlot(id, opts); }
  function rateCommit(name) { return deps.rateCommit(name); }
  function rateDiscard() { return deps.rateDiscard(); }
  function newRateSlot(startFrom, name) { return deps.newRateSlot(startFrom, name); }
  function rateRenameSlot(id, name) { return deps.rateRenameSlot(id, name); }
  function rateDeleteSlot(id) { return deps.rateDeleteSlot(id); }
  function getConfirmCard() {
    return deps.getConfirmCard ? deps.getConfirmCard() : document.getElementById("confirmCard");
  }


function syncRateSetPicker() {
  var state = getState();
  var sel = document.getElementById("qRateSet");
  if (!sel) return;
  var q = state.current || {};
  var sets = Array.isArray(state.rateSets) ? state.rateSets : [];
  /* A draft with no basis takes the newest slot, so the toolbar never opens on
     "Not chosen" while there is a slot to choose. A saved order keeps whatever it
     names, including nothing — an order priced before the library existed must not
     be quietly repointed at rates it was never costed at. */
  if (q.isDraft && !q.rateSetId && sets.length) {
    q.rateSetId = newestRateSetId();
    q.rateSetAt = q.rateSetAt || new Date().toISOString();
  }
  var chosen = q.rateSetId && findRateSetById(sets, q.rateSetId) ? q.rateSetId : "";
  var html = chosen ? "" : "<option value=\"\">Not chosen</option>";
  sets.forEach(function (s) {
    if (!s || !s.inputs) return;
    /* The name alone. A slot has one now, so the date is clutter here: it made
       every row half as long again and said nothing a reader needed to pick one.
       The date is still on the header's tooltip and in View. */
    html += "<option value=\"" + esc(s.id) + "\">" + esc(rateSetLabel(s)) + "</option>";
  });
  sel.innerHTML = html;
  sel.value = chosen;
  /* A quote on no set has nothing to switch to, so the control is not offered
     as if it were a choice. */
  sel.disabled = !sets.length;

  /* Two slot pickers can sit on one screen: the header shows the slot being
     edited, this shows what the order is costed at. They are allowed to differ —
     a saved order keeps its own basis — but not to differ quietly. */
  var labelEl = sel.parentElement && sel.parentElement.querySelector(".rate-set-lab");
  if (labelEl) {
    var open = openSlot();
    var differs = chosen && open && open.id !== chosen;
    labelEl.textContent = "Rate slot";
    labelEl.title = differs
      ? "This order costs at " + rateSetLabel(findRateSetById(sets, chosen))
        + ". You are editing " + rateSetLabel(open) + " — a different slot."
      : "The rate slot this order's cost is recorded at.";
  }
}

/* Choosing a slot previews that slot's suggested price on this quote. The
   saved order is left alone, so the Customers tab keeps its totals until
   Update quote. The price sync runs after the slot is on the quote, so the
   preview is at the new rates. A completed order cannot be updated, so its
   dropdown goes back to the slot it already has. */

function syncRateBar() {
  var state = getState();
  var host = document.getElementById("rateHeader");
  if (!host) return;
  var slot = openSlot();
  var dirty = rateIsDirty();
  var nameEl = document.getElementById("rateHeaderName");
  var sel = document.getElementById("rateHeaderPick");
  var dirtyEl = document.getElementById("rateHeaderDirty");
  var updateBtn = document.getElementById("rateHeaderUpdate");
  var revertBtn = document.getElementById("rateHeaderRevert");

  var label = slot ? rateSetLabel(slot) : "No rate slot";
  if (nameEl) {
    nameEl.textContent = label;
    if (slot) {
      var usage = rateSetUsage(state.quotes, slot.id);
      var d = rateSetDigest(slot);
      var facts = ["Saved " + shortDate(slot.at)];
      facts.push(d.materials.length
        ? "₱" + nf(perHundredGrams(d.materials[0].perGram), 2) + " per 100g"
        : "no materials recorded");
      facts.push(usage ? usage + (usage === 1 ? " order costs" : " orders cost") + " at these rates" : "no order uses it yet");
      nameEl.title = facts.join(" · ");
      nameEl.setAttribute("aria-label", label + ". " + facts.join(". "));
    } else {
      nameEl.title = "";
      nameEl.removeAttribute("aria-label");
    }
  }

  if (sel) {
    var list = rateSetsList();
    var html = "";
    list.forEach(function (s) {
      if (!s || !s.inputs) return;
      html += "<option value=\"" + esc(s.id) + "\">" + esc(rateSetLabel(s)) + "</option>";
    });
    sel.innerHTML = html;
    sel.value = slot ? slot.id : "";
    sel.disabled = list.length < 1;
  }

  if (dirtyEl) {
    dirtyEl.hidden = !dirty;
    dirtyEl.textContent = dirty ? "unsaved changes" : "";
    dirtyEl.title = dirty ? rateDirtySummary() : "";
  }
  if (updateBtn) {
    updateBtn.disabled = !slot || !dirty;
    updateBtn.textContent = slot ? "Update " + label : "Update";
  }
  if (revertBtn) revertBtn.disabled = !dirty;
}


function guardRateDraft(trigger, onLeave, opts) {
  var state = getState();
  if (!rateIsDirty()) { onLeave(); return; }
  opts = opts || {};
  var slot = openSlot();
  var label = slot ? rateSetLabel(slot) : "this slot";
  openConfirm({
    trigger: trigger,
    title: opts.title || "You have unsaved changes",
    body: esc(rateDirtySummary()) + " changed on "
      + (state.tab === "materials" ? "Materials" : state.tab === "products" ? "Products" : "the Calculator")
      + ". Update " + esc(label) + " to keep them, or discard them.",
    warnText: "Update writes them into " + label + ", which every quote costing at it will use.",
    confirmLabel: "Update " + label,
    altLabel: "Discard changes",
    cancelLabel: "Stay",
    onClose: typeof opts.onClose === "function" ? opts.onClose : null,
    onConfirm: function () {
      var result = rateCommit();
      if (result.recosted) {
        toast(result.recosted + (result.recosted === 1 ? " order now costs" : " orders now cost")
          + " at the new figures");
      } else if (result.captured) {
        toast(result.captured + (result.captured === 1 ? " order now keeps" : " orders now keep")
          + " the cost it was made at");
      } else if (result.set) {
        toast("Updated " + rateSetLabel(result.set));
      }
      onLeave();
    },
    onAlt: function () {
      rateDiscard();
      toast("Changes discarded");
      onLeave();
    }
  });
}


function wireRateSlots() {
  var state = getState();
  var pick = document.getElementById("rateHeaderPick");
  if (pick) {
    pick.addEventListener("change", function () {
      var wanted = pick.value;
      if (!wanted || (openSlot() && wanted === openSlot().id)) return;
      guardRateDraft(pick, function () {
        if (openRateSlot(wanted)) toast("Opened " + rateSetLabel(openSlot()));
      });
    });
  }

  /* The whole library, with its per-row actions. "New rate slot" sits beside this
     in the header; Rename and Delete live on the rows here. */
  var newBtn = document.getElementById("btnRateNew");
  if (newBtn) newBtn.addEventListener("click", function () { newRateSlotFlow(this); });

  var revertBtn = document.getElementById("rateHeaderRevert");
  if (revertBtn) {
    revertBtn.addEventListener("click", function () {
      openConfirm({
        trigger: this,
        title: "Discard these changes?",
        body: "The figures go back to what " + esc(openSlot() ? rateSetLabel(openSlot()) : "the slot") + " holds. "
          + "Orders are not touched.",
        confirmLabel: "Discard changes",
        warnText: "Everything you changed since the last Update is thrown away.",
        onConfirm: function () {
          if (rateDiscard()) toast("Changes discarded");
        }
      });
    });
  }

  var renameBtn = document.getElementById("rateHeaderRename");
  if (renameBtn) {
    renameBtn.addEventListener("click", function () {
      var slot = openSlot();
      if (!slot) { toast("No rate slot is open"); return; }
      askRateSlotName(this, "Rename rate slot", rateSetLabel(slot), function (clean) {
        if (!clean) { toast("A slot needs a name"); return; }
        rateRenameSlot(slot.id, clean);
        toast("Renamed to " + clean);
      }, "Rename");
    });
  }

  var manageBtn = document.getElementById("rateHeaderManage");
  if (manageBtn) {
    manageBtn.addEventListener("click", function () { openRateSlotPicker(this); });
  }

  var viewBtn = document.getElementById("rateHeaderView");
  if (viewBtn) {
    viewBtn.addEventListener("click", function () {
      var slot = openSlot();
      if (!slot) { toast("No rate slot is open"); return; }
      openRateSlotView(slot.id);
    });
  }

  var updateBtn = document.getElementById("rateHeaderUpdate");
  if (updateBtn) {
    updateBtn.addEventListener("click", function () {
      var result = rateCommit();
      var label = result.set ? rateSetLabel(result.set) : "the slot";
      var usage = result.set ? rateSetUsage(state.quotes, result.set.id) : 0;
      var msg = "Updated " + label;
      if (usage) msg += " · " + usage + (usage === 1 ? " order costs at it" : " orders cost at it");
      toast(result.recosted
        ? msg + ". " + result.recosted
          + (result.recosted === 1 ? " order now costs" : " orders now cost") + " at the new figures."
        : result.captured
        ? msg + ". " + result.captured
          + (result.captured === 1 ? " order now keeps" : " orders now keep") + " the cost it was made at."
        : msg + ".");
    });
  }

  /* Closing or reloading mid-draft. The browser only shows its own wording, so
     this is the one guard that cannot explain itself; the header is what does. */
  window.addEventListener("beforeunload", function (ev) {
    if (!rateIsDirty()) return;
    ev.preventDefault();
    ev.returnValue = "";
    return "";
  });
}

/* New rate slot: where do its figures start, then what is it called. */

function newRateSlotFlow(trigger) {
  var slot = openSlot();
  var startFromOpen = function () {
    askRateSlotName(trigger, "New rate slot", function (name) {
      var created = newRateSlot({ inputs: slot.inputs, products: slot.products || [] }, name);
      toast("Created " + rateSetLabel(created));
    });
  };
  var startFromDefaults = function () {
    askRateSlotName(trigger, "New rate slot", function (name) {
      var created = newRateSlot(null, name);
      toast("Created " + rateSetLabel(created));
    });
  };
  if (!slot) { startFromDefaults(); return; }
  openConfirm({
    trigger: trigger,
    title: "New rate slot",
    body: "Start from the shop defaults, or from a copy of <strong>" + esc(rateSetLabel(slot))
      + "</strong>? A copy carries its figures, and the two slots are independent afterwards.",
    warn: false,
    confirmLabel: "Copy " + rateSetLabel(slot),
    altLabel: "Shop defaults",
    cancelLabel: "Cancel",
    onConfirm: startFromOpen,
    onAlt: function () { startFromDefaults(); }
  });
}

/* A name, asked in the app's own dialog before anything is written. The
   browser prompt is blocked in some browsers, so this never uses it. An
   empty answer is handed back empty; the caller decides whether that is a
   refusal or a reason to use the suggested name. */

function askRateSlotName(trigger, title, seed, done, confirmLabel) {
  var fallback = "";
  if (typeof seed === "function") {
    done = seed;
    seed = defaultRateSetName();
    fallback = seed;
    confirmLabel = confirmLabel || "Save name";
  }
  openConfirm({
    trigger: trigger,
    title: title || "Name this rate slot",
    body: "The name is what the header and the picker show.",
    warn: false,
    quietConfirm: true,
    confirmLabel: confirmLabel || "Save name",
    inputLabel: "Name",
    inputValue: seed == null ? "" : String(seed),
    onConfirm: function (given) {
      var clean = String(given || "").trim();
      if (done) done(clean || fallback);
    }
  });
}

/* Open…: the slot list, with View on each row and Rename / Delete in reach. */

function openRateSlotPicker(trigger) {
  var state = getState();
  var list = rateSetsList();
  if (!list.length) { toast("No rate slots yet"); return; }
  var current = openSlot();
  var rows = list.map(function (s) {
    var usage = rateSetUsage(state.quotes, s.id);
    var bits = [];
    var d = rateSetDigest(s);
    bits.push("₱" + nf(d.calculator.kwh, 2) + "/kWh");
    if (d.materials.length) bits.push("₱" + nf(perHundredGrams(d.materials[0].perGram), 2) + "/100g");
    bits.push(shortDate(s.at));
    if (usage) bits.push(usage + (usage === 1 ? " order" : " orders"));
    var isOpen = current && current.id === s.id;
    return "<li class=\"rate-row\" data-rate-row=\"" + esc(s.id) + "\">"
      + "<span class=\"rate-row-name\">" + esc(rateSetLabel(s)) + (isOpen ? " · open" : "") + "</span>"
      + "<span class=\"rate-row-figs\">" + esc(bits.join(" · ")) + "</span>"
      + "<span class=\"rate-row-acts\">"
      + "<button class=\"btn small\" type=\"button\" data-rate-view=\"" + esc(s.id) + "\">View</button>"
      + "<button class=\"btn small\" type=\"button\" data-rate-open=\"" + esc(s.id) + "\">Open</button>"
      + "<button class=\"btn small\" type=\"button\" data-rate-rename=\"" + esc(s.id) + "\">Rename</button>"
      + "<button class=\"btn small danger\" type=\"button\" data-rate-delete=\"" + esc(s.id) + "\">Delete</button>"
      + "</span></li>";
  }).join("");
  openConfirm({
    trigger: trigger,
    title: "Rate slots",
    body: "<ul class=\"rate-rows\">" + rows + "</ul>",
    warn: false,
    confirmLabel: "Close",
    hideCancel: true,
    quietConfirm: true,
    onConfirm: function () { /* the row buttons do the work */ }
  });
  wireSavedRateRows(getConfirmCard());
 }

/* The card is gone: the header names the open slot and its figures, so a second
   place repeating them was redundancy. What the card alone carried — when the
   slot was saved and how many orders cost at it — lives in the header's tooltip
   and in the View sheet.

   Its row actions did not vanish: the header now offers View, Rename and Delete
   for the open slot, and `Open…` still lists every slot with the same actions. */

/* The row actions shared by the picker list: View, Open, Rename, Delete. */

function wireSavedRateRows(host) {
  if (!host || host.getAttribute("data-wired") === "1") return;
  host.setAttribute("data-wired", "1");
  host.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!(t instanceof Element)) return;
    handleRateRowAction(t);
  });
}

/* One place that acts on a slot row, so the picker and the header cannot
   disagree about what "Rename" or "Delete" does. */

function handleRateRowAction(t) {
  var state = getState();
  var view = t.closest("[data-rate-view]");
  if (view) { openRateSlotView(view.getAttribute("data-rate-view")); return true; }
  if (t.closest("[data-rate-open-list]")) { openRateSlotPicker(t); return true; }
  var open = t.closest("[data-rate-open]");
  if (open) {
    var wanted = open.getAttribute("data-rate-open");
    guardRateDraft(open, function () {
      if (openRateSlot(wanted)) toast("Opened " + rateSetLabel(openSlot()));
    });
    return true;
  }
  var rename = t.closest("[data-rate-rename]");
  if (rename) {
    var rid = rename.getAttribute("data-rate-rename");
    var slot = findRateSetById(rateSetsList(), rid);
    if (!slot) return true;
    askRateSlotName(rename, "Rename rate slot", rateSetLabel(slot), function (clean) {
      if (!clean) return true;
      rateRenameSlot(rid, clean);
      toast("Renamed to " + clean);
    }, "Rename");
    return true;
  }
  var del = t.closest("[data-rate-delete]");
  if (del) {
    var did = del.getAttribute("data-rate-delete");
    var target = findRateSetById(rateSetsList(), did);
    if (!target) return true;
    var usage = rateSetUsage(state.quotes, did);
    openConfirm({
      trigger: del,
      title: "Delete " + rateSetLabel(target) + "?",
      body: usage
        ? usage + (usage === 1 ? " saved order costs" : " saved orders cost") + " at these rates. Their recorded costs stay as they are."
        : "This removes the slot from the library. Orders are not touched.",
      confirmLabel: "Delete slot",
      warnText: "The figures cannot be recovered from this slot.",
      onConfirm: function () {
        rateDeleteSlot(did);
        toast("Deleted " + rateSetLabel(target));
      }
    });
    return true;
  }
  return false;
}

/* View: everything a slot holds, grouped by the tab that wrote it. Read-only, so
   checking one never means opening it.

   Laid out as panels rather than one long list of label/value rows: a shop with
   seven products produced a sheet 900px tall that could not be scanned. Each
   group is a card, figures are tabular so columns line up, and the spool and
   product rows are real two-column grids rather than a wrapped sentence. */

function openRateSlotView(id) {
  var state = getState();
  var slot = findRateSetById(rateSetsList(), id);
  if (!slot) return;
  var d = rateSetDigest(slot);
  var usage = rateSetUsage(state.quotes, id);
  var parts = [];

  parts.push("<div class=\"rate-view\">");

  /* Header: what this is, when it was saved, and what depends on it. */
  parts.push("<div class=\"rate-view-head\">");
  parts.push("<p class=\"rate-view-name\">" + esc(d.name) + "</p>");
  parts.push("<p class=\"rate-view-meta\">Saved " + esc(shortDate(d.at))
    + (usage ? " · " + usage + (usage === 1 ? " order costs" : " orders cost") + " at these rates" : " · no order uses it yet")
    + "</p>");
  parts.push("</div>");

  /* The figures that price a piece, as tiles: a number and its unit, not a
     sentence. These are the five a shop checks first. */
  parts.push("<div class=\"rate-view-tiles\">");
  parts.push(viewTile("Electricity", "₱" + nf(d.calculator.kwh, 2), "/kWh"));
  parts.push(viewTile("Waste", nf(d.calculator.wastePct, 2), "%"));
  parts.push(viewTile("Failure", nf(d.calculator.failurePct, 2), "%"));
  parts.push(viewTile("Markup", nf(d.calculator.targetMarkupPct, 2), "%"));
  if (d.materials.length) {
    parts.push(viewTile("PLA per 100g", "₱" + nf(perHundredGrams(d.materials[0].perGram), 2), ""));
  }
  parts.push("</div>");

  /* Calculator: the pricing fields that do not fit a tile. */
  var calcRows = [
    ["Percentage tax", nf(d.calculator.taxPct, 2) + "%"],
    ["Platform fee", nf(d.calculator.platformFeePct, 2) + "% + ₱" + nf(d.calculator.platformFixedFee, 2)],
    ["Promo", nf(d.calculator.promoPct, 2) + "%"],
    ["Wholesale", nf(d.calculator.wholesaleDiscountPct, 2) + "%"],
  ];
  d.printers.forEach(function (p) {
    calcRows.push(["Printer " + p.name, nf(p.watts, 0) + " W · ₱" + nf(p.purchasePrice, 0)
      + " · " + nf(p.lifeHours, 0) + " h · ₱" + nf(p.maintPerHour, 2) + "/h"]);
  });
  parts.push(viewPanel("Calculator", calcRows));

  /* Materials: spool price and what it costs per gram, in two columns so the
     numbers line up down the panel. */
  if (d.materials.length) {
    var matRows = d.materials.map(function (m) {
      /* Weight in kg, matching the Materials field it was typed into; cost per
         100g stays in grams because that is the figure a quote compares. */
      return [m.name, "₱" + nf(m.spoolPrice, 2) + " / " + kgText(m.netGrams) + " kg",
        "₱" + nf(perHundredGrams(m.perGram), 2) + "/100g"];
    });
    parts.push(viewPanel("Materials", matRows, { three: true, head: ["", "Spool", "Cost"] }));
  }

  /* Products: one row each, with the figures that make its cost. Four columns,
     because the wider card has room and cramming grams, minutes and other into
     one cell is what made the old sheet unreadable. */
  if (!d.productsRecorded) {
    parts.push("<div class=\"rate-view-panel\">"
      + "<div class=\"rate-view-panel-h\"><span class=\"rate-view-panel-t\">Products</span></div>"
      + "<p class=\"rate-view-empty\">Products — not recorded in this slot.</p></div>");
  } else {
    var prodRows = d.products.map(function (p) {
      /* The stored label is used only when the live product is gone, so a rename
         shows through every slot instead of being frozen here. */
      var live = findProduct(p.id);
      var name = live && live.name ? live.name : (p.label || p.id);
      return [name,
        "₱" + nf(p.laborCost, 2) + (p.laborBasis === "per_batch" ? "/batch" : "/pc"),
        nf(p.grams, 2) + " g",
        nf(p.minutes, 1) + " min" + (p.otherTotal ? " · ₱" + nf(p.otherTotal, 2) : "")];
    });
    parts.push(viewPanel("Products", prodRows, {
      cols: ["", "Labor", "Per piece", "Print"],
      head: ["", "Labor", "Per piece", "Print"]
    }));
  }

  parts.push("</div>");

  openConfirm({
    trigger: null,
    title: "Rates in " + d.name,
    body: parts.join(""),
    warn: false,
    confirmLabel: "Close",
    /* One Close, not two: this dialog has no second outcome, so a cancel button
       beside a confirm that do the same thing is noise. */
    hideCancel: true,
    quietConfirm: true,
    onConfirm: function () { /* read-only */ }
  });
  var card = document.getElementById("confirmCard");
  if (card) card.classList.add("is-rate-view");
}

/* One number with its unit, for the header tiles. */

function viewTile(label, value, unit) {
  return "<div class=\"rate-tile\">"
    + "<span class=\"rate-tile-lab\">" + esc(label) + "</span>"
    + "<span class=\"rate-tile-val\">" + esc(value) + (unit ? "<span class=\"rate-tile-unit\">" + esc(unit) + "</span>" : "") + "</span>"
    + "</div>";
}

/* A titled panel of rows. `cols` is how many columns the rows use: 2 by default
   (label, value), 3 for spool/cost, 4 for a product's figures. The label row and
   the rows share one grid class, so a header can never sit over the wrong column. */

function viewPanel(title, rows, opts) {
  var o = opts || {};
  var cols = o.cols ? o.cols.length : (o.three ? 3 : 2);
  var html = "<div class=\"rate-view-panel\" data-cols=\"" + cols + "\">";
  html += "<div class=\"rate-view-panel-h\"><span class=\"rate-view-panel-t\">" + esc(title) + "</span></div>";
  if (o.head) {
    /* Its own row, sharing the row grid: a label inside the title row could not
       line up with the columns below it. */
    html += "<div class=\"rate-view-cols\">"
      + o.head.map(function (h) { return "<span>" + esc(h) + "</span>"; }).join("")
      + "</div>";
  }
  if (!rows.length) {
    html += "<p class=\"rate-view-empty\">Nothing recorded here.</p></div>";
    return html;
  }
  html += rows.map(function (r) {
    var cells = r.map(function (cell, i) {
      return i === 0
        ? "<span class=\"rate-view-k\">" + esc(cell) + "</span>"
        : "<span class=\"rate-view-v num\">" + esc(cell) + "</span>";
    }).join("");
    return "<div class=\"rate-view-row\">" + cells + "</div>";
  }).join("");
  html += "</div>";
  return html;
}


  return {
    syncRateBar: syncRateBar,
    syncRateSetPicker: syncRateSetPicker,
    wireRateSlots: wireRateSlots,
    guardRateDraft: guardRateDraft,
    newRateSlotFlow: newRateSlotFlow,
    askRateSlotName: askRateSlotName,
    openRateSlotPicker: openRateSlotPicker,
    openRateSlotView: openRateSlotView,
    wireSavedRateRows: wireSavedRateRows,
    handleRateRowAction: handleRateRowAction,
  };
}
