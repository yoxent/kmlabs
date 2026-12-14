"use client";

import * as React from "react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { OverviewMonthsChart } from "@/components/shop/overview-months-chart";
import { OverviewProductsChart } from "@/components/shop/overview-products-chart";
import { ShareBar } from "@/components/shop/share-bar";
import { Button } from "@/components/ui/button";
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
  /* The month chips' and the axis' one shortening ("Dec"), so they agree. */
  shortLabel: string;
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
  /* The tail of the list, folded into one muted legend row. Its `colorId` is
     empty because it stands for several colours, and its wedge is the neutral. */
  folded?: boolean;
};

type FilamentColors = {
  name: string;
  gramsLabel: string;
  colorLabel: string;
  legend: FilamentColor[];
  /* The CSS pie the card paints: one wedge per colour, in that colour's own hex,
     closing the circle. The card computes no share of its own. */
  pieGradient: string;
  pieLabel: string;
};

type ProductRow = {
  name: string;
  /* The row's chart tone: five rows, five colours, so a product is told apart by
     colour and not only by its name. */
  tone: string;
  pieces: number;
  revenue: number;
  sharePct: number;
  piecesLabel: string;
  shareLabel: string;
};

/* One month's ranking. The card's chips pick one of these, so a product's row
   answers for the month on the chip and never for a season added up. */
type ProductMonth = {
  key: string;
  label: string;
  shortLabel: string;
  money: number;
  moneyLabel: string;
  rows: ProductRow[];
};

