---
name: Campus Library
description: Black-on-white staff console and patron portal where the only colour means something is wrong.
colors:
  ink: "#111111"
  ink-2: "#333333"
  muted: "#5c5c5c"
  paper: "#ffffff"
  surface-2: "#f5f5f5"
  line: "#e2e2e2"
  line-strong: "#c4c4c4"
  inverse-muted: "#c8c8c8"
  danger: "#b3261e"
  danger-soft: "#fbeceb"
typography:
  display:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.06em"
  small:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
  mono:
    fontFamily: "ui-monospace, Cascadia Code, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  sm: "6px"
  md: "8px"
  modal: "10px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "20px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "#000000"
    textColor: "{colors.paper}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.danger}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "36px"
  button-danger-solid:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "36px"
  nav-link:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
  nav-link-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
  card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "18px 20px"
  pill:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "1px 9px"
  pill-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    rounded: "{rounded.pill}"
    padding: "1px 9px"
  search-band:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "24px"
---

# Design System: Campus Library

## Overview

**Creative North Star: "The Ledger Page"**

Campus Library reads like a clean page of a circulation ledger: black ink on white paper, hairline rules for structure, and nothing else competing with the records. It is a dense Operate-mode tool for librarians at the desk and patrons checking their account, so the data carries the screen and the chrome stays quiet.

Hierarchy comes from inversion, not colour. The few things that answer "where am I" and "what do I do next" (the active nav item, the primary action, the catalog search band, the sign-in panel) are solid black with white type, so they are the only heavy shapes on any screen. Everything else is white with grey structure.

Colour is a signal, not decoration. Red appears only when something is wrong: overdue loans, money owed, errors and destructive actions, and it always arrives with words. The system is light only and uses one sans family at four sizes.

**Key Characteristics:**
- Pure white ground, near-black ink, greys only for rules and secondary text.
- Inversion as the signature: one solid black shape marks location and the next action.
- Red reserved for problems, always paired with a written label.
- One family (Inter) at 12, 14, 16 and 28px; weight and case do the rest.
- Flat at rest; shadows only on floating layers (modal, drawer, menu, toast).

## Colors

A monochrome ledger with one warning colour.

### Primary
- **Ledger Ink** (`ink`): text, headings, the active nav item, primary buttons, the catalog search band, the sign-in panel, avatars, focus outlines, checkbox accent and text selection. Hover on a primary button deepens to pure black.

### Secondary
- **Overdue Red** (`danger`): overdue counts, unpaid-fine totals, error notices and field errors, error toasts, destructive buttons. Never decorative and never alone; it always sits on or beside words that state the problem.
- **Overdue Wash** (`danger-soft`): the background of red pills, error notices and the danger-button hover. Borders on these use the red at 30-45% via `color-mix`.

### Neutral
- **Paper** (`paper`): page and surface background; cards, sidebar, inputs and modals are all the same white.
- **Shelf Grey** (`surface-2`): hover rows, ghost-button hover, neutral pills, tab counts, the patron chip, skeleton base and disabled primary buttons.
- **Hairline** (`line`): card borders, row dividers, sidebar and toolbar rules.
- **Firm Rule** (`line-strong`): input and secondary-button borders, table header underline, the scrollbar thumb.
- **Second Ink** (`ink-2`): nav link text, form labels, neutral pill text.
- **Muted Grey** (`muted`): descriptions, meta lines, table headers, placeholders. Held at AA contrast on white.
- **Inverse Muted** (`inverse-muted`): secondary text on the black search band and sign-in panel.

### Named Rules
**The Red Means Wrong Rule.** Red is used only for overdue, money owed, errors and destructive actions, and every red element carries words that say what is wrong. Status that is not a problem (on loan, waived, in repair, late-but-returned) stays neutral grey.

**The Grey Is Structure Rule.** Greys draw rules and secondary text; they never become a second accent or a tinted brand surface.

## Typography

**Body Font:** Inter (with system-ui, -apple-system, Segoe UI, Roboto, sans-serif), weights 400/500/600/700
**Mono Font:** ui-monospace (Cascadia Code, Consolas) for barcodes, card numbers and IDs

