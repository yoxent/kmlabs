"use client";

import * as React from "react";
import {
  RiFacebookFill,
  RiInformationLine,
  RiInstagramLine,
  RiShareLine,
  RiThreadsLine,
  RiUserLine,
  type RemixiconComponentType,
} from "@remixicon/react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { RowActionsMenu } from "@/components/shop/row-actions-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

export type SocialRow = { platform: string; handle: string };

type StatusCell = {
  track: string;
  label: string;
  tone: "on" | "mid" | "off" | string;
  dateLabel: string | null;
  isSet: boolean;
};

type OrderRow = {
  id: string;
  editing: boolean;
  settled: boolean;
  /** Delivered while the ledger is short: open, and marked as delivered. */
  deliveredOpen: boolean;
  issueCount: number;
  /** The sentences the same `quoteIssues` call gave the Quotation strip. */
  issueTexts: string[];
  numberLabel: string;
  /** The live INV number this quote was billed as; "" before one is issued. */
  invoiceNumber?: string;
  buyer: string;
  isTest: boolean;
  social: SocialRow[];
  quoteDateLabel: string;
  deliveryDateLabel: string;
  itemCount: number;
  totalLabel: string;
  statuses: StatusCell[];
};

type OrdersEmpty =
  | { kind: "none" }
  | { kind: "hidden-match"; hiddenMatch: number; cta: "show-completed" }
  | { kind: "all-finished"; hiddenCount: number; cta: "show-completed" }
  | { kind: "no-match"; search: string; totalQuotes: number; hiddenCount?: number }
  | { kind: "no-open" };

export type OrdersSnapshot = {
  summary: {
    count: number;
    totalLabel: string;
    costLabel: string;
    costNotes: string[];
    profitLabel: string;
    profitIsLoss: boolean;
  };
  month: null | {
    selectedKey: string;
    options: { key: string; label: string }[];
    count: number;
    valueLabel: string;
    costLabel: string;
    profitLabel: string;
    profitIsLoss: boolean;
  };
  /* Absent on a snapshot built by an older blob, like `customers`. The grouping
     key a directory row opened, plus the name to say it by. */
  customerFilter?: { key: string; name: string; isName: boolean } | null;
  toolbar: {
    search: string;
    showCompleted: boolean;
    sortKey: string;
    sortDir: string;
  };
  empty: OrdersEmpty | null;
  rows: OrderRow[];
  hiddenCompletedCount: number;
};

const SORT_COLUMNS: {
  key: string;
  label: string;
  className?: string;
  aria: string;
}[] = [
  { key: "number", label: "Quote no.", aria: "Sort by quote number" },
  /* Wide enough for a short name and one tag on one line. Left, because the name
     starts at the left edge of the run beneath it. */
  {
    key: "buyer",
    label: "Buyer",
    className: "min-w-[11.5rem] text-left",
    aria: "Sort by buyer",
  },
  { key: "date", label: "Quote date", className: "hidden xl:table-cell", aria: "Sort by quote date" },
  /* The first column to go, and the only one gated past `xl`: the Delivery
     status pill already says where the order stands, and the table fits a 1280
     window without a sideways scroll only once this date waits for `2xl`. */
  {
    key: "deliveryDate",
    label: "Delivery date",
    className: "hidden 2xl:table-cell",
    aria: "Sort by delivery date",
  },
  { key: "items", label: "Items", className: "text-right", aria: "Sort by items" },
  { key: "total", label: "Grand total", className: "text-right", aria: "Sort by grand total" },
  /* Below `xl` these four columns close; their words stack under the buyer name
     instead, so a 1024 window still reads where each order stands. */
  { key: "order", label: "Order", className: "hidden xl:table-cell", aria: "Sort by order status" },
  { key: "pay", label: "Payment", className: "hidden xl:table-cell", aria: "Sort by payment status" },
  {
    key: "delivery",
    label: "Delivery",
    className: "hidden xl:table-cell",
    aria: "Sort by delivery status",
  },
  {
    key: "production",
    label: "Production",
    className: "hidden xl:table-cell",
    aria: "Sort by production status",
  },
];

function defaultCustSortDir(key: string): "asc" | "desc" {
  return key === "deliveryDate" || key === "items" || key === "total" ? "desc" : "asc";
}

