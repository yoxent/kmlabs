"use client";

import * as React from "react";

import { cn } from "cn";

/* The six-month column chart, in plain CSS: no chart library.

   Each column is a month's money in, with the cost band at the bottom and the
   profit on top, so the whole height is what the month earned. Column height is
   `barPct` from the snapshot — money against the same axis ceiling this chart
   labels (`OVERVIEW_REVENUE_AXIS_CEILING`, or a taller month). Cost/profit bands
   are still that month's own shares. The table under it prints the money; the
   title on a column repeats those same words.

   A month with no money draws no column: an empty row is a gap in the trend, not
   a bar of nothing. Each height is a percentage of a fixed track, so nothing
   measures its parent: a hidden tab paints the same columns, and a 0 reading
   cannot leave the box blank. */

const TRACK_HEIGHT = 180;

/* Fixed peso axis (owner, 2026-12-14): floor is always 0, ceiling is ₱100,000
   until a month earns more — then that month's money is the ceiling. Kept equal
   to `OVERVIEW_REVENUE_AXIS_CEILING` in `lib/view-overview.mjs` (barPct). */
export const OVERVIEW_REVENUE_AXIS_CEILING = 100000;

/* Only the fields this chart draws; the snapshot's month rows carry more. */
type Row = {
  key: string;
  label: string;
  shortLabel: string;
  valueLabel: string;
  costLabel: string;
  profitLabel: string;
  /* The raw figure, so the axis can raise the ceiling when a month clears ₱100k. */
  value: number;
  barPct: number;
  costSharePct: number;
  profitSharePct: number;
};

/* Four equal steps from the ceiling down to ₱0 (owner, 2026-12-14). */
const TICKS = 4;

/* Pesos without cents: an axis reads "₱40,000", and the table under the chart
   prints the exact figure anyway. */
function axisMoney(n: number) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1000000) return "\u20b1" + (v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1) + "M";
  return "\u20b1" + v.toLocaleString("en-PH");
}

function pct(value: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

export function OverviewMonthsChart({ rows }: { rows: Row[] }) {
  const peak = Math.max(0, ...(rows || []).map((row) => Number(row.value) || 0));
  const top = Math.max(OVERVIEW_REVENUE_AXIS_CEILING, peak);
  const step = top / TICKS;
  const ticks = Array.from({ length: TICKS + 1 }, (_, i) => top - i * step);

  return (
    <div className="mt-2 flex min-w-0 gap-2" data-overview-chart-frame>
      {/* The left column: one label per gridline, the money axis the chart was
          missing. It is sized to the widest label so narrow screens do not clip
          it, and it does not scroll with the table below. */}
      <div
        className="flex shrink-0 flex-col justify-between pb-6 text-right text-[10px] tabular-nums text-muted-foreground"
        style={{ height: TRACK_HEIGHT + 24 }}
        aria-hidden="true"
        data-overview-axis
      >
        {ticks.map((tick) => (
          <span key={tick} data-overview-tick={tick}>
            {axisMoney(tick)}
          </span>
        ))}
      </div>
      {/* The plot: the gridlines are absolutely positioned at the same fractions
          the ticks use, so a label and its line cannot drift apart. */}
      <div className="relative min-w-0 flex-1">
        <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: TRACK_HEIGHT }} aria-hidden="true">
          {ticks.map((tick, i) => (
            <div
              key={tick}
              className={cn(
                "absolute inset-x-0 border-t",
                i === ticks.length - 1 ? "border-border" : "border-border/40",
              )}
              style={{ top: `${(i / TICKS) * 100}%` }}
              data-overview-gridline={tick}
            />
          ))}
        </div>
        <div className="relative flex min-w-0 items-end gap-1.5" data-overview-chart>
          {(rows || []).map((row) => (
            <div
              key={row.key}
              className="flex min-w-0 flex-1 flex-col items-center gap-1"
              data-overview-bar={row.key}
            >
              <div
                className="flex w-full max-w-14 items-end justify-center"
                style={{ height: TRACK_HEIGHT }}
                title={`${row.label}: ${row.valueLabel} in, ${row.costLabel} cost, ${row.profitLabel} profit`}
              >
                {/* One column: the profit on top of the cost, so the stack's total
                    is the month's money in. */}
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
      </div>
    </div>
  );
}
