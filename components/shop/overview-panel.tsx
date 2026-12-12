"use client";

import * as React from "react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { cn } from "cn";

/* The Overview paints one snapshot built by `overviewView`. Every figure on it
   comes from `overview-metrics.mjs`, the same getters Orders, Calculator,
   Inventory and the tab chips read, so this panel never computes a number.
   A press only moves to the section that owns the work; nothing here writes. */

type Card = {
  key: string;
  label: string;
  valueLabel: string;
  subLabel: string;
  /* The free-labour count has its own line, so it stays apart from the headline
     and is read without mixing it into the order pools. */
  labourLabel?: string;
  tone: string;
  section: string;
};

type MonthRow = {
  key: string;
  label: string;
  valueLabel: string;
  costLabel: string;
  profitLabel: string;
  profitIsLoss: boolean;
  adsLabel: string;
  shareLabel: string;
  barPct: number;
  current: boolean;
};

type OverviewSnapshot = {
  monthName: string;
  headline: Card[];
  pulse: Card[];
  months: MonthRow[];
  topProducts: { name: string; piecesLabel: string; revenueLabel: string; shareLabel: string }[];
  activity: {
    kind: string;
    dayLabel: string;
    title: string;
    detail: string;
    amountLabel: string;
    section: string;
  }[];
  activityNote: string;
};

function useOverviewSnapshot(): OverviewSnapshot | null {
  const [snap, setSnap] = React.useState<OverviewSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("overview");
      if (initial) setSnap(initial as OverviewSnapshot);
      unsub = shop.subscribeView("overview", (next) => {
        setSnap(next as OverviewSnapshot | null);
      });
      return true;
    };
    const poll = () => {
      if (attach()) return;
      delay = Math.min(Math.round(delay * 1.2), 500);
      timer = window.setTimeout(poll, delay);
    };
    if (!attach()) poll();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      unsub?.();
    };
  }, []);

  return snap;
}

const TONE_VALUE: Record<string, string> = {
  mid: "text-amber-600 dark:text-amber-400",
  off: "text-rose-600 dark:text-rose-400",
};

function StatCard({ card }: { card: Card }) {
  return (
    <button
      type="button"
      data-overview-card={card.key}
      title={`Open ${card.section}`}
      onClick={() => getKmlabsShop()?.requestSection(card.section)}
      className="flex min-w-0 flex-col items-start gap-1 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-muted/40"
    >
      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {card.label}
      </span>
      <span
        className={cn(
          "text-xl font-semibold tabular-nums",
          card.tone ? TONE_VALUE[card.tone] : "text-foreground",
        )}
      >
        {card.valueLabel}
      </span>
      <span className="text-xs text-muted-foreground">{card.subLabel}</span>
      {card.labourLabel ? (
        <span className="text-xs text-muted-foreground" data-overview-labour>
          {card.labourLabel}
        </span>
      ) : null}
    </button>
  );
}

function PanelHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="m-0 text-sm font-[650] tracking-[.02em] uppercase text-muted-foreground">
        {title}
      </h3>
      {action}
    </div>
  );
}

function SectionLink({ section, label }: { section: string; label: string }) {
  return (
    <button
      type="button"
      className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      onClick={() => getKmlabsShop()?.requestSection(section)}
    >
      {label}
    </button>
  );
}

const KIND_LABELS: Record<string, string> = {
  invoice: "Bill issued",
  payment: "Payment",
  order: "Order saved",
  receive: "Stock received",
};

