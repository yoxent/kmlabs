"use client";

import * as React from "react";

import { shopNavTitle } from "@/components/shop/shop-nav";
import { ThemeCustomizer } from "@/components/shop/theme-customizer";
import { useAppearance } from "@/components/shop/use-appearance";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { patchAppearance } from "@/lib/appearance.mjs";
import { cn } from "@/lib/utils";

export function AppHeader() {
  const [section, setSection] = React.useState("products");
  const appearance = useAppearance();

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
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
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
        <div
          className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5"
          role="radiogroup"
          aria-label="Color theme"
        >
          {(
            [
              ["light", "Light"],
              ["dark", "Dark"],
              ["system", "System"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-theme-value={value}
              aria-pressed={appearance.mode === value}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                appearance.mode === value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => patchAppearance({ mode: value })}
            >
              {label}
            </button>
          ))}
        </div>
        <ThemeCustomizer />
      </div>
    </header>
  );
}
