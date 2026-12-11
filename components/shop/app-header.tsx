"use client";

import * as React from "react";

import { shopNavTitle } from "@/components/shop/shop-nav";
import { ThemeCustomizer } from "@/components/shop/theme-customizer";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "cn";

export function AppHeader() {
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

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      {/* Same width + horizontal pad as `.app-main`, so Customize lines up with
          the panel edge in Full width and Centered content modes. Orders narrows
          its gutter on both, or the bar would sit 4px inside the table's edge. */}
      <div
        className={cn(
          "app-header-bar mx-auto flex h-16 w-full min-w-0 items-center gap-2 px-3 md:px-4",
          section === "orders" && "md:px-3",
        )}
      >
        <SidebarTrigger className="-ml-1" />
        <div className="mr-1 h-5 w-px shrink-0 self-center bg-border" />
        <h1 className="truncate text-sm font-semibold tracking-tight md:text-base">
          {shopNavTitle(section)}
        </h1>

        <div className="ml-auto flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-lg"
            aria-label="Back to the order form"
            onClick={() => document.getElementById("storeBack")?.click()}
          >
            Order form
          </Button>
          <ThemeCustomizer />
        </div>
      </div>
    </header>
  );
}
