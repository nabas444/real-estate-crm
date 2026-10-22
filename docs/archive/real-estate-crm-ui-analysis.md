# Real Estate CRM — UI Analysis

Repo: `nabas444/real-estate-crm` (React + Vite frontend, `client/src`)

Reviewed: design system (`ui.jsx`, `Icon.jsx`, `styles.css`), the layout/nav shell (`Layout.jsx`), and representative pages (`Dashboard.jsx`, `Properties.jsx`, and others).

---

## Strengths

**Coherent design system foundation**
`styles.css` defines a proper token set at `:root` — a purple/orange/teal palette, consistent radii (`--radius-lg/md/sm`), and two-tier shadows. A small shared component library (`Card`, `StatCard`, `Badge`, `Modal`, `Tabs`, `Button`, `EmptyState`) is used broadly, so the app doesn't feel like a pile of one-off screens.

**Custom icon system, not another dependency**
`Icon.jsx` hand-rolls a Feather/Lucide-style SVG set using `currentColor`, which keeps bundle size down and icon styling consistent with text color everywhere.

**Sensible information architecture**
The Dashboard packs a lot in (stat cards, a portfolio-status strip, revenue chart, featured listing, recent listings table, leads panel) but organizes it into a clear visual hierarchy — hero stats up top, detail below, a persistent right-hand summary rail. Nav is role-aware (super admin vs. tenant vs. individual account), which is a real CRM-grade touch.

**Mobile nav handled properly**
The sidebar has genuine collapse/expand and a real mobile drawer (backdrop, close button, auto-close on route change) — not just a `display:none` hack. `EmptyState`, `PageLoading`, and `Toast` give consistent empty/loading/feedback states instead of ad hoc spinners per page.

**Reasonable responsive coverage**
32 media query blocks across the stylesheet, plus a `prefers-reduced-motion` accommodation — someone was thinking about breakpoints and motion sensitivity, which a lot of CRM clones skip.

---

## Weaknesses

**Accessibility is thin**
Only ~33 `aria-*` attributes across ~28,000 lines of JSX, and only 2 of 23 icon-only buttons have `aria-label`s. About 20 of ~31 `<img>` tags have no `alt` text. Table rows and list rows (leads, properties) are clickable `<div>`/`<tr>` elements with `onClick` but no `role="button"`, `tabIndex`, or keyboard handler — keyboard-only and screen-reader users can't navigate the primary data tables at all. There's no `prefers-color-scheme` / dark mode support despite the media-query discipline elsewhere.

**Heavy inline-style usage undermines the design system it built**
2,359 `style={{...}}` occurrences and 915 raw inline `fontSize` values in the JSX. The same pill-button pattern (rounded status chips with custom bg/color) is hand-copied with slightly different values across 11+ files — `Dashboard.jsx`'s "Portfolio Status" row alone repeats a ~10-line inline style object five times instead of using a `Pill`/`Badge` variant that already exists in `ui.jsx`. This is the biggest maintainability/consistency risk: it makes global restyling (spacing, radii, a rebrand) require hunting through every page rather than editing tokens.

**Data-dense pages risk overload**
Dashboard alone renders 4 stat cards, a colored status strip, 2 charts, a table, and a tabbed leads list above the fold — visually busy, and on narrower viewports that's a lot of vertical scroll before getting oriented.

**No visible loading/skeleton states beyond a spinner**
`PageLoading` is a single centered spinner for the whole page rather than skeleton placeholders, so heavier pages (`Portal.jsx` is 176KB, `ProjectDetail.jsx` 84KB) likely have a jarring blank→full-content pop rather than a progressive reveal.

**Component library is under-leveraged**
Given a working `Badge`/`Pill`/`Button` system exists, large swaths of pages (Dashboard, AgencyBilling, Portal, AgencyLandingPageEditor) bypass it in favor of bespoke inline JSX — suggesting the design system was built early and not enforced/refactored back into later pages as the app grew (this correlates with file size: several pages are 40–176KB, hinting at organic, un-refactored growth).

---

## Bottom Line

The bones are good — real tokens, a real component kit, thoughtful nav/mobile handling — but execution discipline erodes as the app scales: heavy inline styling instead of the system's own components, and accessibility (keyboard nav, alt text, aria-labels) wasn't treated as a first-class concern.

### Priority fixes (mechanical, high-impact)
1. Replace ad hoc pill/chip inline styles with the existing `Pill`/`Badge` component.
2. Add keyboard/aria support to clickable rows and icon buttons.
3. Audit `<img>` alt text across the app.

These are relatively low-effort fixes that would meaningfully raise the polish and accessibility bar without requiring a redesign.
