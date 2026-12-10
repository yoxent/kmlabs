"use client";

import * as React from "react";

import { contactGrouped } from "@/lib/contact-digits.mjs";
import { SocialCell, type SocialRow } from "@/components/shop/orders-panel";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { RowActionsMenu, type RowActionItem } from "@/components/shop/row-actions-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

/* The bill groups a contact number for reading, and the directory row says it the
   same way. The served view keeps the stored digits because it cannot import the
   field's rule; a merged customer holds several numbers joined by ", ", so each
   one is grouped on its own and a row with no number keeps its dash. */
const contactCell = (label: string) =>
  String(label || "")
    .split(", ")
    .map((part) => (/\d/.test(part) ? contactGrouped(part) : part))
    .join(", ");

/** A row this customer's directory row absorbed: a filed buyer, or a merge. */
type Join = {
  key: string;
  /** The name its own row would wear. */
  name: string;
  kind: "name" | "customer";
  quotes: number;
};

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
  /** What was joined into this row, so one join can be named and undone. */
  joins: Join[];
};

export type CustomersSnapshot = {
  search: string;
  /** The order the rows are already in; absent on a snapshot from an older blob. */
  sort?: { key: string; dir: string };
  count: number;
  empty: { kind: "none" } | { kind: "no-match"; search: string } | null;
  rows: CustomerRow[];
};

function quoteWord(n: number) {
  return n === 1 ? "1 quote" : `${n} quotes`;
}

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
 * One row's controls: rename a customer, file a "by name" row under a customer,
 * undo a join, or merge a filed customer into another. Each opens one inline
 * editor at a time and writes nothing until its button is pressed. File, Unfile
 * and Merge all wait for a target to be chosen — preselecting one would make the
 * first filed customer the silent destination of a press — and each names the
 * join it is about to make before the button will do it.
 */
