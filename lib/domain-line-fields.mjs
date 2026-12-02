import {
  lineDiscountMode,
  lineDiscountScope,
  clampLineDiscount,
  clampLineDiscountAmount,
  convertLineDiscount,
} from "./shop-model.mjs";
import { trimColorwaysToLineQty, clearQtyOverflow } from "./domain-colorways.mjs";

/* The quantity box is allowed to be empty mid-edit. Only a whole number of one
   or more is a quantity; anything else means "still typing" and the caller
   leaves the line alone until the edit ends. */
export function parseLineQtyField(raw) {
  const text = String(raw == null ? "" : raw).trim();
  if (!/^\d+$/.test(text)) return null;
  const n = parseInt(text, 10);
  if (!isFinite(n) || n < 1) return null;
  return n;
}

export function setLineQty(line, raw) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  const next = parseLineQtyField(raw);
  if (next == null) return { ok: false, reason: "mid-edit" };
  if (line.qty === next) return { ok: false, reason: "unchanged" };
  line.qty = next;
  return { ok: true, qty: next };
}

/* Leaving the box is the commit. A blank or a zero becomes one piece, and a
   lower order gives quantity back from the last colour set. */
export function settleLineQty(line, raw) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  const parsed = parseLineQtyField(raw);
  const next = parsed == null ? 1 : parsed;
  line.qty = next;
  trimColorwaysToLineQty(line);
  clearQtyOverflow(line, "");
  return { ok: true, qty: next };
}

/* The number the Discount box holds, in whatever unit the line is in. */
export function lineDiscountFieldValue(line) {
  return lineDiscountMode(line) === "amount"
    ? clampLineDiscountAmount(line && line.discountAmount)
    : clampLineDiscount(line && line.discountPct);
}

/* The digits land in the unit the line already chose. The stored unit price is
   never rewritten. */
export function setLineDiscount(line, raw) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  if (lineDiscountMode(line) === "amount") {
    line.discountAmount = clampLineDiscountAmount(raw);
  } else {
    line.discountPct = clampLineDiscount(raw);
  }
  return { ok: true, mode: lineDiscountMode(line), value: lineDiscountFieldValue(line) };
}

/* Switching the unit carries the money across, so the buyer pays the same. */
export function setLineDiscountMode(line, mode) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  convertLineDiscount(line, mode);
  return { ok: true, mode: lineDiscountMode(line), value: lineDiscountFieldValue(line) };
}

/* The digits stay. The choice is what those digits apply to. */
export function setLineDiscountScope(line, scope) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  line.discountScope = scope === "total" ? "total" : "piece";
  return { ok: true, scope: line.discountScope };
}

/* Print words are one entry per product part. A cleared box drops its entry,
   other parts keep theirs, and the legacy single string is never left behind
   to be read again. */
export function setLinePrintText(line, partName, text) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  if (!Array.isArray(line.printTexts)) line.printTexts = [];
  const next = String(text == null ? "" : text);
  const part = String(partName == null ? "" : partName);
  let found = false;
  line.printTexts = line.printTexts
    .map(function (row) {
      if (!row || row.part !== part) return row;
      found = true;
      return { part: part, text: next };
    })
    .filter(function (row) {
      return row && String(row.text || "").trim();
    });
  if (!found && next.trim()) line.printTexts.push({ part: part, text: next });
  delete line.printText;
  return { ok: true };
}

export function setLineNotes(line, text) {
  if (!line || typeof line !== "object") return { ok: false, reason: "missing-line" };
  line.notes = String(text == null ? "" : text);
  return { ok: true, notes: line.notes };
}
