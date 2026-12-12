"use client";

import { cn } from "cn";

/* The thin bar under a ranking row. Its length is the same figure the row prints
   as a percentage, so a row and its bar cannot disagree. The fill colour is the
   row's own when it has one (a filament colour), else the muted foreground. */

export function ShareBar({
  pct,
  color,
  className,
}: {
  pct: number;
  color?: string;
  className?: string;
}) {
  const share = Number(pct);
  const width = Number.isFinite(share) ? Math.max(0, Math.min(100, share)) : 0;

  return (
    <span
      aria-hidden="true"
      className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-muted"
      data-share-bar={Math.round(width * 10) / 10}
    >
      <span
        className={cn("block h-full rounded-full", className ?? "bg-foreground/35")}
        style={{ width: `${width}%`, backgroundColor: color || undefined }}
      />
    </span>
  );
}
