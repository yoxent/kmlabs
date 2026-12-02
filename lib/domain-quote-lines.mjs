export function findLine(quote, lineId) {
  if (!quote || !Array.isArray(quote.lines) || !lineId) return null;
  for (let i = 0; i < quote.lines.length; i++) {
    if (quote.lines[i] && quote.lines[i].id === lineId) return quote.lines[i];
  }
  return null;
}

export function addQuoteLine(quote, line) {
  if (!quote || typeof quote !== "object") {
    return { ok: false, reason: "missing-quote" };
  }
  if (!line || typeof line !== "object" || typeof line.id !== "string" || !line.id) {
    return { ok: false, reason: "missing-line" };
  }
  if (!Array.isArray(quote.lines)) quote.lines = [];
  quote.lines.push(line);
  return { ok: true, line: line };
}

export function removeQuoteLine(quote, lineId) {
  if (!quote || typeof quote !== "object") {
    return { ok: false, reason: "missing-quote" };
  }
  if (!lineId) return { ok: false, reason: "missing-id" };
  if (!Array.isArray(quote.lines)) quote.lines = [];
  const before = quote.lines.length;
  quote.lines = quote.lines.filter(function (l) {
    return !l || l.id !== lineId;
  });
  if (quote.lines.length === before) {
    return { ok: false, reason: "missing" };
  }
  return { ok: true };
}

/* Replace the product on a line. Caller supplies catalog fields. Always clears
   colours, colour ways, print text, and the recorded cost for the old product. */
export function applyLineProduct(quote, line, fields) {
  if (!quote || typeof quote !== "object") {
    return { ok: false, reason: "missing-quote" };
  }
  if (!line || typeof line !== "object") {
    return { ok: false, reason: "missing-line" };
  }
  const f = fields || {};
  const productId = f.productId == null ? "" : String(f.productId);
  line.productId = productId;

  if (productId) {
    if (f.name != null) line.name = f.name;
    if (!f.locked && f.unitPrice != null) line.unitPrice = f.unitPrice;
    line.production = f.production == null ? "" : f.production;
    line.materialIds = Array.isArray(f.materialIds) ? f.materialIds.slice() : [];
  } else {
    line.production = "";
    line.materialIds = [];
  }

  line.colors = [];
  delete line.colorways;
  line.printTexts = [];
  delete line.printText;
  delete line.costSnapshot;
  return { ok: true };
}
