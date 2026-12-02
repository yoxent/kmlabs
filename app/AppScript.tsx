"use client";

import { useEffect } from "react";
import { clientSrc } from "./generated/markup";

/* Starts the shop script after hydration, so React does not wipe the DOM the
   script builds. Kept apart from the page so the page itself can stay a server
   component and read the server's environment. Soft-C marks the document so
   the blob can hide #tabbarShell under the React sidebar. */
export default function AppScript() {
  useEffect(() => {
    document.documentElement.dataset.shopShell = "1";
    return () => {
      delete document.documentElement.dataset.shopShell;
    };
  }, []);

  useEffect(() => {
    if (document.querySelector("script[data-kmlabs-app]")) return;
    const script = document.createElement("script");
    script.src = clientSrc;
    script.type = "module";
    script.dataset.kmlabsApp = "1";
    document.body.appendChild(script);
  }, []);
  return null;
}
