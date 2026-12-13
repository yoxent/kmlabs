"use client";

import { cn } from "cn";

/* The thin bar under a ranking row, and beside a month's name in the table. Its
   length is the same figure the row prints as a percentage, so a row and its bar
   cannot disagree. The fill colour is the row's own when it has one (a filament
   colour), else the muted foreground.

   One component paints all three places — the two rankings and the month table —
   so a fixed width cannot creep back into one of them. `size` is the only
   difference: a full-width bar under a name, or a short one in a table cell. */

const TRACK = {
  block: "mt-1 block h-1 w-full",
  inline: "block h-1.5 w-24 shrink-0",
};

export function ShareBar({
  pct,
  color,
  size = "block",
}: {
  pct: number;
  color?: string;
  size?: keyof typeof TRACK;
}) {
  const share = Number(pct);
  const width = Number.isFinite(share) ? Math.max(0, Math.min(100, share)) : 0;

  return (
    <span
      aria-hidden="true"
      className={cn("overflow-hidden rounded-full bg-muted", TRACK[size])}
      data-share-bar={Math.round(width * 10) / 10}
    >
      <span
        className="block h-full rounded-full bg-foreground/35"
        style={{ width: `${width}%`, backgroundColor: color || undefined }}
      />
    </span>
  );
}