function otherSortDir(dir: string): "asc" | "desc" {
  return dir === "asc" ? "desc" : "asc";
}

function nextCustSort(sortKey: string, sortDir: string, clicked: string): string {
  if (sortKey === clicked) return `${clicked}-${otherSortDir(sortDir)}`;
  return `${clicked}-${defaultCustSortDir(clicked)}`;
}

function useOrdersSnapshot(): OrdersSnapshot | null {
  const [snap, setSnap] = React.useState<OrdersSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("orders");
      if (initial) setSnap(initial as OrdersSnapshot);
      unsub = shop.subscribeView("orders", (next) => {
        setSnap(next as OrdersSnapshot | null);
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

function statToneClass(tone: string): string {
  if (tone === "on") {
    return "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (tone === "mid") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-400";
  }
  return "border-border bg-muted text-muted-foreground";
}

/* The tags beside a buyer name share one shape. The Delivered tag is amber, not
   the status pill's green: the row already shows a green `Delivered` in the
   Delivery column, and a second green word reads as a status, not a note. */
/* One sentence per line: the badge's title and its tooltip read one string. */
const ISSUE_SEPARATOR = String.fromCharCode(10);

/* Below `xl` the four status words drop under the buyer name, inside that cell: a
   1024 window holds 727px for a table that needs 978, and the pills that fell off
   the end were the ones that say where the order stands. Under the name they wrap
   in the 184px column, so no word is cut and no column is hidden. */
const STATUS_UNDER_NAME = "hidden md:flex xl:hidden";

const rowTagClass =
  "inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide";

/* `compact` tightens the padding only, for the stack under the buyer name: the
   longest four pills need about 265px and the cell gives them about 250, so at the
   full padding the fourth wrapped alone onto a second line. The word, the size and
   the tone are the same, so both rows read the same pills. */
function StatusPill({ status, compact = false }: { status: StatusCell; compact?: boolean }) {
  const title = status.dateLabel
    ? `${status.label} — ${status.dateLabel}`
    : status.label;
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate rounded-full border py-0.5 text-xs font-semibold whitespace-nowrap",
        compact ? "px-1" : "px-2",
        statToneClass(status.tone),
        status.dateLabel && "cursor-help",
      )}
      title={status.dateLabel ?? undefined}
      aria-label={title}
    >
      {status.label}
    </span>
  );
}

/* Hover or focus lists the sentences the Quotation strip shows, so the count
   never hides what it counts. React state, not a CSS variant: the list must
   open on keyboard focus as well, and it closes when the pointer or the focus
   leaves. */
function IssueBadge({ count, texts }: { count: number; texts: string[] }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span
      className="relative inline-flex min-w-6 items-center justify-center rounded-full bg-amber-500/15 px-1.5 text-xs font-semibold text-amber-800"
      tabIndex={0}
      title={texts.join(ISSUE_SEPARATOR)}
      aria-label={`${count} open issue${count === 1 ? "" : "s"}: ${texts.join(" ")}`}
      data-order-issues={texts.join(ISSUE_SEPARATOR)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {count}
      {open ? (
        <span
          role="tooltip"
          className="absolute left-0 top-full z-30 mt-1 w-max max-w-[22rem] rounded-md border border-border bg-popover px-2 py-1.5 text-left text-xs font-normal whitespace-normal text-popover-foreground shadow-md"
        >
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {texts.map((issue) => (
              <li key={issue} className="m-0">
                {issue}
              </li>
            ))}
          </ul>
        </span>
      ) : null}
    </span>
  );
}
function socialPlatformIcon(platform: string): RemixiconComponentType {
  if (platform === "Instagram") return RiInstagramLine;
  if (platform === "Threads") return RiThreadsLine;
  if (platform === "Personal") return RiUserLine;
  return RiFacebookFill;
}

