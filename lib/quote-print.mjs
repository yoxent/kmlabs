/* Print text on a quote line is one entry per product part that expects words.
   Older lines stored a single printText string; migrateLegacyPrintText maps that
   onto the part list when exactly one part is flagged. */

export function normalizePrintTexts(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var text = String(row.text ?? "").replace(/\r\n/g, "\n").trim();
    if (!text) return;
    var part = typeof row.part === "string" ? row.part.trim() : "";
    out.push({ part: part, text: text });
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
    var name = typeof flagged[0].name === "string" ? flagged[0].name.trim() : "";
    return [{ part: name, text: text }];
  }
  return [{ part: "", text: text }];
}