**Character:** One neutral grotesque doing every job. Size steps are few and far apart; emphasis comes from weight (500 for controls, 600 for headings and labels) and from inversion.

### Hierarchy
- **Display** (600, 28px, 1.2, -0.02em): page titles, the stat values on dashboard tiles, the book title in the drawer, the sign-in headings.
- **Title** (600, 16px, -0.01em): card headings, section headings, catalog result titles, the wordmark (700).
- **Body** (400, 14px, 1.5): table cells, forms, notices, descriptions. Controls use 500.
- **Label** (600, 12px, 0.06em, uppercase): table column headers and stat-tile labels; sidebar group names and menu sections use the same size at 0.08em in muted grey.
- **Small** (400, 12px): meta lines, hints, field errors, pager text, timestamps.

### Named Rules
**The Four Sizes Rule.** Type sizes are 12, 14, 16 and 28px and nothing else. A new screen picks one of the four.

**The Tabular Figures Rule.** Figures that line up in columns (right-aligned cells, stat values, pager, rule values, tab counts) use tabular numerals; body text does not, because Inter's tnum widens hyphens.

## Layout

A two-column shell: a 232px white sidebar with a hairline right rule, sticky at full height, beside a fluid main column padded 32px top and 36px sides. Pages open with a page head: title and one-line muted description on the left, the primary action pushed to the right.

Spacing runs on a loose 4px-based rhythm: 10px gaps inside rows, 14px between stacked blocks and stat tiles, 18-20px between columns and inside cards, 24px under the page head. Dashboard tiles sit four across, two across below 1100px. Two-column grids and the catalog's 260px filter rail collapse to one column below 1000px; form grids collapse below 640px.

Below 860px the sidebar becomes a top bar: wordmark left, avatar and sign-out right, and one non-wrapping row of nav links that scrolls sideways. The row is padded 12px at each end (scroll padding 12px start, 56px end). While links remain past the right edge, and only then, the row fades out over its last 48px; this is re-checked on scroll, on resize and once fonts have loaded. The active link is scrolled into view on every route change and again after fonts load. Group labels are hidden and main padding drops to 20px/16px. The sign-in screen splits 1.1fr black panel to 1fr form and stacks below 860px, where the decorative shelf is hidden.

## Elevation & Depth

Flat by default. Cards, tables, sidebar and toolbars are separated by 1px hairlines on the same white, with grey fills only on hover. Depth exists only for layers that float above the page: modals, the book drawer, dropdown menus, search suggestions and toasts, all sharing one shadow. Overlays dim the page with black at 40% (modal) or 30% (drawer).

### Shadow Vocabulary
- **Float** (`box-shadow: 0 12px 40px rgba(0, 0, 0, 0.16)`): modal, drawer, dropdown menu, search suggestions, toast.
- **Focus ring** (`box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.1)`): focused inputs, paired with a black border.

### Named Rules
**The Flat Page Rule.** Nothing that sits in the page flow casts a shadow. A shadow means the element floats above the page and can be dismissed.

## Shapes

Gently rounded, never pill-soft except for pills. Controls (buttons, inputs, nav links, notices, menu items) use 6px; cards, menus, toasts, the search band and demo-account buttons use 8px; modals use 10px. Pills, tab counts and the due bar are fully rounded; avatars, step numbers and status dots are circles. Borders are 1px throughout; the active tab uses a 2px black underline. The brand mark is a black rounded square with an open-book line drawing in white.

## Components

### Buttons
Plain and decisive: one black button per context, everything else outlined.
- **Shape:** gently rounded (6px), 36px tall, 14px side padding, weight 500, 16px icon with a 7px gap.
- **Primary:** Ledger Ink fill, white text; hover goes to pure black. Disabled primary turns Shelf Grey with muted text rather than fading.
- **Secondary:** white with a Firm Rule border; hover darkens the border to ink.
- **Ghost:** no border or fill; hover fills Shelf Grey.
- **Danger:** red text and a 45% red border on white; hover adds the red wash. **Solid danger** (red fill, white text) is for confirming a destructive action.
- **Sizes:** small 28px/12px text; large 44px/16px text.
- **Focus:** 2px ink outline, 2px offset (white outline inside the black search band).

