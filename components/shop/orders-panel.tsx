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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

type SocialRow = { platform: string; handle: string };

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
  issueCount: number;
  numberLabel: string;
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

type CustomerRow = {
  key: string;
  customerId: string;
  name: string;
  quoteCount: number;
  valueLabel: string;
  lastQuoteLabel: string;
  contactLabel: string;
  addressLabel: string;
  social: SocialRow[];
};

type CustomersBlock = {
  empty: { kind: "none" } | { kind: "no-match"; search: string } | null;
  rows: CustomerRow[];
};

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
  mode?: "quotes" | "customers";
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
  /* Absent on a snapshot built by an older blob; the mode segment stays hidden
     until a rebuilt one arrives. */
  customers?: CustomersBlock | null;
  hiddenCompletedCount: number;
};

const SORT_COLUMNS: {
  key: string;
  label: string;
  className?: string;
  aria: string;
}[] = [
  { key: "number", label: "Quote no.", aria: "Sort by quote number" },
  { key: "buyer", label: "Buyer", aria: "Sort by buyer" },
  { key: "date", label: "Quote date", className: "hidden lg:table-cell", aria: "Sort by quote date" },
  {
    key: "deliveryDate",
    label: "Delivery date",
    className: "hidden xl:table-cell",
    aria: "Sort by delivery date",
  },
  { key: "items", label: "Items", className: "text-right", aria: "Sort by items" },
  { key: "total", label: "Grand total", className: "text-right", aria: "Sort by grand total" },
  { key: "order", label: "Order", className: "hidden md:table-cell", aria: "Sort by order status" },
  { key: "pay", label: "Payment", className: "hidden md:table-cell", aria: "Sort by payment status" },
  {
    key: "delivery",
    label: "Delivery",
    className: "hidden lg:table-cell",
    aria: "Sort by delivery status",
  },
  {
    key: "production",
    label: "Production",
    className: "hidden lg:table-cell",
    aria: "Sort by production status",
  },
];

function defaultCustSortDir(key: string): "asc" | "desc" {
  return key === "deliveryDate" || key === "items" || key === "total" ? "desc" : "asc";
}

