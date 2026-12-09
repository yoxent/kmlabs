"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { RiArrowDownSLine } from "@remixicon/react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { RowActionsMenu } from "@/components/shop/row-actions-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

type MaterialColor = {
  id: string;
  name: string;
  hex: string;
  inStock: boolean;
  tip: string;
};

type MaterialRow = {
  id: string;
  name: string;
  spoolPrice: number;
  netKg: string;
  rateLabel: string;
  open: boolean;
  colors: MaterialColor[];
};

export type MaterialsSnapshot = {
  search: string;
  sortKey: string;
  sortDir: string;
  canRemove: boolean;
  empty: null | { kind: "no-match" };
  selectNameId: string;
  rows: MaterialRow[];
};

/* The shared confirm dialog fills its body as HTML, so a name from the library
   is escaped before it goes in. */
function escHtml(text: string) {
  return String(text).replace(/[&<>"']/g, (ch) =>
    ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === '"' ? "&quot;" : "&#39;",
  );
}

const SORT_COLUMNS: { key: string; label: string; aria: string; align?: "right" }[] = [
  { key: "name", label: "Name", aria: "Sort by material name" },
  { key: "price", label: "Spool price", aria: "Sort by spool price", align: "right" },
  { key: "grams", label: "Net weight", aria: "Sort by net weight", align: "right" },
  { key: "rate", label: "Cost / g", aria: "Sort by cost per gram", align: "right" },
];

/** Slot under the rate bar, inside the materials section. */
function useMaterialsHost() {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setHost(document.getElementById("materialsReactHost"));
  }, []);
  return host;
}

