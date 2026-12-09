/* Product cost breakdown rows and their rounded display totals.

   Moved out of webapp/index.html unchanged: same row order, same labels, same
   rounding. Shared by the Products view and the blob so the printed lines
   cannot drift from the total they add up to.

   `productDisplayTotals` returns `rows` as well as the rounded `lines` and
   `total`: the blob ignores the extra key, the view model pairs each rounded
   amount with its label. */
import { cents, displayedLines } from "./display-format.mjs";

export function breakdownRowsFor(t) {
  var loss = !!(t && t.totalLoss);
  var rows = [
    ["Material", loss ? t.batchMaterial : t.material],
    ["Electricity", loss ? t.batchElectricity : t.electricity],
    ["Machine cost", loss ? t.batchMachineCost : t.machineCost],
    ["Labor", loss ? t.batchLabor : t.labor],
  ];
  if (!loss) {
    if (t.design) rows.push(["Design / setup", t.design]);
    if (t.hardware) rows.push(["Hardware / inserts", t.hardware]);
    if (t.finishing) rows.push(["Finishing / consumables", t.finishing]);
    if (t.packaging) rows.push(["Packaging", t.packaging]);
    var namedOther = t.otherLines && t.otherLines.length;
    if (namedOther) {
      t.otherLines.forEach(function (line) {
        if (!line.amount) return;
        var label = String(line.name || "").trim() || "Other";
        rows.push([label, line.amount]);
      });
    } else if (t.other) {
      rows.push(["Other", t.other]);
    }
  }
  rows.push(["Failure allowance", loss ? t.batchFailure : t.failure]);
  return rows;
}

export function productDisplayTotals(t) {
  var rows = breakdownRowsFor(t);
  var shown = displayedLines(rows.map(function (r) { return r[1]; }));
  return { lines: shown.lines, total: cents(shown.sum), rows: rows };
}