### Pills
- **Style:** fully rounded, 12px weight 600, Shelf Grey fill, Second Ink text, hairline border. An optional leading dot takes the text colour.
- **Available:** white fill with an ink border, the one outlined variant.
- **Problem:** red text on the red wash with a 30% red border (overdue, owed).

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** Paper, same as the page.
- **Shadow Strategy:** none (see The Flat Page Rule).
- **Border:** 1px Hairline; a linked stat tile darkens its border to ink on hover.
- **Internal Padding:** 18px 20px body; heads are 14px 20px with a hairline underneath.

### Inputs / Fields
- **Style:** 36px tall, 1px Firm Rule border, 6px radius, white fill; large search input 46px with 16px text. Labels sit above at 12px/600 in Second Ink; hints and errors below at 12px.
- **Focus:** border turns ink with a 3px 10%-black ring.
- **Error:** red border and a red 12px message.

### Navigation
- **Sidebar links:** 14px/500 Second Ink, 18px line icons, 8px 10px padding, 6px radius. Hover fills Shelf Grey. **Active is inverted:** Ledger Ink fill with white text and icon. Groups are introduced by muted 12px uppercase labels.
- **Tabs:** muted 500 text with a 2px transparent underline; active is ink, 600, with an ink underline. Counts sit in small grey capsules.
- **Mobile:** a single horizontally scrolling row of links (7px 12px padding) under the brand row, with no visible scrollbar. A right-edge fade (`mask-image: linear-gradient(to right, #000 calc(100% - 48px), transparent)`) appears only while more links lie past the right edge, and disappears once the row is scrolled to its end. The active link is scrolled into view on route change and after fonts load.

### Tables
Column headers are 12px uppercase muted labels over a Firm Rule; rows are 14px with hairline dividers and a Shelf Grey hover. Barcodes and IDs set in mono; money and counts right-aligned in tabular figures.

### Catalog Search Band (signature)
An inverted block at the top of the catalog: Ledger Ink fill, 8px radius, 24px padding, white display title, Inverse Muted description, a white large input inside, and outlined buttons with a #666 border that brightens to white on hover. Search suggestions drop below it as a floating white menu.

### Sign-in Panel (signature)
The left half of the sign-in screen is solid ink with the wordmark, a 28px white display headline (line-height 1.15, -0.02em, at most 340px wide, balanced wrapping), Inverse Muted copy and a decorative shelf of grey book spines (14 greys from #4d4d4d to #f2f2f2) standing on a 3px white shelf rule. The right half is a plain white form with demo-account buttons outlined at 8px radius.

### Toasts and Notices
Toasts are ink with white text at 8px radius with the Float shadow; error toasts turn solid red. Notices are 6px-radius Shelf Grey blocks with an icon; error and warning notices use the red wash and red text.

## Do's and Don'ts

### Do:
- **Do** keep each screen to one inverted (black) shape per job: the active nav item, the one primary action, and on catalog or sign-in, the search band or panel.
- **Do** use red (#b3261e) only for overdue, money owed, errors and destructive actions, always next to words that say what is wrong.
- **Do** choose type from 12, 14, 16 and 28px in Inter, using weight 500/600 for emphasis.
- **Do** separate content with 1px hairlines on white; reserve the Float shadow for modals, drawers, menus, suggestions and toasts.
- **Do** set barcodes, card numbers and IDs in mono, and column figures in tabular numerals.

### Don't:
- **Don't** add a second accent colour or a tinted brand surface; status that is not a problem stays grey.
- **Don't** use red decoratively or as a bare colour code without words.
- **Don't** add a dark theme; the system is light only.
- **Don't** add a second typeface or a serif display face.
- **Don't** put shadows on cards, tiles or tables that sit in the page flow.
