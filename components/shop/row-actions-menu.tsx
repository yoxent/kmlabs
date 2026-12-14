"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { RiMore2Line } from "@remixicon/react";
import { cn } from "cn";

export type RowActionItem = {
  key: string;
  label: string;
  /** `trigger` is the menuitem (or kebab) the confirm dialog can anchor to. */
  onSelect: (trigger: HTMLElement) => void;
  /** Destructive tone for delete / remove. */
  destructive?: boolean;
  title?: string;
  /** Extra data-* (and similar) attrs on the menuitem. */
  attrs?: Record<string, string | undefined>;
};

/**
 * Compact ⋮ control for infrequent row actions. Closes on outside click,
 * Escape, or picking an item. Callers that sit inside a clickable row should
 * pass `stopRowClick` so opening the menu does not fire the row.
 */
export function RowActionsMenu({
  ariaLabel,
  items,
  menuAttr,
  stopRowClick,
  align = "end",
  onOpenChange,
}: {
  ariaLabel: string;
  items: RowActionItem[];
  /** Optional data attribute on the trigger, e.g. data-customer-menu. */
  menuAttr?: { name: string; value: string };
  stopRowClick?: boolean;
  align?: "start" | "end";
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLSpanElement>(null);

  const setMenuOpen = React.useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setOpen((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        onOpenChange?.(value);
        return value;
      });
    },
    [onOpenChange],
  );

  React.useEffect(() => {
    if (!open) return;
    const onDoc = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setMenuOpen]);

  if (!items.length) return null;

  const stop = (ev: React.MouseEvent) => {
    if (stopRowClick) ev.stopPropagation();
  };

  const triggerProps = menuAttr ? { [menuAttr.name]: menuAttr.value } : {};

  return (
    <span className="relative inline-flex" ref={rootRef} onClick={stop}>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        {...triggerProps}
        onClick={(e) => {
          stop(e);
          setMenuOpen((v) => !v);
        }}
      >
        <RiMore2Line />
      </Button>
      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute z-20 mt-1 min-w-[8rem] rounded-md border border-border bg-popover p-1 text-sm shadow-md",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              title={item.title}
              className={cn(
                "flex w-full rounded-sm px-2 py-1.5 text-left hover:bg-muted",
                item.destructive && "text-destructive hover:bg-destructive/10",
              )}
              {...item.attrs}
              onClick={(e) => {
                stop(e);
                setMenuOpen(false);
                item.onSelect(e.currentTarget);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
