"use client";

import * as React from "react";
import {
  RiComputerLine,
  RiMoonLine,
  RiPaletteLine,
  RiSunLine,
} from "@remixicon/react";

import { useAppearance } from "@/components/shop/use-appearance";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  ACCENT_SWATCH,
  DEFAULT_APPEARANCE,
  appearanceConfigText,
  patchAppearance,
} from "@/lib/appearance.mjs";
import { cn } from "@/lib/utils";

const MODES = [
  ["light", "Light", RiSunLine],
  ["dark", "Dark", RiMoonLine],
  ["system", "System", RiComputerLine],
] as const;

const ACCENTS = ["neutral", "blue", "violet", "green", "teal", "amber", "orange", "rose"] as const;

const RADII = ["0", "0.3", "0.5", "0.65", "0.75", "1"] as const;

const FONT_OPTIONS = [
  ["inter", "Inter"],
  ["geist", "Geist"],
  ["system", "System"],
  ["serif", "Serif"],
  ["mono", "Mono"],
] as const;

function Choice({
  pressed,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "flex h-9 items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors",
        pressed
          ? "border-primary bg-primary/10 text-foreground"
          : "border-border text-muted-foreground hover:bg-accent",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</h3>
      {children}
    </section>
  );
}

export function ThemeCustomizer() {
  const pref = useAppearance();
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const text = appearanceConfigText(pref, dark);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label="Customize theme"
          />
        }
      >
        <RiPaletteLine />
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-sm">
        <SheetHeader className="gap-0.5 border-b p-4 pr-12">
          <SheetTitle>Customize</SheetTitle>
          <SheetDescription>Tune the theme on this device. Nothing here is saved to the shop.</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
          <Field label="Mode">
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Mode">
              {MODES.map(([value, label, Icon]) => (
                <Choice
                  key={value}
                  pressed={pref.mode === value}
                  onClick={() => patchAppearance({ mode: value })}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                </Choice>
              ))}
            </div>
          </Field>
          <Field label="Accent color">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Accent color">
              {ACCENTS.map((id) => (
                <Choice
                  key={id}
                  pressed={pref.accent === id}
                  className="h-auto justify-start py-1.5"
                  onClick={() => patchAppearance({ accent: id })}
                >
                  <span
                    className="size-4 shrink-0 rounded-full"
                    style={{ background: ACCENT_SWATCH[id] }}
                    aria-hidden
                  />
                  <span className="truncate">{id.charAt(0).toUpperCase() + id.slice(1)}</span>
                </Choice>
              ))}
            </div>
          </Field>
          <Field label="Radius">
            <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Radius">
              {RADII.map((value) => (
                <Choice
                  key={value}
                  pressed={pref.radius === value}
                  onClick={() => patchAppearance({ radius: value })}
                >
                  {value === "1" ? "1.0" : value}
                </Choice>
              ))}
            </div>
          </Field>
          <Field label="Font">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Font">
              {FONT_OPTIONS.map(([value, label]) => (
                <Choice
                  key={value}
                  pressed={pref.font === value}
                  onClick={() => patchAppearance({ font: value })}
                >
                  {label}
                </Choice>
              ))}
            </div>
          </Field>
          <Field label="Sidebar style">
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Sidebar style">
              {(
                [
                  ["inset", "Inset"],
                  ["sidebar", "Sidebar"],
                  ["floating", "Floating"],
                ] as const
              ).map(([value, label]) => (
                <Choice
                  key={value}
                  pressed={pref.sidebar === value}
                  onClick={() => patchAppearance({ sidebar: value })}
                >
                  {label}
                </Choice>
              ))}
            </div>
          </Field>
          <Field label="Sidebar collapse">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Sidebar collapse">
              {(
                [
                  ["icon", "Icon"],
                  ["offcanvas", "Off-canvas"],
                ] as const
              ).map(([value, label]) => (
                <Choice
                  key={value}
                  pressed={pref.collapse === value}
                  onClick={() => patchAppearance({ collapse: value })}
                >
                  {label}
                </Choice>
              ))}
            </div>
          </Field>
          <Field label="Content layout">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Content layout">
              {(
                [
                  ["full", "Full width"],
                  ["centered", "Centered"],
                ] as const
              ).map(([value, label]) => (
                <Choice
                  key={value}
                  pressed={pref.content === value}
                  onClick={() => patchAppearance({ content: value })}
                >
                  {label}
                </Choice>
              ))}
            </div>
          </Field>
        </div>
        <SheetFooter className="mt-0 flex-row gap-2 border-t p-4">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => patchAppearance(DEFAULT_APPEARANCE)}
          >
            Reset
          </Button>
          <Button type="button" className="flex-1" onClick={() => void copy()}>
            {copied ? "Copied" : "Copy config"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
