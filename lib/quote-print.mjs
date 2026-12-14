/* Print text on a quote line is one entry per product part that expects words.
   Older lines stored a single printText string; migrateLegacyPrintText maps that
   onto the part list when exactly one part is flagged. */

/* A custom print fee rides on the row, in pesos, because it is charged for those
   words. Only the shape is normalised here — whether a row is custom at all is a
   question for the preset list, which this module does not hold; the shop model
   fills the default at save. A fee of 0 is a real choice, so it is kept. */
export function normalizePrintTexts(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var text = String(row.text ?? "").replace(/\r\n/g, "\n").trim();
    if (!text) return;
    var part = typeof row.part === "string" ? row.part.trim() : "";
    var next = { part: part, text: text };
    if (row.customFee != null && String(row.customFee).trim() !== "") {
      var fee = Number(row.customFee);
      if (isFinite(fee) && fee >= 0) next.customFee = Math.round(fee * 100) / 100;
    }
    out.push(next);
  });
  return out;
}

export function migrateLegacyPrintText(line, productParts) {
  if (!line || typeof line.printText !== "string") return undefined;
  var text = String(line.printText).replace(/\r\n/g, "\n").trim();
  if (!text) return undefined;
  var flagged = (productParts || []).filter(function (p) {
    return p && p.isPrintText === true;
  });
  if (flagged.length === 1) {
    var id = typeof flagged[0].id === "string" ? flagged[0].id.trim() : "";
    var name = typeof flagged[0].name === "string" ? flagged[0].name.trim() : "";
    /* Prefer the part id — the same key `alignLinePrintParts` and new writes use.
       Fall back to the name only when an older fixture has no id. */
    return [{ part: id || name, text: text }];
  }
  return [{ part: "", text: text }];
}
