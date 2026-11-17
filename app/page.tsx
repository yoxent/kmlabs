"use client";

import { useEffect } from "react";
import { appMarkup, clientSrc } from "./generated/markup";

/* The shop UI is the markup and script from webapp/index.html. Rendering the
   markup here, then starting the script after hydration, keeps React from
   wiping the DOM the script builds. */
export default function Page() {
  useEffect(() => {
    if (document.querySelector("script[data-kmlabs-app]")) return;
    const script = document.createElement("script");
    script.src = clientSrc;
    script.async = false;
    script.dataset.kmlabsApp = "1";
    document.body.appendChild(script);
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: appMarkup }} />;
}
