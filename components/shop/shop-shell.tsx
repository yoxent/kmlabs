"use client";

import * as React from "react";

import { AppHeader } from "@/components/shop/app-header";
import { AppSidebar } from "@/components/shop/app-sidebar";
import { CustomersPanel } from "@/components/shop/customers-panel";
import { ProductionPanel } from "@/components/shop/production-panel";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

/* The order form and access gate are public screens. Shop chrome (sidebar +
   header) only belongs once the gate has opened #appRoot. */
function useShopUnlocked() {
  const [unlocked, setUnlocked] = React.useState(false);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeUnlocked || !shop.isUnlocked) return false;
      setUnlocked(shop.isUnlocked());
      unsub = shop.subscribeUnlocked(setUnlocked);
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

  return unlocked;
}

function useShopSection() {
  const [section, setSection] = React.useState("products");

  React.useEffect(() => {
    const shop = getKmlabsShop();
    if (shop?.getSection()) setSection(shop.getSection()!);
    const fromBody = document.body.getAttribute("data-tab");
    if (fromBody) setSection(fromBody);

    const unsub = shop?.subscribe((next) => setSection(next));
    const onAttr = () => {
      const tab = document.body.getAttribute("data-tab");
      if (tab) setSection(tab);
    };
    const obs = new MutationObserver(onAttr);
    obs.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-tab"],
    });
    return () => {
      unsub?.();
      obs.disconnect();
    };
  }, []);

  return section;
}

export function ShopShell({ children }: { children: React.ReactNode }) {
  const unlocked = useShopUnlocked();
  const section = useShopSection();
  const customersReact = unlocked && section === "customers";
  const productionReact = unlocked && section === "production";

  React.useEffect(() => {
    if (customersReact) {
      document.documentElement.dataset.customersReact = "1";
    } else {
      delete document.documentElement.dataset.customersReact;
    }
    return () => {
      delete document.documentElement.dataset.customersReact;
    };
  }, [customersReact]);

  React.useEffect(() => {
    if (productionReact) {
      document.documentElement.dataset.productionReact = "1";
    } else {
      delete document.documentElement.dataset.productionReact;
    }
    return () => {
      delete document.documentElement.dataset.productionReact;
    };
  }, [productionReact]);

  return (
    <TooltipProvider delay={0}>
      <SidebarProvider>
        {unlocked ? <AppSidebar /> : null}
        <SidebarInset className="min-w-0">
          {unlocked ? <AppHeader /> : null}
          <div className="app-main min-w-0 flex-1 p-3 md:p-4">
            {customersReact ? <CustomersPanel /> : null}
            {productionReact ? <ProductionPanel /> : null}
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
