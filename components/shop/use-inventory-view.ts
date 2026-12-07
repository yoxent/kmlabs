"use client";

import * as React from "react";

import { getKmlabsShop, type InventoryViewId } from "@/components/shop/kmlabs-shop";

/* Which Inventory view the URL names. The shell mounts before the shop script has
   put its bridge on `window`, so a single look at mount would find nothing and
   never subscribe: a deep link to /inventory/history then stayed on Overview.
   Poll until the bridge answers, the way the unlock hook does. */
export function useInventoryView(): InventoryViewId {
  const [view, setView] = React.useState<InventoryViewId>("overview");

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.getInventoryView || !shop.subscribeInventoryView) return false;
      setView(shop.getInventoryView());
      unsub = shop.subscribeInventoryView(setView);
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

  return view;
}
