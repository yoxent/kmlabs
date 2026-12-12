"use client";

import * as React from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";

/* The six-month columns: the money in, split into what it cost and what was left.
   Every figure and every money word comes from the `months` rows of the Overview
   snapshot, so this chart reads the same numbers the table under it prints and
   computes nothing. Cost sits at the bottom of the column and profit on top, so a
   column's whole height is the month's money in.

   The box has its own height and the chart is drawn at a width the box reports,
   with a fallback width until it reports one. A chart left to measure itself draws
   nothing when the reading is 0 — a hidden tab, a flex parent with no width, a
   headless DOM — and a blank chart still passes a typecheck. */

const CHART_HEIGHT = 220;
/* The width used until the box has been measured, and the width kept when a
   reading is 0. Six months read at this width in any container. */
const FALLBACK_WIDTH = 640;

const config = {
  profit: { label: "Profit", color: "var(--chart-1)" },
  cost: { label: "Cost", color: "var(--chart-3)" },
} satisfies ChartConfig;

type Row = {
  key: string;
  label: string;
  value: number;
  cost: number;
  profit: number;
  costLabel: string;
  profitLabel: string;
};

/* "December 2026" is too wide for six ticks, so the axis reads "Dec". */
function shortMonth(label: string) {
  return String(label || "").split(" ")[0].slice(0, 3);
}

/* A peso figure that fits an axis: ₱8k rather than ₱8,000.00. */
function axisMoney(value: number) {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1000) return "\u20b1" + Math.round(n / 100) / 10 + "k";
  return "\u20b1" + Math.round(n);
}

export function OverviewMonthsChart({ rows }: { rows: Row[] }) {
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = React.useState(FALLBACK_WIDTH);

  React.useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const read = () => {
      const measured = Math.round(box.getBoundingClientRect().width);
      /* A 0 reading means the box is hidden, not narrow: keep the width that
         already draws columns. */
      if (measured > 0) setWidth(measured);
    };
    read();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", read);
      return () => window.removeEventListener("resize", read);
    }
    const observer = new ResizeObserver(read);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const data = (rows || []).map((row) => ({
    month: shortMonth(row.label),
    full: row.label,
    cost: row.cost,
    profit: row.profit,
    costLabel: row.costLabel,
    profitLabel: row.profitLabel,
  }));

  return (
    <div
      ref={boxRef}
      className="mt-2 w-full min-w-0"
      style={{ height: CHART_HEIGHT }}
      data-overview-chart-box
    >
      <ChartContainer
        config={config}
        size={{ width, height: CHART_HEIGHT }}
        className="h-full w-full"
        data-overview-chart
      >
        <BarChart
          width={width}
          height={CHART_HEIGHT}
          data={data}
          margin={{ left: 4, right: 8, top: 8 }}
        >
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis
            tickLine={false}
            axisLine={false}
            tickMargin={6}
            width={56}
            tickFormatter={axisMoney}
          />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                labelKey="full"
                indicator="dot"
                formatter={(value, name, item) => {
                  /* The word on the tooltip is the table's own money string, never a
                     second formatting of the number. */
                  const row = item?.payload as
                    | { costLabel?: string; profitLabel?: string }
                    | undefined;
                  const money = name === "cost" ? row?.costLabel : row?.profitLabel;
                  const word =
                    config[name as keyof typeof config]?.label ?? String(name);
                  return (
                    <span className="w-full">
                      <span className="text-muted-foreground">{word}</span>
                      <span className="float-right font-mono font-medium tabular-nums">
                        {money ?? String(value)}
                      </span>
                    </span>
                  );
                }}
              />
            }
          />
          {/* No grow-in animation: the figures are read, not watched, and a
              chart that draws its final columns is what a test can see. */}
          <Bar dataKey="cost" stackId="money" fill="var(--color-cost)" isAnimationActive={false} />
          <Bar
            dataKey="profit"
            stackId="money"
            fill="var(--color-profit)"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
    </div>
  );
}
