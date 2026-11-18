"use client";

import { useEffect, useState } from "react";
import { RiArrowUpLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* On a long page, wait until the reader has left the top. On a short one,
   the same fraction of the overflow still reveals the control. */
const SHOW_AFTER = 320;

export function ScrollToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => {
      const y = window.scrollY || document.documentElement.scrollTop;
      const overflow = document.documentElement.scrollHeight - window.innerHeight;
      const canScroll = overflow > 64;
      const threshold = Math.min(SHOW_AFTER, Math.max(72, Math.round(overflow * 0.45)));
      setVisible(canScroll && y > threshold);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(() => requestAnimationFrame(update));
    observer.observe(document.documentElement);
    /* Switching tabs changes page height and can clamp the scroll position
       without a scroll event. Read the position after that layout. */
    const tabs = new MutationObserver(() => requestAnimationFrame(update));
    tabs.observe(document.body, { attributes: true, attributeFilter: ["data-tab"] });

    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
      tabs.disconnect();
    };
  }, []);

  function goTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <div
      className={cn(
        "back-to-top transition-[opacity,transform] duration-200 motion-reduce:transition-none",
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
      )}
      inert={!visible}
    >
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        aria-label="Back to top"
        onClick={goTop}
        className="rounded-full bg-card shadow-[var(--shadow-toast)]"
      >
        <RiArrowUpLine className="size-5" aria-hidden />
      </Button>
    </div>
  );
}