export function OverviewPanel() {
  const snap = useOverviewSnapshot();

  if (!snap) {
    return (
      <div className="flex min-w-0 flex-col gap-4" data-overview-panel>
        <div className="text-sm text-muted-foreground">Loading the shop's figures…</div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4" data-overview-panel>
      <div className="min-w-0">
        <h2 className="text-base font-semibold">Overview</h2>
        <p className="text-sm text-muted-foreground">
          What {snap.monthName} earned, what is still open, and what is waiting on you.
          Press a card to open the section that owns it.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(snap.headline || []).map((card) => (
          <StatCard key={card.key} card={card} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(snap.pulse || []).map((card) => (
          <StatCard key={card.key} card={card} />
        ))}
      </div>

      <section className="min-w-0 rounded-lg border border-border bg-card p-3">
        <PanelHead title="Last 6 months" action={<SectionLink section="orders" label="Open Orders" />} />
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" data-overview-months>
            <thead className="text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Month</th>
                <th className="px-2 py-1.5 text-right font-medium">Money in</th>
                <th className="px-2 py-1.5 text-right font-medium">Cost</th>
                <th className="px-2 py-1.5 text-right font-medium">Profit</th>
                <th className="px-2 py-1.5 text-right font-medium">Ads</th>
                <th className="px-2 py-1.5 text-right font-medium">Ads / sales</th>
              </tr>
            </thead>
            <tbody>
              {(snap.months || []).map((row) => (
                <tr
                  key={row.key}
                  data-overview-month={row.key}
                  data-current={row.current ? "1" : undefined}
                  className={cn("border-t border-border/60", row.current && "bg-muted/30")}
                >
                  <td className="px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      {/* The month name stays on one line: a wrapped "September"
                          pushed every column beside it. */}
                      <span
                        className={cn(
                          "w-36 shrink-0 whitespace-nowrap",
                          row.current && "font-medium",
                        )}
                      >
                        {row.label}
                      </span>
                      {/* A plain bar: the shop has no chart library, and six rows do
                          not need one. */}
                      <span
                        aria-hidden="true"
                        className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted sm:block"
                      >
                        <span
                          className="block h-full rounded-full bg-foreground/40"
                          style={{ width: `${row.barPct}%` }}
                        />
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{row.valueLabel}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                    {row.costLabel}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-1.5 text-right tabular-nums",
                      row.profitIsLoss && "text-rose-600 dark:text-rose-400",
                    )}
                  >
                    {row.profitLabel}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                    {row.adsLabel}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                    {row.shareLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        <section className="min-w-0 rounded-lg border border-border bg-card p-3">
          <PanelHead
            title={`Top products \u00b7 ${snap.monthName}`}
            action={<SectionLink section="products" label="Products" />}
          />
          {(snap.topProducts || []).length ? (
            <ul className="mt-2 flex flex-col" data-overview-top-products>
              {snap.topProducts.map((row) => (
                <li
                  key={row.name}
                  className="flex items-baseline justify-between gap-3 border-t border-border/60 py-1.5 first:border-t-0"
                >
                  <span className="min-w-0 truncate">{row.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{row.piecesLabel}</span>
                  <span className="shrink-0 text-right">
                    <span className="font-medium tabular-nums" data-overview-revenue>
                      {row.revenueLabel}
                    </span>
                    <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                      {row.shareLabel}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">
              No money in {snap.monthName}, so there is nothing to rank.
            </div>
          )}
        </section>

        <section className="min-w-0 rounded-lg border border-border bg-card p-3">
          <PanelHead title="Recent activity" />
          {(snap.activity || []).length ? (
            <ol className="mt-2 flex flex-col" data-overview-activity>
              {snap.activity.map((row, index) => (
                <li
                  key={`${row.kind}-${row.dayLabel}-${index}`}
                  className="flex items-baseline justify-between gap-3 border-t border-border/60 py-1.5 first:border-t-0"
                >
                  <span className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      {KIND_LABELS[row.kind] || row.kind}
                    </span>
                    <span className="block truncate">{row.title}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-muted-foreground">
                    {row.detail}
                    {row.amountLabel ? (
                      <span className="ml-2 font-medium tabular-nums text-foreground">
                        {row.amountLabel}
                      </span>
                    ) : null}
                    <span className="ml-2 tabular-nums">{row.dayLabel}</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">
              Nothing dated on record yet.
            </div>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">{snap.activityNote}</p>
        </section>
      </div>
    </div>
  );
}
