"use client";

import * as React from "react";

/* The six-month column chart, in plain CSS: no chart library.

   Each column is a month's money in, with the cost band at the bottom and the
   profit on top, so the whole height is what the month earned. Every height is a
   percentage from the snapshot (`barPct` against the tallest month,
   `costSharePct` and `profitSharePct` of that month's money), so this component
   draws the table's rows and computes no figure. The table under it prints the
   money; the title on a column repeats those same words.

   A month with no money draws no column: an empty row is a gap in the trend, not
   a bar of nothing. Each height is a percentage of a fixed track, so nothing
   measures its parent: a hidden tab paints the same columns, and a 0 reading
   cannot leave the box blank. */

const TRACK_HEIGHT = 180;

/* Only the fields this chart draws; the snapshot's month rows carry more. */
type Row = {
  key: string;
  label: string;
  shortLabel: string;
  valueLabel: string;
  costLabel: string;
  profitLabel: string;
  barPct: number;
  costSharePct: number;
  profitSharePct: number;
};

/* "December 2026" is too wide for six labels. The snapshot hands the same
   shortening the month chips print (`shortLabel`), so the axis and the chips
   cannot disagree. */

function pct(value: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

export function OverviewMonthsChart({ rows }: { rows: Row[] }) {
  return (
    <div className="mt-2 flex min-w-0 items-end gap-1.5" data-overview-chart>
      {(rows || []).map((row) => (
        <div
          key={row.key}
          className="flex min-w-0 flex-1 flex-col items-center gap-1"
          data-overview-bar={row.key}
        >
          <div
            className="flex w-full max-w-14 items-end justify-center border-b border-border"
            style={{ height: TRACK_HEIGHT }}
            title={`${row.label}: ${row.valueLabel} in, ${row.costLabel} cost, ${row.profitLabel} profit`}
          >
            {/* One column: the profit on top of the cost, so the stack's total is
                the month's money in. */}
            <div
              className="flex w-full flex-col justify-end"
              style={{ height: `${pct(row.barPct)}%` }}
              data-overview-bar-column
            >
              <div
                className="w-full rounded-t-[3px]"
                style={{ height: `${pct(row.profitSharePct)}%`, backgroundColor: "var(--chart-1)" }}
                data-overview-bar-profit
              />
              <div
                className="w-full"
                style={{ height: `${pct(row.costSharePct)}%`, backgroundColor: "var(--chart-3)" }}
                data-overview-bar-cost
              />
            </div>
          </div>
          <span className="text-[11px] text-muted-foreground">{row.shortLabel}</span>
        </div>
      ))}
    </div>
  );
}