type OverviewSnapshot = {
  monthName: string;
  /* The month the shop is in, as `YYYY-MM`. The products chips default to it, and
     since the strip now runs oldest first it is the last chip, not the first. */
  monthKey: string;
  headline: Card[];
  pulse: Card[];
  months: MonthRow[];
  /* Null until a line can be weighed: the card then says so instead of ranking
     an empty book. */
  filamentColors: FilamentColors | null;
  productsByMonth: ProductMonth[];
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

/* The six months' money and the work that earned it, on one card with two
   readings. Revenue leads, because the figures are what the card is opened for;
   the ranking is one press away, and its month chips then answer for a single
   month, never a season added up. All words and numbers come from the snapshot. */
function MonthsCard({
  snap,
  tab,
  monthKey,
  onTab,
  onMonth,
}: {
  snap: OverviewSnapshot;
  tab: "revenue" | "products";
  monthKey: string;
  onTab?: (next: "revenue" | "products") => void;
  onMonth?: (key: string) => void;
}) {
  /* The chips run oldest to newest, the same way the chart's axis and the table
     read. Nothing pressed yet selects the month the shop is in — which is now the
     rightmost chip, not the first — so the card opens on today's month and a
     press moves it. */
  const selected = snap.productsByMonth.find((month) => month.key === monthKey)
    || snap.productsByMonth.find((month) => month.key === snap.monthKey)
    || snap.productsByMonth[snap.productsByMonth.length - 1];
  return (
    <section
      className="flex min-w-0 flex-col rounded-lg border border-border bg-card p-3"
      data-overview-months-card
    >
      <PanelHead
        title={`Last ${snap.months.length} months`}
        action={
          <div
            className="inline-flex rounded-4xl border border-border p-0.5"
            role="group"
            aria-label="Last months view"
          >
            <Button
              type="button"
              size="sm"
              variant={tab === "revenue" ? "secondary" : "ghost"}
              aria-pressed={tab === "revenue"}
              data-overview-tab="revenue"
              onClick={() => onTab?.("revenue")}
            >
              Revenue
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "products" ? "secondary" : "ghost"}
              aria-pressed={tab === "products"}
              data-overview-tab="products"
              onClick={() => onTab?.("products")}
            >
              Top products
            </Button>
          </div>
        }
      />

      {/* Both readings share one grid cell, so the card is always as tall as the
          taller of the two. A `min-h` would rot the moment a month's ranking grew
          a row; this cannot. The reading that is not selected is `invisible` (it
          keeps its place in the layout, so the height is the taller reading's,
          but nothing paints and a press cannot land), `inert` (its controls leave
          the tab order) and `aria-hidden` (it leaves the accessibility tree). */}
      <div className="grid min-h-0 flex-1">
        <div
          data-overview-tabpanel="revenue"
          aria-hidden={tab === "revenue" ? undefined : true}
          inert={tab === "revenue" ? undefined : true}
          className={cn(
            "col-start-1 row-start-1 min-w-0",
            tab === "revenue" ? "" : "invisible pointer-events-none",
          )}
        >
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
                        {/* The chart above shows the shape of six months; this bar
                            keeps each month's share readable beside its numbers,
                            and it is the same bar the ranking draws. */}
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
        </div>

        <div
          data-overview-tabpanel="products"
          aria-hidden={tab === "products" ? undefined : true}
          inert={tab === "products" ? undefined : true}
          className={cn(
            "col-start-1 row-start-1 flex min-w-0 flex-col",
            tab === "products" ? "" : "invisible pointer-events-none",
          )}
        >
          {/* The month strip IS the picker: the same six columns Revenue draws, each
              one a press that ranks its month below. No chip row of its own, so both
              readings of this card are one picture. */}
          <OverviewProductsChart
            months={snap.months}
            selectedKey={selected?.key || snap.monthKey}
            onPick={onMonth}
          />
          {selected && selected.rows.length ? (
            <ul className="mt-2 flex flex-col" data-overview-top-products>
                {selected.rows.map((row) => (
                  <li
                    key={row.name}
                    data-overview-product-tone={row.tone}
                    className="flex items-baseline justify-between gap-3 border-t border-border/60 py-1.5 first:border-t-0"
                  >
                    <span className="flex min-w-0 flex-1 items-start gap-2">
                      {/* The row's own tone, the same one its bar wears: five rows,
                          five colours, so products are told apart by colour as well
                          as by name. The tone comes from the snapshot, not from an
                          index this component would have to keep in step. */}
                      <span
                        aria-hidden="true"
                        className="mt-1 size-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: row.tone }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{row.name}</span>
                        {/* The row's bar carries the same tone, so its length and its
                            colour both point at this product. */}
                        <ShareBar pct={row.sharePct} color={row.tone} />
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {row.piecesLabel}
                    </span>
                    {/* No money on this row: the Revenue tab owns the figures, and
                        the card ranks the work. The share says the weight. */}
                    <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                      {row.shareLabel}
                    </span>
                  </li>
                ))}
              </ul>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground" data-overview-top-products-empty>
              {/* Two empty months say different things: no money at all, or money
                  with no line to name. Saying "no money" over a month that earned
                  would be the card contradicting its own Revenue reading. */}
              {selected && selected.money > 0
                ? `No line in ${selected.label} to rank.`
                : `No money in ${selected?.label || "these months"}, so there is nothing to rank.`}
            </div>
          )}
          {/* The ranking names products, and Products is the section that owns a
              product's name, so the doorway sits under the ranking it opens from. */}
          <div className="mt-2 flex justify-end">
            <SectionLink section="products" label="Products" />
          </div>
        </div>
      </div>
    </section>
  );
}

/* The spool the book leans on, as a pie of every colour it carries. The grams are
   the pieces Inventory deducts with, so this card and the Stock card read the same
   figure; the wedges are the same shares the legend prints, and both are built in
   `view-overview.mjs`, so this component computes nothing.

   The legend sits **under** the circle, not beside it: the card shares a row with
   the six months, so its width is the narrower column, and a legend beside a pie
   in that width squeezed both. Stacked, the circle keeps its size and the words
   take the card's full width. */
