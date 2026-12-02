"use client";

import { useEffect } from "react";
import { clientSrc } from "./generated/markup";

/* Starts the shop script after hydration, so React does not wipe the DOM the
   script builds. Kept apart from the page so the page itself can stay a server
   component and read the server's environment. */
export default function AppScript() {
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
