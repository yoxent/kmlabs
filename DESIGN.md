---
name: KMLabs
description: A 3D print and craft shop's costing, quotation and production desk.
colors:
  ledger-ink-blue: "oklch(0.5 0.134 242.749)"
  ledger-ink-blue-deep: "oklch(0.443 0.11 240.79)"
  accent-ink: "oklch(0.5 0.134 242.749)"
  accent-soft: "color-mix(in oklch, oklch(0.5 0.134 242.749) 14%, oklch(1 0 0))"
  paper: "oklch(1 0 0)"
  ink: "oklch(0.148 0.004 228.8)"
  ink-soft: "oklch(0.56 0.021 213.5)"
  rule: "oklch(0.925 0.005 214.3)"
  field: "oklch(0.963 0.002 197.1)"
  amber: "oklch(0.62 0.14 65)"
  green: "oklch(0.55 0.12 163)"
  danger: "oklch(0.577 0.245 27.325)"
  night-paper: "oklch(0.148 0.004 228.8)"
  night-card: "oklch(0.218 0.008 223.9)"
typography:
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.4
  micro:
    fontFamily: "Inter, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "0.02em"
  title:
    fontFamily: "Inter, sans-serif"
    fontSize: "16px"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "Inter, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  pill: "999px"
spacing:
  row: "5px"
  tight: "8px"
  pad-y: "14px"
  pad-x: "18px"
  section: "18px"
  shell: "20px"
components:
  button-quiet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  button-primary:
    backgroundColor: "{colors.ledger-ink-blue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  chip:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.pill}"
    padding: "5px 10px"
  card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
---

# Design System: KMLabs

<!-- impeccable:design-map -->
Name: KMLabs
Colors: primary: ledger-ink-blue oklch(0.5 0.134 242.749); secondary: amber oklch(0.62 0.14 65); tertiary: danger oklch(0.577 0.245 27.325); neutral: paper oklch(1 0 0) (+2 more in the sidecar)
Fonts: Inter (body, label, micro, title, figure)
Spacing: row 5px, tight 8px, pad-y 14px, pad-x 18px, section 18px, shell 20px
Radius: sm 6px, md 8px, lg 10px, xl 14px, pill 999px
North Star: "The Ledger Desk"
Rules:
- The One Signal Rule. The accent is a fill behind white or an ink on paper, and it appears where the shop acts or where money is suggested — never as a wash, a gradient, or a section background.
- The Tabular Rule. Any figure that lines up in a column — money, grams, minutes, quantities — carries `font-variant-numeric: tabular-nums`.
- The Named-Value Rule. New work uses the weight and tracking tokens (`--weight-strong`, `--tracking-caps`), never a fresh number.
- The Flat-By-Default Rule. Surfaces are flat at rest.
Elevation:
- `--shadow`: 0 1px 2px 6%, 0 1px 3px 8%
- `--shadow-pop`: 0 20px 50px 14%
- `--shadow-toast`: 0 8px 24px 18%
- `--shadow-float`: 0 24px 60px 22%
- `--shadow-knob`: 0 1px 2px 25%
- `--focus`: 0 0 0 3px
Don't:
- Don't use `!` escapes to beat the shop sheet; layer order decides, and an escape expresses "the shop means this" as a hack.
- Don't scope shared CSS to a single element id — React peels own `#…React` ids.
- Don't use `text-base` or `text-lg` when 14px is meant; both are 16px and `text-md` is the mapped 14px.
- Don't add frosted-glass panels, blurred surfaces or translucency beyond the sticky header's `backdrop-blur`.
- Don't introduce stock photography, invented product shots or lifestyle imagery; the only committed image is the logo, and real product photos are a future addition with a named slot.
- Don't build hero sections or marketing display type inside the shop.
- Don't repaint a peel's shared global padding (`th`, `td`) without locally restoring the cell padding it zeroes.
Do:
- Do use the five screen steps (11 / 12.5 / 14 / 16 / 20px) and the named weight and tracking tokens; a new number becomes a token first.
- Do give every aligned figure `tabular-nums`.
- Do build separation from the 1px rule and the field tonal step before considering a shadow.
- (+3 more)
Full: .impeccable/design-full.md (read a section when you need its detail)