function ColoursCard({ colours }: { colours: FilamentColors | null }) {
  return (
    <section
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card p-3 xl:absolute xl:inset-0"
      data-overview-colours-card
    >
      <PanelHead
        title={colours ? `Most used colours \u00b7 ${colours.name}` : "Most used colours"}
        action={<SectionLink section="inventory" label="Stock" />}
      />
      {colours ? (
        <div className="mt-2 flex min-h-0 flex-1 flex-col gap-3" data-overview-filament-colors>
          <p className="shrink-0 text-sm text-muted-foreground">
            {colours.gramsLabel} over {colours.colorLabel} on record.
          </p>
          {/* A pie, not a row of bars: every colour in the spool gets a wedge in
              its own hex, so the circle closes and the split reads at a glance.
              The words live in `aria-label` for a reader that cannot see it.

              The outline is a `ring`, not a `border`: a border is painted OVER the
              background box, so a translucent one (`border-border/70`) picked up
              whichever wedge sat beneath it and printed a different rim colour at
              every wedge edge — the "colours on the edge" a reader sees that are
              in no legend row. A ring is a box-shadow outside the border box, so
              the wedges keep their full circle and the outline is one flat tone. */}
          <div
            role="img"
            aria-label={colours.pieLabel}
            data-overview-pie
            className="mx-auto size-40 shrink-0 rounded-full ring-1 ring-border"
            style={{ backgroundImage: colours.pieGradient }}
          />
          {/* The legend fills what the months card leaves under the pie, then
              scrolls (owner, 2026-12-14). Months owns the row height; this list
              never grows the pair. `scrollbar-gutter: stable` keeps gram/% clear
              of the track when the bar is visible. */}
          <ul
            className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable]"
            data-overview-pie-legend
          >
            {colours.legend.map((row) => (
              <li
                key={row.colorId || row.name}
                data-overview-filament-color={row.colorId || "rest"}
                className="flex h-7 min-w-0 shrink-0 items-center justify-between gap-2 border-t border-border/60 first:border-t-0"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {/* The swatch carries the colour's own hex, the same one the
                      library holds and the wedge paints. */}
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-sm border border-border/70"
                    style={{ backgroundColor: row.hex || "var(--muted-foreground)" }}
                  />
                  <span className="min-w-0 truncate text-sm">{row.name}</span>
                </span>
                {/* ~10px off the track when the list scrolls; harmless inset when
                    every row already fits (owner, 2026-12-14). */}
                <span className="shrink-0 pr-2.5 text-right text-xs text-muted-foreground tabular-nums">
                  {row.gramsLabel} · {row.shareLabel}
                </span>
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
  );
}

/* The panel's markup, given the snapshot. No hook and no effect, so a headless
   render can paint it from a plain fixture and prove every panel is present.

   `tab` and `monthKey` are the card's two pieces of presentation state: which
   reading of the six months is on screen (Revenue or Top products) and which
   month chip was pressed. Both live in the panel that owns them, default to
   Revenue and the month the shop is in, and are never written to `app_state` —
   a reader opening Orders must not change what the Overview shows. */
export function OverviewContent({
  snap,
  tab = "revenue",
  monthKey = "",
  onTab,
  onMonth,
}: {
  snap: OverviewSnapshot | null;
  tab?: "revenue" | "products";
  monthKey?: string;
  onTab?: (next: "revenue" | "products") => void;
  onMonth?: (key: string) => void;
}) {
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

      {/* Two readings side by side: months on the left, colours on the right.
          The months card owns the row height — when its table already fits, that
          is the preferred height (owner, 2026-12-14). On xl the colours card is
          absolutely filled into a stretched cell (`max-xl:contents` drops the
          wrapper on narrow screens), so a long legend scrolls and cannot grow
          the months card. */}
      <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {/* One card, two readings of the same six months: the money (Revenue) and
          the work that earned it (Top products). Revenue leads, because the
          figures are what the card is opened for; the ranking is one press away
          and the month chips then answer for a single month, never a season. */}
      <MonthsCard
        snap={snap}
        tab={tab}
        monthKey={monthKey}
        onTab={onTab}
        onMonth={onMonth}
      />

      <div className="min-w-0 max-xl:contents xl:relative" data-overview-colours-slot>
        <ColoursCard colours={snap.filamentColors} />
      </div>
      </div>

      {/* The six newest saves and the newest dated facts, side by side: both are
          "what just happened", one in orders and one across the shop. Every order
          row is a button, because the shop reads it like a row of Orders. */}
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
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

/* The mounted panel: the snapshot hook, plus the two pieces of presentation
   state the card owns (which tab, which month chip). They live here, not in
   `app_state`, so opening the Overview always starts on Revenue and the month the
   shop is in — the same defaults a headless render uses. */
export function OverviewPanel() {
  const snap = useOverviewSnapshot();
  const [tab, setTab] = React.useState<"revenue" | "products">("revenue");
  const [monthKey, setMonthKey] = React.useState("");
  return (
    <OverviewContent
      snap={snap}
      tab={tab}
      monthKey={monthKey}
      onTab={setTab}
      onMonth={setMonthKey}
    />
  );
}