export function SocialCell({ social }: { social: SocialRow[] }) {
  const seen = new Set<string>();
  const items = social.filter((s) => {
    const handle = String(s.handle || "").trim();
    if (!handle) return false;
    const platform = s.platform || "Facebook";
    if (seen.has(platform)) return false;
    seen.add(platform);
    return true;
  });
  if (!items.length) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <span className="inline-flex items-center justify-center gap-1">
      {items.map((s) => {
        const Icon = socialPlatformIcon(s.platform);
        const label = `${s.platform}: ${s.handle}`;
        return (
          <span
            key={s.platform}
            title={label}
            aria-label={s.platform}
            className="inline-flex size-4 text-muted-foreground"
          >
            <Icon className="size-4" aria-hidden />
          </span>
        );
      })}
    </span>
  );
}

function EmptyState({
  empty,
  onShowCompleted,
}: {
  empty: OrdersEmpty;
  onShowCompleted: () => void;
}) {
  if (empty.kind === "none" || empty.kind === "no-open") {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <div className="text-lg font-semibold">No orders yet</div>
        <p className="mt-2 text-sm text-muted-foreground">
          Save a quote from the Quotation tab and it will appear here.
        </p>
      </div>
    );
  }
  if (empty.kind === "hidden-match") {
    const n = empty.hiddenMatch;
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <div className="text-lg font-semibold">No open order matches</div>
        <p className="mt-2 text-sm text-muted-foreground">
          {n === 1 ? "1 finished order matches" : `${n} finished orders match`} and{" "}
          {n === 1 ? "is" : "are"} hidden.
        </p>
        <Button type="button" size="sm" className="mt-4" onClick={onShowCompleted}>
          Show completed
        </Button>
      </div>
    );
  }
  if (empty.kind === "all-finished") {
    const n = empty.hiddenCount;
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <div className="text-lg font-semibold">Every order is finished</div>
        <p className="mt-2 text-sm text-muted-foreground">
          {n === 1 ? "1 finished order is" : `${n} finished orders are`} hidden.
        </p>
        <Button type="button" size="sm" className="mt-4" onClick={onShowCompleted}>
          Show completed
        </Button>
      </div>
    );
  }
  if (empty.kind === "no-match") {
    const hidden = empty.hiddenCount ?? 0;
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <div className="text-lg font-semibold">No matching orders</div>
        <p className="mt-2 text-sm text-muted-foreground">
          No open order matches that search.
          {hidden
            ? ` ${hidden} finished ${hidden === 1 ? "order is" : "orders are"} hidden as well.`
            : ` Clear it to see all ${empty.totalQuotes}.`}
        </p>
      </div>
    );
  }
  return null;
}

