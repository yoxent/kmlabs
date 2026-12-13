"use client";

import * as React from "react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { OverviewMonthsChart } from "@/components/shop/overview-months-chart";
import { ShareBar } from "@/components/shop/share-bar";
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
  /* The raw figures ride beside the printed ones, so the chart draws numbers and
     the table prints words; one month, one set of figures. */
  value: number;
  cost: number;
  profit: number;
  valueLabel: string;
  costLabel: string;
  profitLabel: string;
  profitIsLoss: boolean;
  adsLabel: string;
  shareLabel: string;
  /* The column's bands, each a share of that month's money. */
  costSharePct: number;
  profitSharePct: number;
  barPct: number;
  current: boolean;
};

type FilamentColor = {
  colorId: string;
  name: string;
  hex: string;
  gramsLabel: string;
  sharePct: number;
  shareLabel: string;
};

type FilamentColors = {
  name: string;
  gramsLabel: string;
  colorLabel: string;
  colors: FilamentColor[];
};

type OverviewSnapshot = {
  monthName: string;
  headline: Card[];
  pulse: Card[];
  months: MonthRow[];
  /* Null until a line can be weighed: the card then says so instead of ranking
     an empty book. */
  filamentColors: FilamentColors | null;
  topProducts: {
    name: string;
    piecesLabel: string;
    revenueLabel: string;
    sharePct: number;
    shareLabel: string;
  }[];
  /* The newest saved orders: the record's own number, buyer, total and stored
     status word. A press opens Orders; this list writes nothing. */
  recentOrders: {
    id: string;
    numberLabel: string;
    buyer: string;
    statusLabel: string;
    totalLabel: string;
    dayLabel: string;
    section: string;
  }[];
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

/* The panel's markup, given the snapshot. No hook and no effect, so a headless
   render can paint it from a plain fixture and prove every panel is present. */
export function OverviewContent({ snap }: { snap: OverviewSnapshot | null }) {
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
        {snap.headline.map((card) => (
          <StatCard key={card.key} card={card} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {snap.pulse.map((card) => (
          <StatCard key={card.key} card={card} />
        ))}
      </div>

      {/* The spool the book leans on, with its three heaviest colours. The grams
          come from the pieces Inventory deducts with, so this card and the Stock
          card read the same figure. */}
      <section className="min-w-0 rounded-lg border border-border bg-card p-3">
        <PanelHead
          title={
            snap.filamentColors
              ? `Most used colours \u00b7 ${snap.filamentColors.name}`
              : "Most used colours"
          }
          action={<SectionLink section="inventory" label="Stock" />}
        />
        {snap.filamentColors ? (
          <div className="mt-2 flex flex-col gap-2" data-overview-filament-colors>
            <p className="text-sm text-muted-foreground">
              {snap.filamentColors.gramsLabel} over {snap.filamentColors.colorLabel} on record.
            </p>
            <ul className="flex flex-wrap gap-2">
              {snap.filamentColors.colors.map((row) => (
                <li
                  key={row.colorId}
                  data-overview-filament-color={row.colorId}
                  className="flex min-w-0 flex-col gap-1 rounded-md border border-border/60 px-2 py-1.5"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {/* The swatch carries the colour's own hex, the same one the
                        library holds, so a colour is recognised before it is read. */}
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-sm border border-border/70"
                      style={{ backgroundColor: row.hex || "transparent" }}
                    />
                    <span className="min-w-0 truncate text-sm">{row.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {row.gramsLabel}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {row.shareLabel}
                    </span>
                  </span>
                  {/* A share bar reads the split at a glance; the length comes
                      from the same share the words print. */}
                  <ShareBar pct={row.sharePct} color={row.hex || "var(--chart-1)"} />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-2 text-sm text-muted-foreground">
            No order carries grams yet, so there is nothing to rank.
          </div>
        )}
      </section>

      <section className="min-w-0 rounded-lg border border-border bg-card p-3">
        <PanelHead title="Last 6 months" action={<SectionLink section="orders" label="Open Orders" />} />
        {snap.months.some((row) => row.value > 0) ? (
          <OverviewMonthsChart rows={snap.months} />
        ) : null}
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
              {snap.months.map((row) => (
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
                      {/* The chart above shows the shape of six months; this bar keeps
                          each month's share readable beside its numbers, and it is
                          the same bar the two lists below draw. */}
                      <span className="hidden sm:block">
                        <ShareBar pct={row.barPct} size="inline" />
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

      {/* The six newest saves. Every row is a button: the shops reads it like a
          row of Orders, and a press opens the table it came from. */}
      <section className="min-w-0 rounded-lg border border-border bg-card p-3">
        <PanelHead
          title="Recent orders"
          action={<SectionLink section="orders" label="Open Orders" />}
        />
        {snap.recentOrders.length ? (
          <ul className="mt-2 flex flex-col" data-overview-recent-orders>
            {snap.recentOrders.map((row) => (
              <li key={row.id} className="min-w-0 border-t border-border/60 first:border-t-0">
                <button
                  type="button"
                  data-overview-recent-order={row.numberLabel}
                  onClick={() => getKmlabsShop()?.requestSection(row.section)}
                  title={`Open ${row.numberLabel} in Orders`}
                  className="flex w-full items-baseline justify-between gap-3 py-1.5 text-left hover:bg-muted/40"
                >
                  <span className="w-20 shrink-0 font-medium tabular-nums">{row.numberLabel}</span>
                  <span className="min-w-0 flex-1 truncate">{row.buyer}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{row.statusLabel}</span>
                  <span className="shrink-0 font-medium tabular-nums" data-overview-recent-total>
                    {row.totalLabel}
                  </span>
                  <span className="w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                    {row.dayLabel}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-2 text-sm text-muted-foreground">
            No saved orders yet.
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        <section className="min-w-0 rounded-lg border border-border bg-card p-3">
          <PanelHead
            title={`Top products \u00b7 ${snap.monthName}`}
            action={<SectionLink section="products" label="Products" />}
          />
          {snap.topProducts.length ? (
            <ul className="mt-2 flex flex-col" data-overview-top-products>
              {snap.topProducts.map((row) => (
                <li
                  key={row.name}
                  className="flex items-baseline justify-between gap-3 border-t border-border/60 py-1.5 first:border-t-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{row.name}</span>
                    {/* The row's share of the month's line revenue, drawn under
                        the name at the same width its percentage prints. */}
                    <ShareBar pct={row.sharePct} />
                  </span>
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
          {snap.activity.length ? (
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

export function OverviewPanel() {
  const snap = useOverviewSnapshot();
  return <OverviewContent snap={snap} />;
}