function CustomerRowControls({
  row,
  filed,
  onError,
}: {
  row: CustomerRow;
  filed: CustomerRow[];
  onError: (message: string) => void;
}) {
  const customers = getKmlabsShop()?.customers;
  const [mode, setMode] = React.useState<"" | "rename" | "file" | "unfile" | "merge">("");
  const [draft, setDraft] = React.useState("");
  const [target, setTarget] = React.useState("");

  const start = (next: "rename" | "file" | "unfile" | "merge") => {
    setMode(next);
    setDraft(next === "rename" ? row.name : "");
    setTarget("");
    onError("");
  };
  const close = () => {
    setMode("");
    setTarget("");
    onError("");
  };
  const stop = (ev: React.MouseEvent) => ev.stopPropagation();
  const refused = (
    result: { ok: boolean; message?: string } | undefined,
    fallback: string,
  ) => {
    if (result && result.ok === false) {
      onError(result.message || fallback);
      return true;
    }
    return false;
  };

  const saveRename = () => {
    const name = draft.trim();
    if (!name) {
      onError("A customer needs a name.");
      return;
    }
    if (refused(customers?.rename(row.customerId, name), "That name was not saved.")) return;
    close();
  };
  const saveFile = () => {
    if (!target) {
      onError("Choose the customer to file this buyer under.");
      return;
    }
    if (refused(customers?.file(row.key, target), "That buyer was not filed.")) return;
    close();
  };
  /* Two controls a hot-reloaded panel can have before the blob that serves the
     page does; say so rather than closing as if the write had landed. */
  const saveUnfile = () => {
    if (!target) {
      onError("Choose the join to undo.");
      return;
    }
    if (!customers?.unfile) {
      onError("Reload the page before undoing a join.");
      return;
    }
    if (refused(customers.unfile(target), "That join was not undone.")) return;
    close();
  };
  const saveMerge = () => {
    if (!target) {
      onError("Choose the customer to merge into.");
      return;
    }
    if (!customers?.merge) {
      onError("Reload the page before merging customers.");
      return;
    }
    if (refused(customers.merge(row.customerId, target), "Those customers were not merged.")) return;
    close();
  };

  const targetRow = filed.find((option) => option.customerId === target) || null;
  const join = (row.joins || []).find((option) => option.key === target) || null;
  /* A customer cannot merge into itself, so the select holds the others. */
  const others = filed.filter((option) => option.customerId !== row.customerId);

  if (mode === "rename") {
    return (
      <span className="inline-flex items-center gap-1" onClick={stop}>
        <Input
          className="h-8 w-36"
          aria-label={`New name for ${row.name}`}
          value={draft}
          autoFocus
          onChange={(e) => {
            setDraft(e.target.value);
            onError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              saveRename();
            } else if (e.key === "Escape") {
              e.preventDefault();
              close();
            }
          }}
        />
        <Button type="button" size="sm" onClick={saveRename}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
      </span>
    );
  }

  if (mode === "file") {
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1" onClick={stop}>
        <select
          className="h-8 max-w-[9rem] rounded-md border border-input bg-background px-2 text-sm"
          aria-label={`File ${row.name} under`}
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            onError("");
          }}
        >
          <option value="">Choose customer</option>
          {filed.map((option) => (
            <option key={option.customerId} value={option.customerId}>
              {option.name}
            </option>
          ))}
        </select>
        <Button type="button" size="sm" onClick={saveFile} disabled={!target}>
          File
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
        {targetRow ? (
          <span
            className="basis-full text-right text-[11px] text-muted-foreground"
            data-customer-file-note={row.key}
          >
            {`${row.name}'s ${quoteWord(row.quoteCount)} join ${targetRow.name}. No quote is rewritten — Unfile on that row undoes it.`}
          </span>
        ) : null}
      </span>
    );
  }

  if (mode === "unfile") {
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1" onClick={stop}>
        <select
          className="h-8 max-w-[11rem] rounded-md border border-input bg-background px-2 text-sm"
          aria-label={`Undo a join on ${row.name}`}
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            onError("");
          }}
        >
          <option value="">Choose the join</option>
          {(row.joins || []).map((option) => (
            <option key={option.key} value={option.key}>
              {option.kind === "customer"
                ? `${option.name} (customer)`
                : `${option.name} (by name)`}
            </option>
          ))}
        </select>
        <Button type="button" size="sm" onClick={saveUnfile} disabled={!target}>
          Unfile
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
        {join ? (
          <span
            className="basis-full text-right text-[11px] text-muted-foreground"
            data-customer-unfile-note={row.customerId}
          >
            {join.kind === "customer"
              ? `${join.name} comes back as its own customer with ${quoteWord(join.quotes)}. Buyers filed under it stay with ${row.name}.`
              : `${join.name}'s ${quoteWord(join.quotes)} go back to a by-name row of their own. No quote is rewritten.`}
          </span>
        ) : null}
      </span>
    );
  }

  if (mode === "merge") {
    const mergedCount = row.quoteCount + (targetRow?.quoteCount || 0);
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1" onClick={stop}>
        <select
          className="h-8 max-w-[9rem] rounded-md border border-input bg-background px-2 text-sm"
          aria-label={`Merge ${row.name} into`}
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            onError("");
          }}
        >
          <option value="">Choose customer</option>
          {others.map((option) => (
            <option key={option.customerId} value={option.customerId}>
              {option.name}
            </option>
          ))}
        </select>
        <Button type="button" size="sm" onClick={saveMerge} disabled={!target}>
          Merge
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
        {targetRow ? (
          <span
            className="basis-full text-right text-[11px] text-muted-foreground"
            data-customer-merge-note={row.customerId}
          >
            {`${row.name}'s ${quoteWord(row.quoteCount)} join ${targetRow.name}, which then holds ${quoteWord(mergedCount)}. ${targetRow.name} keeps its name; Unfile on that row brings ${row.name} back.`}
          </span>
        ) : null}
      </span>
    );
  }

  const showKebab = Boolean(row.customerId);
  const canMerge = Boolean(row.customerId && others.length);
  const kebabItems: RowActionItem[] = [];
  if (showKebab && row.customerId) {
    kebabItems.push({
      key: "rename",
      label: "Rename",
      attrs: { "data-customer-rename": row.customerId },
      onSelect: () => start("rename"),
    });
    if (canMerge) {
      kebabItems.push({
        key: "merge",
        label: "Merge",
        title: "Merge this customer into another: its quotes join that customer",
        attrs: { "data-customer-merge": row.customerId },
        onSelect: () => start("merge"),
      });
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      {showKebab ? (
        <RowActionsMenu
          ariaLabel={`More actions for ${row.name}`}
          menuAttr={{ name: "data-customer-menu", value: row.customerId }}
          stopRowClick
          onOpenChange={(open) => {
            if (open) onError("");
          }}
          items={kebabItems}
        />
      ) : null}
      {row.customerId && (row.joins || []).length ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-customer-unfile={row.customerId}
          title="Undo a join this customer holds"
          onClick={(e) => {
            stop(e);
            start("unfile");
          }}
        >
          Unfile
        </Button>
      ) : null}
      {row.customerId ? null : (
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
            stop(e);
            start("file");
          }}
        >
          File
        </Button>
      )}
    </span>
  );
}

