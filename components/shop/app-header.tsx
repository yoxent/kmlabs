"use client";

import * as React from "react";

import { shopNavTitle } from "@/components/shop/shop-nav";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

const THEME_KEY = "kmlabs-theme";
type ThemePref = "light" | "dark" | "system";

function readThemePref(): ThemePref {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    /* ignore */
  }
  return "system";
}

function applyThemePref(pref: ThemePref) {
  const dark =
    pref === "dark"
      ? true
      : pref === "light"
        ? false
        : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  document.querySelectorAll("[data-theme-value]").forEach((el) => {
    el.setAttribute(
      "aria-pressed",
      el.getAttribute("data-theme-value") === pref ? "true" : "false",
    );
  });
}

export function AppHeader() {
  const [section, setSection] = React.useState("products");
  const [theme, setTheme] = React.useState<ThemePref>("system");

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

  React.useEffect(() => {
    const pref = readThemePref();
    setTheme(pref);
    applyThemePref(pref);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => {
      if (readThemePref() === "system") applyThemePref("system");
    };
    mq.addEventListener("change", onScheme);
    return () => mq.removeEventListener("change", onScheme);
  }, []);

  const setThemePref = (next: ThemePref) => {
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignore */
    }
    setTheme(next);
    applyThemePref(next);
  };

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
              aria-pressed={theme === value}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                theme === value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setThemePref(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
