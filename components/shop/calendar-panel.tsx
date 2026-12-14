"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

type CalEvent = {
  quoteId: string;
  kind: "delivery" | "production";
  dateIso: string;
  label: string;
  title: string;
  payClass: string;
  payMark: string;
  done: boolean;
  completed: boolean;
  draggable: boolean;
  peekLabel: string;
};

type CalDay = {
  iso: string;
  dayNum: number;
  inMonth: boolean;
  isToday: boolean;
  isOver: boolean;
  loadLabel: string | null;
  loadOver: boolean;
  events: CalEvent[];
};

export type CalendarSnapshot = {
  intro: string;
  titleLabel: string;
  year: number;
  month: number;
  todayIso: string;
  capacityMinutes: number;
  dragActive: boolean;
  dow: string[];
  days: CalDay[];
};

function useCalendarHost() {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setHost(document.getElementById("calendarReactHost"));
  }, []);
  return host;
}

function useCalendarSnapshot(): CalendarSnapshot | null {
  const [snap, setSnap] = React.useState<CalendarSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("calendar");
      if (initial) setSnap(initial as CalendarSnapshot);
      unsub = shop.subscribeView("calendar", (next) => {
        setSnap(next as CalendarSnapshot | null);
      });
      return true;
    };
    const poll = () => {
      if (attach()) return;
      delay = Math.min(Math.round(delay * 1.2), 500);
      timer = window.setTimeout(poll, delay);
    };
    if (!attach()) poll();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      unsub?.();
    };
  }, []);

  return snap;
}

const PeekIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className="size-3.5"
  >
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

function Chip({ event }: { event: CalEvent }) {
  return (
    <div
      className={cn(
        "cal-event",
        event.kind === "production" && "k-prod",
        event.done && "is-done",
        event.draggable && "is-draggable",
        event.payClass,
      )}
      data-cal-quote={event.quoteId}
      data-cal-kind={event.kind}
      data-cal-date={event.dateIso}
      title={event.title}
    >
      <span className="cal-pay" aria-hidden="true">
        {event.payMark}
      </span>
      {event.kind === "production" ? (
        <span className="cal-kind" aria-hidden="true">
          ⚙
        </span>
      ) : null}
      <span className="cal-name">{event.label}</span>
      <button
        className="cal-peek"
        type="button"
        data-cal-peek={event.quoteId}
        aria-label={event.peekLabel}
        title="Peek"
      >
        <PeekIcon />
      </button>
    </div>
  );
}

/** Presentational Calendar tab; DnD stays on the blob via data-cal-* attrs. */
export function CalendarPanel() {
  const host = useCalendarHost();
  const snap = useCalendarSnapshot();

  if (!snap || !host) return null;
  const calendar = getKmlabsShop()?.calendar;

  return createPortal(
    <div className="mb-6 flex min-w-0 flex-col gap-4" data-calendar-panel>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-lg font-semibold tracking-tight">Calendar</h2>
          <p className="text-sm text-muted-foreground">{snap.intro}</p>
        </div>
        <div className="toolbar cal-nav flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => calendar?.prevMonth()}>
            Previous
          </Button>
          <h3
            className="cal-month m-0 min-w-[10rem] text-center text-base font-semibold"
            data-cal-title
            aria-live="polite"
          >
            {snap.titleLabel}
          </h3>
          <Button type="button" variant="outline" onClick={() => calendar?.nextMonth()}>
            Next
          </Button>
          <Button type="button" variant="outline" onClick={() => calendar?.goToday()}>
            Today
          </Button>
        </div>
      </div>

      <div className="cal-legend" aria-label="Calendar key">
        <span>
          <i className="k-del" />
          Delivery
        </span>
        <span>
          <i className="k-prod" />
          Production
        </span>
        <span className="cal-legend-split" aria-hidden="true" />
        <span>
          <i className="k-due" />
          Pending
        </span>
        <span>
          <i className="k-dp" />
          DP paid
        </span>
        <span>
          <i className="k-paid" />
          Fully paid
        </span>
        <span className="cal-legend-note">Paid orders are listed first.</span>
      </div>

      <div className="cal-scroll">
        <div
          className="cal-grid"
          aria-label={snap.titleLabel + " deliveries"}
        >
          {snap.dow.map((name) => (
            <div key={name} className="cal-dow">
              {name}
            </div>
          ))}
          {/* Blob owns is-dragging / is-drop-* — never paint those from the snapshot. */}
          {snap.days.map((day) => (
            <div
              key={day.iso}
              className={cn(
                "cal-day",
                !day.inMonth && "is-out",
                day.isToday && "is-today",
                day.isOver && "is-over",
              )}
              data-cal-day={day.iso}
            >
              <div className="cal-num">{day.dayNum}</div>
              {day.events.map((ev) => (
                <Chip key={ev.kind + ":" + ev.quoteId + ":" + ev.dateIso} event={ev} />
              ))}
              {day.loadLabel ? (
                <div className={cn("cal-load", day.loadOver && "over")}>{day.loadLabel}</div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>,
    host,
  );
}
