"use client";

import * as React from "react";

import { SocialCell, type SocialRow } from "@/components/shop/orders-panel";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

type CustomerRow = {
  key: string;
  customerId: string;
  name: string;
  quoteCount: number;
  valueLabel: string;
  /** What is still unpaid across this customer's quotes, or a dash. */
  balanceLabel: string;
  owed: boolean;
  lastQuoteLabel: string;
  /** The last time any of their quotes was saved, not the paper date. */
  activityLabel: string;
  contactLabel: string;
  addressLabel: string;
  social: SocialRow[];
};

export type CustomersSnapshot = {
  search: string;
  count: number;
  empty: { kind: "none" } | { kind: "no-match"; search: string } | null;
  rows: CustomerRow[];
};

function useCustomersSnapshot(): CustomersSnapshot | null {
  const [snap, setSnap] = React.useState<CustomersSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("customers");
      if (initial) setSnap(initial as CustomersSnapshot);
      unsub = shop.subscribeView("customers", (next) => {
        setSnap(next as CustomersSnapshot | null);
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

/**
 * Presentational All Customers section. The directory is a read of the quotes
 * through `customerGroups`, so a customer exists once a quote is saved for it;
 * the snapshot and every intent come from the shop bridge.
 */
export function CustomersPanel() {
  const snap = useCustomersSnapshot();
  /* The row being renamed, its draft name, and why the last one was refused. */
  const [editing, setEditing] = React.useState("");
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState("");
  /* The name-only row being filed, and the customer it is being filed under. */
  const [filing, setFiling] = React.useState("");
  const [target, setTarget] = React.useState("");

  if (!snap) return null;

  const shop = getKmlabsShop();
  const customers = shop?.customers;

  const rows = snap.rows ?? [];
  /* A filed row is what a name-only row can be joined to. */
  const filed = rows.filter((row) => row.customerId);

  /* A rename keeps the id, so no quote moves: the store is one map entry plus the
     buyer name on that customer's open quotes, which is why a completed order
     keeps the name it was closed with. */
  const startRename = (row: CustomerRow) => {
    setEditing(row.key);
    setDraft(row.name);
    setError("");
  };
  /* A "by name" row is a spelling, not a customer, and filing joins it to a
     customer that already exists without rewriting a single quote: a completed
     order cannot take an id, so the store is a map entry the grouping reads. */
  const startFile = (row: CustomerRow) => {
    setFiling(row.key);
    setTarget(filed[0]?.customerId || "");
    setError("");
  };
  const saveFile = (row: CustomerRow) => {
    if (!target) {
      setError("Pick the customer to file this buyer under.");
      return;
    }
    const result = customers?.file(row.key, target);
    if (result && result.ok === false) {
      setError(result.message || "That buyer was not filed.");
      return;
    }
    setFiling("");
    setTarget("");
    setError("");
  };

  const saveRename = (row: CustomerRow) => {
    const name = draft.trim();
    if (!name) {
      setError("A customer needs a name.");
      return;
    }
    const result = customers?.rename(row.customerId, name);
    if (result && result.ok === false) {
      setError(result.message || "That name was not saved.");
      return;
    }
    setEditing("");
    setError("");
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-customers-panel>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">All Customers</h2>
          <p className="text-sm text-muted-foreground">
            One row per buyer: filed under the customer the shop picked on a quote,
            else the saved name. Pick the customer on a quote to file a &quot;by
            name&quot; row. Rename keeps the customer and all its quotes; a
            completed order keeps the name it was closed with.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            className="w-full min-w-[12rem] md:w-64"
            placeholder="Search name, contact, or social"
            aria-label="Search customers"
            value={snap.search}
            onChange={(e) => customers?.setSearch(e.target.value)}
          />
          <Button type="button"             onClick={() => customers?.openAdd()}>
            Add customer
          </Button>
        </div>
      </div>

      {rows.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[40rem] border-collapse text-sm [&_th]:px-2.5 [&_td]:px-2.5">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <th className="py-2">Customer</th>
                  <th className="py-2 text-right">Quotes</th>
                  <th className="py-2 text-right">Value</th>
                  <th className="py-2 text-right">Balance</th>
                  <th className="hidden py-2 md:table-cell">Last quote</th>
                  <th className="hidden py-2 md:table-cell">Last activity</th>
                  <th className="hidden py-2 lg:table-cell">Contact</th>
                  <th
                    className="hidden w-px whitespace-nowrap py-2 text-center lg:table-cell"
                    aria-label="Social platform"
                  >
                    <span aria-hidden>@</span>
                  </th>
                  <th className="hidden py-2 xl:table-cell">Address</th>
                  <th className="w-px py-2 text-right">
                    <span className="sr-only">Rename</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.key}
                    data-customer={row.key}
                    /* The minted id is the join key, not a number the shop reads:
                       it rides the row rather than a chip beside the name. */
                    data-customer-id={row.customerId || ""}
                    title={row.customerId ? `Customer ${row.customerId}` : undefined}
                    className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-muted/40"
                    onClick={() => customers?.showCustomer(row.key)}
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
                      {/* Only an unfiled row wears a tag: a saved name, not a
                          customer the shop filed, and the tip says what fixes it. */}
                      {row.customerId ? null : (
                        <span
                          className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          title="Pick the customer on one of this buyer's quotes to file it. Its quotes then count as one customer."
                        >
                          by name
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">{row.quoteCount}</td>
                    <td className="py-2 text-right font-medium tabular-nums">
                      {row.valueLabel}
                    </td>
                    <td
                      className={cn(
                        "py-2 text-right tabular-nums",
                        row.owed ? "font-medium" : "text-muted-foreground",
                      )}
                      data-customer-owed={row.owed ? "yes" : "no"}
                    >
                      {row.balanceLabel}
                    </td>
                    <td className="hidden py-2 md:table-cell">{row.lastQuoteLabel}</td>
                    <td className="hidden py-2 md:table-cell">{row.activityLabel}</td>
                    <td className="hidden py-2 lg:table-cell">{row.contactLabel}</td>
                    <td className="hidden w-px whitespace-nowrap py-2 text-center lg:table-cell">
                      <SocialCell social={row.social} />
                    </td>
                    <td className="hidden py-2 xl:table-cell">{row.addressLabel}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {/* Only a filed row has an id to rename against; a "by name"
                          row is a spelling, not a customer yet. */}
                      {row.customerId ? (
                        editing === row.key ? (
                          <span
                            className="inline-flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Input
                              className="h-8 w-36"
                              aria-label={`New name for ${row.name}`}
                              value={draft}
                              autoFocus
                              onChange={(e) => {
                                setDraft(e.target.value);
                                setError("");
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  saveRename(row);
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  setEditing("");
                                  setError("");
                                }
                              }}
                            />
                            <Button type="button" size="sm" onClick={() => saveRename(row)}>
                              Save
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditing("");
                                setError("");
                              }}
                            >
                              Cancel
                            </Button>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            data-customer-rename={row.customerId}
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(row);
                            }}
                          >
                            Rename
                          </Button>
                        )
                      ) : filing === row.key ? (
                        <span
                          className="inline-flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            className="h-8 max-w-[9rem] rounded-md border border-input bg-background px-2 text-sm"
                            aria-label={`File ${row.name} under`}
                            value={target}
                            onChange={(e) => setTarget(e.target.value)}
                          >
                            {filed.map((option) => (
                              <option key={option.customerId} value={option.customerId}>
                                {option.name}
                              </option>
                            ))}
                          </select>
                          <Button type="button" size="sm" onClick={() => saveFile(row)}>
                            File
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setFiling("");
                              setError("");
                            }}
                          >
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-customer-file={row.key}
                          disabled={!filed.length}
                          title={
                            filed.length
                              ? "File this buyer under a customer that already exists"
                              : "Add a customer first — there is none to file this buyer under."
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            startFile(row);
                          }}
                        >
                          File
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {error ? (
            <p className="text-right text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <p className="text-right text-xs text-muted-foreground">
            {rows.length === 1 ? "1 customer · " : `${rows.length} customers · `}
            test quotes are left out.
          </p>
        </div>
      ) : snap.empty ? (
        <CustomersEmptyState empty={snap.empty} />
      ) : null}
    </div>
  );
}
