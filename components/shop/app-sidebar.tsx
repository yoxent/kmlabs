"use client";

import * as React from "react";

import { SHOP_NAV } from "@/components/shop/shop-nav";
import { useAppearance } from "@/components/shop/use-appearance";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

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

export function AppSidebar() {
  const section = useShopSection();
  const appearance = useAppearance();
  const { setOpenMobile, isMobile } = useSidebar();

  return (
    <Sidebar
      collapsible={appearance.collapse === "offcanvas" ? "offcanvas" : "icon"}
      variant={
        appearance.sidebar === "inset" || appearance.sidebar === "sidebar"
          ? appearance.sidebar
          : "floating"
      }
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="pointer-events-none"
              aria-label="KMLabs"
            >
              <span className="flex aspect-square size-9 items-center justify-center overflow-hidden rounded-lg bg-sidebar-accent">
                <img
                  src="/logo.png"
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 object-contain"
                />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate font-semibold tracking-tight">
                  KMLabs
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  3D · Laser · Paper
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="overscroll-contain">
        <SidebarGroup>
          <SidebarGroupLabel>Shop</SidebarGroupLabel>
          <SidebarMenu>
            {SHOP_NAV.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    type="button"
                    isActive={active}
                    tooltip={item.title}
                    onClick={() => {
                      getKmlabsShop()?.requestSection(item.id);
                      if (isMobile) setOpenMobile(false);
                    }}
                  >
                    <Icon className="size-4" />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