/** Presentational Orders tab; snapshot and intents come from the shop bridge. */
export function OrdersPanel() {
  const snap = useOrdersSnapshot();

  if (!snap) return null;

  const shop = getKmlabsShop();
  const orders = shop?.orders;

  const onSort = (key: string) => {
    if (!orders) return;
    orders.setSort(
      nextCustSort(snap.toolbar.sortKey, snap.toolbar.sortDir, key),
    );
  };

  const sortAria = (key: string): "ascending" | "descending" | "none" => {
    if (snap.toolbar.sortKey !== key) return "none";
    return snap.toolbar.sortDir === "desc" ? "descending" : "ascending";
  };

  const showTable = snap.rows.length > 0;
  const customerFilter = snap.customerFilter ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-4" data-orders-panel>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetricCard
            label="Recorded orders"
            value={String(snap.summary.count)}
            action={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Product summary of recorded orders"
                onClick={(ev) => orders?.openDemand(ev.currentTarget)}
              >
                <RiInformationLine className="size-4" />
              </Button>
            }
          />
          <MetricCard label="Total value" value={snap.summary.totalLabel} />
          <MetricCard
            label="Mfg cost"
            value={snap.summary.costLabel}
            note={snap.summary.costNotes.join("\n")}
            action={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Manufacturing cost breakdown"
                onClick={(ev) => orders?.openCost(ev.currentTarget)}
              >
                <RiInformationLine className="size-4" />
              </Button>
            }
          />
          <MetricCard
            label="Total profit"
            value={snap.summary.profitLabel}
            valueClassName={snap.summary.profitIsLoss ? "text-destructive" : undefined}
          />
        </div>

        {snap.month ? (
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div className="text-xs font-medium text-muted-foreground">
                Monthly preview · by DP paid
              </div>
              <select
                className="h-8 max-w-full rounded-lg border border-input bg-input/30 px-2 text-xs"
                aria-label="Month by DP paid"
                value={snap.month.selectedKey}
                onChange={(e) => orders?.setMonth(e.target.value)}
              >
                {snap.month.options.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MetricMini label="Orders" value={String(snap.month.count)} />
              <MetricMini label="Value" value={snap.month.valueLabel} testId="orders-month-value" />
              <MetricMini label="Mfg cost" value={snap.month.costLabel} />
              <MetricMini
                label="Profit"
                value={snap.month.profitLabel}
                valueClassName={snap.month.profitIsLoss ? "text-destructive" : undefined}
              />
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">Orders</h2>
          <p className="text-sm text-muted-foreground">
            Saved quotations, earliest quote date first. Load one to reopen it in the Quotation tab.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-4xl border border-border p-0.5"
            role="group"
            aria-label="Completed quotes"
          >
            <Button
              type="button"
              size="sm"
              variant={snap.toolbar.showCompleted ? "secondary" : "ghost"}
              aria-pressed={snap.toolbar.showCompleted}
              onClick={() => orders?.setShowCompleted(true)}
            >
              Show completed
            </Button>
            <Button
              type="button"
              size="sm"
              variant={!snap.toolbar.showCompleted ? "secondary" : "ghost"}
              aria-pressed={!snap.toolbar.showCompleted}
              onClick={() => orders?.setShowCompleted(false)}
            >
              Hide completed
            </Button>
          </div>
          {/* A hidden header cannot sort its column, so this select must last as
              long as the last one: the Delivery date, gated at `2xl`. */}
          <div className="flex items-center gap-1 2xl:hidden" data-orders-sort>
            <span className="text-xs text-muted-foreground">Sort</span>
            <select
              className="h-8 max-w-full rounded-lg border border-input bg-input/30 px-2 text-xs"
              aria-label="Sort orders by"
              value={snap.toolbar.sortKey}
              onChange={(e) =>
                orders?.setSort(
                  nextCustSort(snap.toolbar.sortKey, snap.toolbar.sortDir, e.target.value),
                )
              }
            >
              {SORT_COLUMNS.map((col) => (
                <option key={col.key} value={col.key}>
                  {col.label}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={
                snap.toolbar.sortDir === "desc" ? "Sort ascending" : "Sort descending"
              }
              title={snap.toolbar.sortDir === "desc" ? "Sort ascending" : "Sort descending"}
              onClick={() =>
                orders?.setSort(
                  `${snap.toolbar.sortKey}-${otherSortDir(snap.toolbar.sortDir)}`,
                )
              }
            >
              {snap.toolbar.sortDir === "desc" ? "▼" : "▲"}
            </Button>
          </div>
          <Input
            type="search"
            className="w-full min-w-[12rem] md:w-64"
            placeholder="Search buyer, number, or contact"
            aria-label="Search orders"
            value={snap.toolbar.search}
            onChange={(e) => orders?.setSearch(e.target.value)}
          />
          <Button type="button" variant="outline" onClick={() => orders?.refresh()}>
            Refresh
          </Button>
        </div>
      </div>

      {/* A row click leaves the quote list filtered by one customer, so the filter
          has to be visible: a shorter list with nothing explaining it reads as
          missing data. */}
      {customerFilter ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs"
          data-customer-filter={customerFilter.key}
        >
          <span className="text-muted-foreground">Quotes for</span>
          <span className="font-medium">{customerFilter.name}</span>
          {customerFilter.isName ? (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              by name
            </span>
          ) : null}
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="ml-auto"
            onClick={() => orders?.clearCustomerFilter()}
          >
            Show all quotes
          </Button>
        </div>
      ) : null}

      {/* `min-w-0`: the table's 44rem minimum is the scroller's content, not the
          panel's. Without it the flex column sized to that minimum, and at 768
          with the sidebar open the whole page scrolled sideways instead of the
          table scrolling inside its own box. */}
      {showTable ? (
        <div className="relative min-w-0 overflow-x-auto rounded-xl ring-1 ring-border">
          {/* `relative`: a screen-reader label inside a row is `sr-only` (absolute).
              With no positioned box inside the scroller its containing block was the
              page's relative wrapper, so the label sat at the table's far right, out
              of the clip, and the whole page scrolled 194px at 768. Positioned here,
              it is clipped and scrolled with the table. */}
          {/* A ring, not a border: the table's minimum fills this box, so 2px of
              border showed a scrollbar at 1280. */}
          {/* The cells keep 10px, each stating its own padding: a table-wide
              rule outranked the social cells and needed four extra selectors to
              give their wider left edge back. The room for a short name and its
              tag comes from the Buyer column's `min-w` and the panel's gutter,
              never from packing the columns closer. */}
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                <th className="w-10 px-2.5 py-2" aria-label="Order progress" />
                {SORT_COLUMNS.map((col, i) => (
                  <React.Fragment key={col.key}>
                    {i === 2 ? (
                      <th
                        className="col-social hidden w-px pl-4 pr-2 whitespace-nowrap py-2 text-center xl:table-cell"
                        aria-label="Social platform"
                      >
                        <RiShareLine className="mx-auto size-3.5" aria-hidden />
                      </th>
                    ) : null}
                    <th
                      className={cn("px-2.5 py-2", col.className)}
                      aria-sort={sortAria(col.key)}
                    >
                      <button
                        type="button"
                        className={cn(
                          "inline-flex items-center gap-1 hover:text-foreground",
                          snap.toolbar.sortKey === col.key && "text-foreground",
                        )}
                        aria-label={col.aria}
                        aria-pressed={snap.toolbar.sortKey === col.key}
                        onClick={() => onSort(col.key)}
                      >
                        <span>{col.label}</span>
                        {snap.toolbar.sortKey === col.key ? (
                          <span aria-hidden className="text-[10px]">
                            {snap.toolbar.sortDir === "desc" ? "▼" : "▲"}
                          </span>
                        ) : null}
                      </button>
                    </th>
                  </React.Fragment>
                ))}
                <th className="w-px px-2.5 py-2 text-right">
                  <span className="sr-only">Row actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {snap.rows.map((row) => (
                <tr
                  key={row.id}
                  data-record={row.id}
                  className={cn(
                    "border-b border-border/70 last:border-b-0 hover:bg-muted/40",
                    row.settled && "opacity-80",
                    row.issueCount > 0 && !row.settled && "bg-amber-500/5",
                  )}
                >
                  <td className="px-2.5 py-2 text-center text-xs">
                    {row.settled ? (
                      <span
                        className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600"
                        title="Order complete"
                        aria-label="Order complete"
                      >
                        ✓
                      </span>
                    ) : row.issueCount > 0 ? (
                      <IssueBadge count={row.issueCount} texts={row.issueTexts} />
                    ) : null}
                  </td>
                  <td
                    className={cn(
                      "px-2.5 py-2 font-mono text-xs tabular-nums",
                      row.editing && "font-semibold text-primary",
                    )}
                  >
                    <div>{row.numberLabel}</div>
                    {row.invoiceNumber ? (
                      <div
                        className="font-sans text-[10px] font-normal text-muted-foreground"
                        title="This quote has been billed. The bill does not change when the quote does."
                        data-order-billed={row.invoiceNumber}
                      >
                        Billed {row.invoiceNumber}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2 text-left">
                    {/* The tags ride beside the name when the cell has room and
                        drop to the next line together when it does not: a wrap
                        inside the tag run is what split Test from Delivered, and
                        a plain inline run dropped both under short names too. */}
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                      <span className="font-medium">{row.buyer}</span>
                      {row.isTest || row.deliveredOpen ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          {row.isTest ? (
                            <span className={cn(rowTagClass, "bg-muted text-muted-foreground")}>
                              Test
                            </span>
                          ) : null}
                          {/* Out, but the money is short, so the row is open:
                              without this chip a delivered order looks like
                              work still to do. */}
                          {row.deliveredOpen ? (
                            <span
                              className={cn(
                                rowTagClass,
                                "bg-amber-500/15 text-amber-800 dark:text-amber-400",
                              )}
                              title="Delivered. The payments are short of the total, so the row stays open."
                              data-order-delivered
                            >
                              Delivered
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={cn(
                        "mt-1 flex-wrap items-center gap-0.5",
                        STATUS_UNDER_NAME,
                      )}
                      data-order-status-stack
                    >
                      {row.statuses.map((st) => (
                        <StatusPill key={st.track} status={st} compact />
                      ))}
                    </div>
                  </td>
                  <td className="col-social hidden w-px pl-4 pr-2 whitespace-nowrap py-2 text-center xl:table-cell">
                    <SocialCell social={row.social} />
                  </td>
                  <td className="hidden px-2.5 py-2 xl:table-cell">{row.quoteDateLabel}</td>
                  <td className="hidden px-2.5 py-2 2xl:table-cell">{row.deliveryDateLabel}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{row.itemCount}</td>
                  <td className="px-2.5 py-2 text-right font-medium tabular-nums">
                    {row.totalLabel}
                  </td>
                  {row.statuses.map((st, idx) => {
                    const statusCol = SORT_COLUMNS.filter((c) =>
                      ["order", "pay", "delivery", "production"].includes(c.key),
                    )[idx];
                    return (
                      <td
                        key={st.track}
                        className={cn("px-2.5 py-2", statusCol?.className)}
                      >
                        <StatusPill status={st} />
                      </td>
                    );
                  })}
                  <td className="w-px px-2.5 py-2 text-right whitespace-nowrap">
                    <RowActionsMenu
                      ariaLabel={`More actions for ${row.numberLabel}`}
                      menuAttr={{ name: "data-order-menu", value: row.id }}
                      items={[
                        {
                          key: "load",
                          label: "Load",
                          attrs: { "data-order-load": row.id },
                          onSelect: () => orders?.load(row.id),
                        },
                        {
                          key: "delete",
                          label: "Delete",
                          destructive: true,
                          attrs: { "data-order-delete": row.id },
                          onSelect: () => orders?.delete(row.id),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : customerFilter && !snap.toolbar.search.trim() ? (
        /* Every open quote under the filter is finished, so the way back is the
           Completed filter. A search that missed instead falls through to
           `snap.empty`, which already says the search was the reason. */
        <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center" data-customer-filter-empty>
          <div className="text-lg font-semibold">No open quotes for {customerFilter.name}</div>
          <p className="mt-2 text-sm text-muted-foreground">
            Every quote here is finished. Show completed brings them back.
          </p>
          <Button
            type="button"
            size="sm"
            className="mt-4"
            onClick={() => orders?.setShowCompleted(true)}
          >
            Show completed
          </Button>
        </div>
      ) : snap.empty ? (
        <EmptyState
          empty={snap.empty}
          onShowCompleted={() => orders?.setShowCompleted(true)}
        />
      ) : null}

      {snap.hiddenCompletedCount > 0 && showTable ? (
        <p className="text-right text-xs text-muted-foreground" aria-live="polite">
          {snap.hiddenCompletedCount === 1
            ? "1 finished order hidden"
            : `${snap.hiddenCompletedCount} finished orders hidden`}
        </p>
      ) : null}
    </div>
  );
}

function MetricCard({
  label,
  value,
  note,
  valueClassName,
  action,
}: {
  label: string;
  value: string;
  note?: string;
  valueClassName?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-1">
        {/* Two lines, always. The labels wrap to 1–3 lines at this card width, which
            pushed each figure to a different top; the min-height gives the one-line
            labels the same box as the two-line ones, and the clamp stops the longest
            label from taking a third. `title` keeps the full wording reachable. */}
        <div
          className="line-clamp-2 min-h-[2lh] text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
          title={label}
        >
          {label}
        </div>
        {action}
      </div>
      <div className={cn("mt-1 text-lg font-semibold tabular-nums", valueClassName)}>
        {value}
      </div>
      {note ? (
        <p className="mt-1 whitespace-pre-line text-[11px] leading-snug text-muted-foreground">
          {note}
        </p>
      ) : null}
    </div>
  );
}

function MetricMini({
  label,
  value,
  valueClassName,
  testId,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  /** A stable hook for the Overview's cross-check, which reads this figure. */
  testId?: string;
}) {
  return (
    <div>
      <div className="text-[10px] font-medium text-muted-foreground uppercase">{label}</div>
      <div className={cn("text-sm font-semibold tabular-nums", valueClassName)} data-metric={testId}>
        {value}
      </div>
    </div>
  );
}