/**
 * Presentational All Customers section. The directory is a read of the quotes
 * through `customerGroups`, so a customer exists once a quote is saved for it;
 * the snapshot and every intent come from the shop bridge.
 */
export function CustomersPanel() {
  const snap = useCustomersSnapshot();
  /* Why the last row action was refused; each control reports into this line. */
  const [error, setError] = React.useState("");

  if (!snap) return null;

  const shop = getKmlabsShop();
  const customers = shop?.customers;

  const rows = snap.rows ?? [];
  /* A filed row is what a name-only row can be joined to. */
  const filed = rows.filter((row) => row.customerId);

  /* The directory's order, as the snapshot reports it. The press is the blob's
     (`customers.sortBy`), where `nextCustomerSort` owns what a second press
     does — so this panel and the no-peel table cannot disagree about it. */
  const sort = snap.sort || { key: "", dir: "" };
  const ariaFor = (key: "name" | "balance" | "activity") => {
    const active = key === "name" ? !sort.key : sort.key === key;
    if (!active) return "none" as const;
    const dir = key === "name" ? "asc" : sort.dir;
    return dir === "asc" ? ("ascending" as const) : ("descending" as const);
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
                  <th className="py-2" aria-sort={ariaFor("name")}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto px-0 text-xs font-semibold"
                      aria-label="Sort by customer name"
                      onClick={() => customers?.sortBy("name")}
                    >
                      Customer
                      {!sort.key ? (
                        <span aria-hidden className="ml-1">
                          ↑
                        </span>
                      ) : null}
                    </Button>
                  </th>
                  <th className="py-2 text-right">Quotes</th>
                  <th className="py-2 text-right">Value</th>
                  <th className="py-2 text-right" aria-sort={ariaFor("balance")}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto px-0 text-xs font-semibold"
                      aria-label="Sort by balance"
                      onClick={() => customers?.sortBy("balance")}
                    >
                      Balance
                      {sort.key === "balance" ? (
                        <span aria-hidden className="ml-1">
                          {sort.dir === "asc" ? "↑" : "↓"}
                        </span>
                      ) : null}
                    </Button>
                  </th>
                  <th className="hidden py-2 md:table-cell">Last quote</th>
                  <th className="hidden py-2 md:table-cell" aria-sort={ariaFor("activity")}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto px-0 text-xs font-semibold"
                      aria-label="Sort by last activity"
                      onClick={() => customers?.sortBy("activity")}
                    >
                      Last activity
                      {sort.key === "activity" ? (
                        <span aria-hidden className="ml-1">
                          {sort.dir === "asc" ? "↑" : "↓"}
                        </span>
                      ) : null}
                    </Button>
                  </th>
                  <th className="hidden py-2 lg:table-cell">Contact</th>
                  <th
                    className="hidden w-px whitespace-nowrap py-2 text-center lg:table-cell"
                    aria-label="Social platform"
                  >
                    <span aria-hidden>@</span>
                  </th>
                  <th className="hidden py-2 xl:table-cell">Address</th>
                  <th className="w-px py-2 text-right">
                    <span className="sr-only">Row actions</span>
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
                    <td className="hidden py-2 lg:table-cell">{contactCell(row.contactLabel)}</td>
                    <td className="hidden w-px whitespace-nowrap py-2 text-center lg:table-cell">
                      <SocialCell social={row.social} />
                    </td>
                    <td className="hidden py-2 xl:table-cell">{row.addressLabel}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <CustomerRowControls row={row} filed={filed} onError={setError} />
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
