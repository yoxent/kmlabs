/** Bridge the React shell uses to talk to the vanilla shop blob. */
export type KmlabsShopBridge = {
  requestSection: (id: string, trigger?: Element | null) => void;
  getSection: () => string | undefined;
  subscribe: (listener: (section: string) => void) => () => void;
};

declare global {
  interface Window {
    __kmlabsShop?: KmlabsShopBridge;
  }
}

export function getKmlabsShop(): KmlabsShopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return window.__kmlabsShop;
}
