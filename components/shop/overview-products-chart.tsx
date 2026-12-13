"use client";

import * as React from "react";

import { cn } from "cn";

/* The ranking reading's month strip, drawn as the Revenue chart's own columns: no
   chart library.

   The same six months, the same track and the same shortened labels as
   `OverviewMonthsChart`, but here a column is also the control — pressing one
   ranks that month below, and the pressed column carries the accent. That is why
   the card needs no chip row of its own: the shape a reader already knows from
   Revenue does the picking, so both readings of this card are one picture.

   Each column's height is that month's money in as its share of the tallest month
   (`barPct`, the figure the Revenue chart draws), so the strip still says which
   months were busy while it selects one. One band, because this reading ranks work
   and has no cost split. */

const TRACK_HEIGHT = 180;

/* Only the fields this strip draws; the snapshot's month rows carry more. */
type Month = {
  key: string;
  label: string;
  shortLabel: string;
  valueLabel: string;
  barPct: number;
};

function pct(value: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

export function OverviewProductsChart({
  months,
  selectedKey,
  onPick,
}: {
  months: Month[];
  selectedKey: string;
  onPick?: (key: string) => void;
}) {
  return (
    <div
      className="mt-2 flex min-w-0 items-end gap-1.5"
      data-overview-products-chart
      data-overview-product-months
      role="group"
      aria-label="Rank products by month"
    >
      {(months || []).map((row) => {
        const on = row.key === selectedKey;
        return (
          <button
            key={row.key}
            type="button"
            data-overview-product-month={row.key}
            aria-pressed={on}
            onClick={() => onPick?.(row.key)}
            title={`${row.label}: ${row.valueLabel} in \u2014 press to rank its products`}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md pt-1 pb-0.5 transition-colors",
              on ? "bg-muted/50" : "hover:bg-muted/30",
            )}
          >
            <span
              className="flex w-full max-w-14 items-end justify-center border-b border-border"
              style={{ height: TRACK_HEIGHT }}
            >
              <span
                className="w-full rounded-t-[3px]"
                style={{
                  height: `${pct(row.barPct)}%`,
                  backgroundColor: on ? "var(--chart-2)" : "var(--muted-foreground)",
                }}
                data-overview-month-bar
              />
            </span>
            <span
              className={cn(
                "text-[11px]",
                on ? "font-medium text-foreground" : "text-muted-foreground",
              )}
            >
              {row.shortLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}
