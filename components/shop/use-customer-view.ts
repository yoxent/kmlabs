"use client";

import * as React from "react";

import { getKmlabsShop, type CustomerViewId } from "@/components/shop/kmlabs-shop";

/* Which Customers view the URL names. The shell mounts before the shop script has
   put its bridge on `window`, so a single look at mount would find nothing and
   never subscribe: a deep link to /customers/new then stayed on All Customers.
   Poll until the bridge answers, the way the unlock hook does. */
export function useCustomerView(): CustomerViewId {
  const [view, setView] = React.useState<CustomerViewId>("all");

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.getCustomerView || !shop.subscribeCustomerView) return false;
      setView(shop.getCustomerView());
      unsub = shop.subscribeCustomerView(setView);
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
