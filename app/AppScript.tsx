"use client";

import { useEffect } from "react";
import { clientSrc } from "./generated/markup";

/* The blob in this tab only reloads when its own `?v=` changes. A build that
   swaps the file leaves an open tab on the old blob while React peels update,
   which showed up as "Fulfillment Show won't open" and a fee that hid. Ask the
   sync bridge whether an edit is unsaved before reloading: dropping typed work
   is worse than one stale tab, so wait for the flag to clear. */
function unsavedEdit(): boolean {
  const km = (window as unknown as { KM?: { sync?: { dirty?: () => { flag?: boolean } | boolean } } }).KM;
  const dirty = km?.sync?.dirty;
  /* No bridge means the blob never ran in this tab, so it holds no draft. Treat
     that as clear: holding instead would pin a tab whose blob failed to load to
     the old file, which is the one case a reload can rescue. */
  if (typeof dirty !== "function") return false;
  try {
    const res = dirty();
    if (typeof res === "boolean") return res;
    return res?.flag !== false;
  } catch {
    return true;
  }
}

/* Fields that keep their text until a blur or a Save. A reload throws that text
   away without firing either, so a focused one blocks the reload. Checkboxes,
   radios and selects commit on change, so focus alone on those is safe. */
const TEXT_ENTRY = new Set([
  "text", "search", "email", "url", "tel", "password", "number",
  "date", "datetime-local", "month", "week", "time",
]);

function fieldInProgress(el: Element | null): boolean {
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") return TEXT_ENTRY.has((el as HTMLInputElement).type.toLowerCase());
  return (el as HTMLElement).isContentEditable === true;
}

/* Overlays that own a decision or a form. Two kinds: the blob's eight
   `.modal-overlay` shells (confirm, order item, demand, cost, calendar, colour,
   line colour) and the Base UI sheets, which carry `role="dialog"` (Receive
   weight, Customize, the mobile sidebar). A closed one paints no box, so a
   painted box means one is open. */
function overlayOpen(): boolean {
  const nodes = document.querySelectorAll(".modal-overlay, dialog[open], [role='dialog']");
  for (const node of nodes) {
    if ((node as HTMLElement).getClientRects().length > 0) return true;
  }
  return false;
}

/* Safe to reload means: nothing unsaved, no text field mid-entry, no overlay
   waiting for an answer. A reload keeps scrolling nowhere and is otherwise a
   fresh boot, same as F5. */
function holdReload(): boolean {
  return unsavedEdit() || fieldInProgress(document.activeElement) || overlayOpen();
}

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
    const wanted = new URL(clientSrc, window.location.href).href;
    const existing = document.querySelector<HTMLScriptElement>("script[data-kmlabs-app]");
    if (!existing) {
      const script = document.createElement("script");
      script.src = clientSrc;
      script.type = "module";
      script.dataset.kmlabsApp = "1";
      document.body.appendChild(script);
      return;
    }
    if (existing.src === wanted) return;
    /* A different blob is already loaded. Reload onto the new one, but only
       when nothing is waiting to be saved, typed, or answered; keep checking
       until it is. */
    let timer = 0;
    const check = () => {
      if (holdReload()) {
        timer = window.setTimeout(check, 2000);
        return;
      }
      window.location.reload();
    };
    check();
    return () => window.clearTimeout(timer);
  }, [clientSrc]);
  return null;
}
