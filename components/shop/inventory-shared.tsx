"use client";

import * as React from "react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { cn } from "cn";

/* Snapshot types for the two Inventory peels. Every field a peel reads is
   defaulted at the read site, because an open tab keeps serving the blob it loaded
   and that blob may build an older snapshot than this panel expects. */

export type InventoryTile = { key: string; label: string; count: number };

export type InventoryRow = {
  id: string;
  materialId: string;
  colorId: string;
  materialName: string;
  colorName: string;
  hex: string;
  onHandGrams: number;
  weightLabel: string;
  status: string;
  tone: string;
  removedColor: boolean;
  badge: string;
};

export type ReceiveSpool = {
  id: string;
  name: string;
  netGrams: number;
  colors: { id: string; name: string; hex: string }[];
  noColors: boolean;
};

/* One ticked piece the ledger could not deduct. `order` and `piece` are already
   formatted; either is empty when the record or the key cannot name it.
   Deduct needs live grams and a tracked colour (`canDeduct`); Dismiss always works. */
export type NotDeductedRow = {
  id: string;
  quoteId: string;
  printKey?: string;
  order: string;
  piece: string;
  count: number;
  grams?: number | null;
  gramsLabel?: string;
  materialId?: string;
  colorId?: string;
  canDeduct?: boolean;
  onHandGrams?: number | null;
  afterGrams?: number | null;
};

export type OverviewSnapshot = {
  warnGrams: number;
  tiles: InventoryTile[];
  notDeducted: number;
  notDeductedOpen?: boolean;
  notDeductedRows?: NotDeductedRow[];
  search: string;
  status: string;
  statuses: { value: string; label: string }[];
  rows: InventoryRow[];
  empty: null | { kind: "untracked" | "no-match" };
  receive: { spools: ReceiveSpool[] };
};

export type HistoryRow = {
  id: string;
  time: string;
  materialName: string;
  colorName: string;
  hex: string;
  removedColor: boolean;
  kind: string;
  kindLabel: string;
  tone: string;
  change: string;
  order: string;
  role: string;
};

export type HistorySnapshot = {
  search: string;
  spool: string;
  kind: string;
  from: string;
  to: string;
  spools: { id: string; name: string }[];
  kinds: { value: string; label: string }[];
  days: { key: string; heading: string; rows: HistoryRow[] }[];
  total: number;
  shown: number;
  empty: null | { kind: "none" | "no-match" };
};

export type InventorySnapshot = {
  view: "overview" | "history";
  overview: OverviewSnapshot | null;
  history: HistorySnapshot | null;
};

/** Slot inside the inventory section; both views portal into it. */
export function useInventoryHost() {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setHost(document.getElementById("inventoryReactHost"));
  }, []);
  return host;
}

export function useInventorySnapshot(): InventorySnapshot | null {
  const [snap, setSnap] = React.useState<InventorySnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("inventory");
      if (initial) setSnap(initial as InventorySnapshot);
      unsub = shop.subscribeView("inventory", (next) => {
        setSnap(next as InventorySnapshot | null);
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

/* Same tones the Orders status pills use. */
export function toneClass(tone: string): string {
  if (tone === "on") {
    return "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (tone === "mid") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-400";
  }
  return "border-border bg-muted text-muted-foreground";
}

export function TonePill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        toneClass(tone),
      )}
    >
      {children}
    </span>
  );
}

export function ColorDot({ hex }: { hex: string }) {
  return (
    <span
      className="inline-block size-3.5 shrink-0 rounded-full border border-black/10"
      style={{ background: hex || "transparent" }}
      aria-hidden
    />
  );
}
