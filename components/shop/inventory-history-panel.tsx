"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import {
  ColorDot,
  TonePill,
  useInventoryHost,
  useInventorySnapshot,
  type HistorySnapshot,
} from "@/components/shop/inventory-shared";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { fieldLabelClass } from "@/components/shop/quotation-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm";

function HistoryBody({ view }: { view: HistorySnapshot }) {
  const inv = getKmlabsShop()?.inventory;
  const days = view.days ?? [];
  const spools = view.spools ?? [];
  const kinds = view.kinds ?? [];
  const filtered = !!(view.search || view.spool || view.kind !== "all" || view.from || view.to);

  return (
    <div className="flex min-w-0 flex-col gap-4" data-inventory-history-panel>
      <div className="min-w-0 max-w-3xl">
        <h2 className="text-lg font-semibold tracking-tight">Inventory history</h2>
        <p className="text-sm text-muted-foreground">
          Every weight change, newest first: spools received, counts, and what Production
          used or gave back. Nothing here is edited; a mistake is fixed with a new count.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <label className={fieldLabelClass} htmlFor="invHistSearch">
            Search
          </label>
          <Input
            id="invHistSearch"
            type="search"
            placeholder="Color, spool, order or buyer"
            value={view.search}
            onChange={(e) => inv?.setHistSearch(e.target.value)}
          />
        </div>
        <div>
          <label className={fieldLabelClass} htmlFor="invHistSpool">
            Spool
          </label>
          <select
            id="invHistSpool"
            className={selectClass}
            value={view.spool}
            onChange={(e) => inv?.setHistSpool(e.target.value)}
          >
            <option value="">All spools</option>
            {spools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={fieldLabelClass} htmlFor="invHistKind">
            Kind
          </label>
          <select
            id="invHistKind"
            className={selectClass}
            value={view.kind}
            onChange={(e) => inv?.setHistKind(e.target.value)}
          >
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={fieldLabelClass} htmlFor="invHistFrom">
            From
          </label>
          <Input
            id="invHistFrom"
            type="date"
            value={view.from}
            onChange={(e) => inv?.setHistFrom(e.target.value)}
          />
        </div>
        <div>
          <label className={fieldLabelClass} htmlFor="invHistTo">
            To
          </label>
          <Input
            id="invHistTo"
            type="date"
            value={view.to}
            onChange={(e) => inv?.setHistTo(e.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span data-inventory-history-count>
          {view.shown === view.total
            ? `${view.total} ${view.total === 1 ? "movement" : "movements"}`
            : `${view.shown} of ${view.total} movements`}
        </span>
        {filtered ? (
          <Button type="button" size="sm" variant="outline" onClick={() => inv?.clearHistFilters()}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {days.length > 0 ? (
        <div className="flex flex-col gap-4">
          {days.map((day) => (
            <section key={day.key} aria-label={day.heading}>
              <h3 className="mb-1 text-sm font-semibold text-muted-foreground">{day.heading}</h3>
              <div className="overflow-x-auto rounded-xl border border-border">
                {/* One fixed grid for every day, so the columns of one day sit
                    over the columns of the next instead of each table sizing itself. */}
                <table className="w-full min-w-[34rem] table-fixed border-collapse text-left text-sm [&_td]:px-2.5 [&_th]:px-2.5 [&_th]:normal-case">
                  <colgroup>
                    <col className="w-16" />
                    <col className="w-[30%]" />
                    <col className="w-[12%]" />
                    <col className="w-[12%]" />
                    <col />
                    <col className="w-[11%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                      <th className="py-2 text-left">Time</th>
                      <th className="py-2 text-left">Color</th>
                      <th className="py-2 text-left">Kind</th>
                      <th className="py-2 text-right">Change</th>
                      <th className="py-2 text-left">Order</th>
                      <th className="py-2 text-left">By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.rows.map((row) => (
                      <tr
                        key={row.id}
                        className="border-b border-border last:border-0"
                        data-inventory-history-row={row.kind}
                      >
                        <td className="py-2 text-left tabular-nums text-muted-foreground">{row.time}</td>
                        <td className="py-2 text-left">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <ColorDot hex={row.hex} />
                            <span className="font-medium">{row.colorName}</span>
                            <span className="text-muted-foreground">{row.materialName}</span>
                            {row.removedColor ? (
                              <span className="rounded-full border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                                Removed color
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="py-2 text-left">
                          <TonePill tone={row.tone}>{row.kindLabel}</TonePill>
                        </td>
                        <td className="py-2 text-right tabular-nums">{row.change}</td>
                        <td className="py-2 text-left">{row.order}</td>
                        <td className="py-2 text-left text-muted-foreground">{row.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div
          className="rounded-xl border border-dashed border-border px-4 py-10 text-center"
          data-inventory-history-empty={view.empty?.kind ?? "none"}
        >
          {view.empty?.kind === "no-match" ? (
            <>
              <div className="text-base font-semibold">No movements match</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Try different filters, or clear them.
              </p>
            </>
          ) : (
            <>
              <div className="text-base font-semibold">No movements yet</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Receive a spool on the Overview, or tick a piece in Production, and it
                shows up here.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Inventory History: a read-only, filterable ledger. */
export function InventoryHistoryPanel() {
  const host = useInventoryHost();
  const snap = useInventorySnapshot();
  if (!host || !snap || snap.view !== "history" || !snap.history) return null;
  return createPortal(<HistoryBody view={snap.history} />, host);
}