function nextCustSort(sortKey: string, sortDir: string, clicked: string): string {
  if (sortKey === clicked) {
    return `${clicked}-${sortDir === "asc" ? "desc" : "asc"}`;
  }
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

function StatusPill({ status }: { status: StatusCell }) {
  const title = status.dateLabel
    ? `${status.label} — ${status.dateLabel}`
    : status.label;
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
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

function socialPlatformIcon(platform: string): RemixiconComponentType {
  if (platform === "Instagram") return RiInstagramLine;
  if (platform === "Threads") return RiThreadsLine;
  if (platform === "Personal") return RiUserLine;
  return RiFacebookFill;
}

function SocialCell({ social }: { social: SocialRow[] }) {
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

function CustomersEmptyState({
  empty,
}: {
  empty: { kind: "none" } | { kind: "no-match"; search: string };
}) {
  const miss = empty.kind === "no-match" ? empty : null;
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
      <div className="text-lg font-semibold">
        {miss ? "No customers match" : "No customers yet"}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        {miss
          ? `No saved customer matches “${miss.search}”. Clear it to see them all.`
          : "Save a quote with a buyer name and it will appear here."}
      </p>
    </div>
  );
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
  const customers = snap.customers ?? null;
  const customerFilter = snap.customerFilter ?? null;
  const mode = customers && snap.mode === "customers" ? "customers" : "quotes";
  const customerRows = customers?.rows ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-4" data-orders-panel data-orders-mode={mode}>
      {/* In Customers mode the table below counts buyers, but these cards do not:
          they are the whole quote book either way, so say it where they are read. */}
      {mode === "customers" ? (
        <p className="text-xs font-medium text-muted-foreground">
          Whole quote book — every saved quote, not only the buyers below
        </p>
      ) : null}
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
              <MetricMini label="Value" value={snap.month.valueLabel} />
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
          <h2 className="text-lg font-semibold tracking-tight">
            {mode === "customers" ? "Customers" : "Orders"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {mode === "customers"
              ? "One row per buyer: filed under the customer the shop picked, else the saved name. Pick the customer on a quote to file a \"by name\" row."
              : "Saved quotations, earliest quote date first. Load one to reopen it in the Quotation tab."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {customers ? (
            <div
              className="inline-flex rounded-4xl border border-border p-0.5"
              role="group"
              aria-label="Orders or customers"
            >
              <Button
                type="button"
                size="sm"
                variant={mode === "quotes" ? "secondary" : "ghost"}
                aria-pressed={mode === "quotes"}
                onClick={() => orders?.setMode("quotes")}
              >
                Orders
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "customers" ? "secondary" : "ghost"}
                aria-pressed={mode === "customers"}
                onClick={() => orders?.setMode("customers")}
              >
                Customers
              </Button>
            </div>
          ) : null}
          {/* A directory of buyers is not workflow, so the completed filter only
              belongs to the quote list. */}
          {mode === "quotes" ? (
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
          ) : null}
          <Input
            type="search"
            className="w-full min-w-[12rem] md:w-64"
            placeholder={
              mode === "customers"
                ? "Search name, contact, or social"
                : "Search buyer, number, or contact"
            }
            aria-label={mode === "customers" ? "Search customers" : "Search orders"}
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
      {mode === "quotes" && customerFilter ? (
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

      {mode === "customers" ? (
        customerRows.length > 0 ? (
          <div className="flex flex-col gap-2">
            {/* The cards and the month preview count the whole quote book; this
                table is one row per buyer. Say so, so a directory row's value is
                not read as part of the figures above. */}
            <p className="text-xs text-muted-foreground">
              The cards and month preview above are the whole quote book, not this
              table.
            </p>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[40rem] border-collapse text-sm [&_th]:px-2.5 [&_td]:px-2.5">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                    <th className="py-2">Customer</th>
                    <th className="py-2 text-right">Quotes</th>
                    <th className="py-2 text-right">Value</th>
                    <th className="hidden py-2 md:table-cell">Last quote</th>
                    <th className="hidden py-2 lg:table-cell">Contact</th>
                    <th
                      className="hidden w-px whitespace-nowrap py-2 text-center lg:table-cell"
                      aria-label="Social platform"
                    >
                      <RiShareLine className="mx-auto size-3.5" aria-hidden />
                    </th>
                    <th className="hidden py-2 xl:table-cell">Address</th>
                  </tr>
                </thead>
                <tbody>
                  {customerRows.map((row) => (
                    <tr
                      key={row.key}
                      data-customer={row.key}
                      className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-muted/40"
                      onClick={() => orders?.showCustomer(row.key)}
                    >
                      <td className="py-2">
                        {/* The row opens the buyer's quotes; this button is the
                            same intent with a focus stop, so its click bubbles to
                            the row's one handler. */}
                        <button
                          type="button"
                          className="text-left font-medium hover:underline"
                          aria-label={`Show quotes for ${row.name}`}
                        >
                          {row.name}
                        </button>
                        {/* No id means a saved name, not a customer the shop filed;
                            the tip says what fixes it. */}
                        <span
                          className={cn(
                            "ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground",
                            row.customerId ? "font-mono" : null,
                          )}
                          title={
                            row.customerId
                              ? undefined
                              : "Pick the customer on one of this buyer's quotes to file it. Its quotes then count as one customer."
                          }
                        >
                          {row.customerId || "by name"}
                        </span>
                      </td>
                      <td className="py-2 text-right tabular-nums">{row.quoteCount}</td>
                      <td className="py-2 text-right font-medium tabular-nums">
                        {row.valueLabel}
                      </td>
                      <td className="hidden py-2 md:table-cell">{row.lastQuoteLabel}</td>
                      <td className="hidden py-2 lg:table-cell">{row.contactLabel}</td>
                      <td className="hidden w-px whitespace-nowrap py-2 text-center lg:table-cell">
                        <SocialCell social={row.social} />
                      </td>
                      <td className="hidden py-2 xl:table-cell">{row.addressLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-right text-xs text-muted-foreground">
              Test quotes are left out.
            </p>
          </div>
        ) : customers?.empty ? (
          <CustomersEmptyState empty={customers.empty} />
        ) : null
      ) : showTable ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[48rem] border-collapse text-sm [&_th]:px-2.5 [&_td]:px-2.5 [&_th.col-social]:pl-8 [&_th.col-social]:pr-3 [&_td.col-social]:pl-8 [&_td.col-social]:pr-3">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                <th className="w-10 px-2 py-2" aria-label="Order progress" />
                {SORT_COLUMNS.map((col, i) => (
                  <React.Fragment key={col.key}>
                    {i === 2 ? (
                      <th
                        className="col-social hidden w-px whitespace-nowrap py-2 text-center lg:table-cell"
                        aria-label="Social platform"
                      >
                        <RiShareLine className="mx-auto size-3.5" aria-hidden />
                      </th>
                    ) : null}
                    <th
                      className={cn("px-2 py-2", col.className)}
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
                <th className="px-2 py-2 text-right normal-case">
                  <span className="inline-flex items-center">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {snap.rows.map((row) => (
                <tr
                  key={row.id}
                  data-record={row.id}
                  className={cn(
                    "border-b border-border/70 last:border-b-0",
                    row.settled && "opacity-80",
                    row.issueCount > 0 && !row.settled && "bg-amber-500/5",
                  )}
                >
                  <td className="px-2 py-2 text-center text-xs">
                    {row.settled ? (
                      <span
                        className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600"
                        title="Order complete"
                        aria-label="Order complete"
                      >
                        ✓
                      </span>
                    ) : row.issueCount > 0 ? (
                      <span
                        className="inline-flex min-w-6 items-center justify-center rounded-full bg-amber-500/15 px-1.5 text-xs font-semibold text-amber-800"
                        title={`${row.issueCount} open issue${row.issueCount === 1 ? "" : "s"}`}
                      >
                        {/* No optical nudge. The vanilla mark shifts its digit by
                            1.16px (webapp/index.html:1631) because line-height:1 inside
                            a fixed circle leaves the ink high; this pill's line box
                            already carries the leading, so the residual measures
                            0.375px — under one device pixel at 1x and inside the layout
                            spec's 0.75px ink guard. */}
                        {row.issueCount}
                      </span>
                    ) : null}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 font-mono text-xs tabular-nums",
                      row.editing && "font-semibold text-primary",
                    )}
                  >
                    {row.numberLabel}
                  </td>
                  <td className="px-2 py-2">
                    <span className="font-medium">{row.buyer}</span>
                    {row.isTest ? (
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Test
                      </span>
                    ) : null}
                  </td>
                  <td className="col-social hidden w-px whitespace-nowrap py-2 text-center lg:table-cell">
                    <SocialCell social={row.social} />
                  </td>
                  <td className="hidden px-2 py-2 lg:table-cell">{row.quoteDateLabel}</td>
                  <td className="hidden px-2 py-2 xl:table-cell">{row.deliveryDateLabel}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{row.itemCount}</td>
                  <td className="px-2 py-2 text-right font-medium tabular-nums">
                    {row.totalLabel}
                  </td>
                  {row.statuses.map((st, idx) => {
                    const statusCol = SORT_COLUMNS.filter((c) =>
                      ["order", "pay", "delivery", "production"].includes(c.key),
                    )[idx];
                    return (
                      <td
                        key={st.track}
                        className={cn("px-2 py-2", statusCol?.className)}
                      >
                        <StatusPill status={st} />
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => orders?.load(row.id)}
                      >
                        Load
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="destructive"
                        onClick={() => orders?.delete(row.id)}
                      >
                        Delete
                      </Button>
                    </div>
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

      {mode === "quotes" && snap.hiddenCompletedCount > 0 && showTable ? (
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
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div>
      <div className="text-[10px] font-medium text-muted-foreground uppercase">{label}</div>
      <div className={cn("text-sm font-semibold tabular-nums", valueClassName)}>{value}</div>
    </div>
  );
}