function useMaterialsSnapshot(): MaterialsSnapshot | null {
  const [snap, setSnap] = React.useState<MaterialsSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("materials");
      if (initial) setSnap(initial as MaterialsSnapshot);
      unsub = shop.subscribeView("materials", (next) => {
        setSnap(next as MaterialsSnapshot | null);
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

/* While the field is focused, the snapshot must not rewrite it. A half-typed
   kilogram or a name that the library has not accepted yet would otherwise snap
   back on every keystroke. */
function LiveField({
  value,
  onValue,
  onSettle,
  onEditStart,
  id,
  label,
  className,
  ...rest
}: {
  value: string;
  onValue: (next: string) => void;
  onSettle: () => void;
  onEditStart?: () => void;
  id?: string;
  label: string;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "defaultValue">) {
  const ref = React.useRef<HTMLInputElement>(null);
  const focused = React.useRef(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || focused.current) return;
    if (el.value !== value) el.value = value;
  }, [value]);

  return (
    <input
      ref={ref}
      id={id}
      aria-label={label}
      defaultValue={value}
      className={className}
      onFocus={() => {
        focused.current = true;
        onEditStart?.();
      }}
      onBlur={() => {
        focused.current = false;
        onSettle();
      }}
      onInput={(e) => onValue(e.currentTarget.value)}
      {...rest}
    />
  );
}

function SortHeader({
  col,
  sortKey,
  sortDir,
  onSort,
}: {
  col: (typeof SORT_COLUMNS)[number];
  sortKey: string;
  sortDir: string;
  onSort: (key: string) => void;
}) {
  const on = sortKey === col.key;
  return (
    <th
      className={cn(
        "px-2.5 py-2 normal-case",
        col.align === "right" ? "text-right" : "text-left",
      )}
      aria-sort={on ? (sortDir === "desc" ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        className={cn(
          "inline-flex items-center gap-1 hover:text-foreground",
          on && "text-foreground",
        )}
        aria-label={col.aria}
        aria-pressed={on}
        onClick={() => onSort(col.key)}
      >
        <span>{col.label}</span>
        {on ? (
          <span aria-hidden className="text-[10px]">
            {sortDir === "desc" ? "▼" : "▲"}
          </span>
        ) : null}
      </button>
    </th>
  );
}

/** Presentational Materials tab; snapshot and intents come from the shop bridge. */
export function MaterialsPanel() {
  const host = useMaterialsHost();
  const snap = useMaterialsSnapshot();

  React.useEffect(() => {
    if (!snap?.selectNameId) return;
    const el = document.getElementById("mat-name-" + snap.selectNameId);
    if (el instanceof HTMLInputElement) {
      el.focus();
      el.select();
    }
    getKmlabsShop()?.materials.clearSelectName();
  }, [snap?.selectNameId]);

  if (!snap || !host) return null;

  const materials = getKmlabsShop()?.materials;
  const showTable = snap.rows.length > 0;

  return createPortal(
    <div className="flex min-w-0 flex-col gap-4" data-materials-panel>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-lg font-semibold tracking-tight">Materials</h2>
          <p className="text-sm text-muted-foreground">
            Each row is one spool. Net weight is what the spool actually holds, typed in
            kilograms. Cost per gram is the spool price divided by that weight, before the
            waste percentage on the Calculator. Changing a price reprices every product that
            uses that spool.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            className="w-full min-w-[12rem] md:w-56"
            placeholder="Search materials"
            aria-label="Search materials"
            value={snap.search}
            onChange={(e) => materials?.setSearch(e.target.value)}
          />
          <Button type="button" onClick={() => materials?.add()}>
            Add material
          </Button>
        </div>
      </div>

      {showTable ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm [&_td]:px-2.5 [&_th]:px-2.5 [&_th]:normal-case">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                <th className="w-10 px-2.5 py-2 text-left" aria-label="Show colors" />
                {SORT_COLUMNS.map((col) => (
                  <SortHeader
                    key={col.key}
                    col={col}
                    sortKey={snap.sortKey}
                    sortDir={snap.sortDir}
                    onSort={(key) => materials?.setSort(key)}
                  />
                ))}
                <th className="w-px py-2 text-right">
                  <span className="sr-only">Row actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {snap.rows.map((row) => (
                <React.Fragment key={row.id}>
                  <tr className="border-b border-border last:border-0">
                    <td className="py-2 text-left">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-expanded={row.open}
                        aria-label={`${row.open ? "Hide" : "Show"} colors for ${row.name}`}
                        onClick={() => materials?.setOpen(row.id, !row.open)}
                      >
                        <RiArrowDownSLine
                          className={cn("size-4 transition-transform", row.open && "rotate-180")}
                          aria-hidden
                        />
                      </Button>
                    </td>
                    <td className="py-2 text-left">
                      <LiveField
                        id={"mat-name-" + row.id}
                        label="Name"
                        value={row.name}
                        className="h-8 w-full min-w-[8rem] rounded-md border border-input bg-transparent px-2 text-sm"
                        onEditStart={() => materials?.setEditing(row.id)}
                        onValue={(next) => materials?.setField(row.id, "name", next)}
                        onSettle={() => materials?.blurField(row.id, "name")}
                      />
                    </td>
                    <td className="py-2 text-right">
                      <div className="ctl money ml-auto w-full max-w-[8rem]">
                        <span className="pre">₱</span>
                        <LiveField
                          label="Spool price"
                          value={String(row.spoolPrice)}
                          inputMode="decimal"
                          className="h-8 w-full min-w-0 rounded-md border border-input bg-transparent pl-[22px] pr-2.5 text-right text-sm"
                          onValue={(next) => materials?.setField(row.id, "spoolPrice", next)}
                          onSettle={() => materials?.blurField(row.id, "spoolPrice")}
                        />
                      </div>
                    </td>
                    <td className="py-2 text-right">
                      <div className="ml-auto flex max-w-[8rem] items-center gap-1">
                        <LiveField
                          label="Net weight in kilograms"
                          value={row.netKg}
                          inputMode="decimal"
                          className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-right text-sm"
                          onValue={(next) => materials?.setField(row.id, "netGrams", next)}
                          onSettle={() => materials?.blurField(row.id, "netGrams")}
                        />
                        <span className="text-muted-foreground">kg</span>
                      </div>
                    </td>
                    <td className="py-2 text-right tabular-nums">{row.rateLabel}</td>
                    <td className="w-px py-2 text-right whitespace-nowrap">
                      {snap.canRemove ? (
                        <RowActionsMenu
                          ariaLabel={`More actions for ${row.name}`}
                          items={[
                            {
                              key: "remove",
                              label: "Remove",
                              destructive: true,
                              attrs: { "data-material-remove": row.id },
                              onSelect: (trigger) => materials?.remove(row.id, trigger),
                            },
                          ]}
                        />
                      ) : null}
                    </td>
                  </tr>
                  {row.open ? (
                    <tr className="border-b border-border bg-muted/20">
                      <td colSpan={6} className="py-3 text-left">
                        <div className="flex flex-wrap items-center gap-2 px-2">
                          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                            Colors
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-label={`Add a color to ${row.name}`}
                            onClick={(e) => materials?.openColor(row.id, "", e.currentTarget)}
                          >
                            +
                          </Button>
                          {row.colors.length === 0 ? (
                            <span className="text-sm text-muted-foreground">No colors yet.</span>
                          ) : (
                            row.colors.map((color) => (
                              <span key={color.id} className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  className={cn(
                                    "inline-flex items-center gap-1.5 rounded-full border border-border px-1.5 py-0.5 text-xs",
                                    !color.inStock && "opacity-60",
                                  )}
                                  title={color.tip}
                                  aria-label={color.tip}
                                  onClick={(e) =>
                                    materials?.openColor(row.id, color.id, e.currentTarget)
                                  }
                                >
                                  <span
                                    className="size-3.5 rounded-full border border-black/10"
                                    style={{ background: color.hex }}
                                    aria-hidden
                                  />
                                  <span>{color.name}</span>
                                  {!color.inStock ? (
                                    <span className="text-[10px] font-semibold uppercase">Out</span>
                                  ) : null}
                                </button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="destructive"
                                  className="size-6"
                                  aria-label={`Remove ${color.name}`}
                                  onClick={() => {
                                    /* The × sits beside the chip that opens the
                                       editor; a delete cannot be undone, so it
                                       asks first in the page's shared dialog. */
                                    const bridge = getKmlabsShop() as
                                      | { openConfirm?: (o: Record<string, unknown>) => void }
                                      | undefined;
                                    const remove = () => materials?.removeColor(row.id, color.id);
                                    if (!bridge?.openConfirm) {
                                      if (window.confirm(`Delete "${color.name}" from ${row.name}?`)) remove();
                                      return;
                                    }
                                    bridge.openConfirm({
                                      title: "Delete color?",
                                      body: `Delete <strong>${escHtml(color.name)}</strong> from <strong>${escHtml(row.name)}</strong>?`,
                                      confirmLabel: "Delete color",
                                      onConfirm: remove,
                                    });
                                  }}
                                >
                                  ×
                                </Button>
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center">
          <div className="text-base font-semibold">No materials match</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Try a different name, or clear the search.
          </p>
        </div>
      )}
    </div>,
    host,
  );
}
