---
version: 1
slug: "client-src-app-tsx"
primary_target: "client/src/App.tsx"
related_targets: ["client/src/styles.css"]
---

# Campus Library web app (staff console + patron portal)

Scope: every screen of the React client (sign-in, dashboard, catalog, service desk, loans, fines, patrons, patron detail, audit trail, my account). Mode: Operate.

Audience/job: librarians running circulation and patrons checking their account; judged by the CSC 3800 instructor (runs it locally) and the class (live demo).

Constraints: presentation only except the two removals the user approved on 2026-11-30 (dashboard charts; generated book covers). Routes, API, database and all other behaviour unchanged. Light theme only.

## Direction contract

THESIS: A plain black-on-white working tool where the only colour on screen means "something is wrong". It refuses the category default of a branded tinted shell, gradient hero, chart tiles and decorative covers.

OWN-WORLD: Pure white ground, near-black ink (#111), greys only for structure (hairline rules, muted secondary text at AA or better). One sans family (Inter) at four sizes. Red (#b3261e) reserved for overdue, owed fines, errors and destructive actions, always with words. Black filled buttons; outlined secondary buttons; neutral pills. Signature move: inversion. The active nav item, primary actions, the sign-in panel and the catalog search band are solid black with white type, so "where am I / what do I do" is the only heavy shape on any screen.

STORY: The visitor sees at once where they are and what needs attention (red counts), finds a book, checks an item out or in, and settles fines, without anything competing with the data.

FIRST VIEWPORT: White sidebar with a hairline right rule, wordmark top-left, nav below with the active item inverted to black. Main area: page title, one-line description, primary action top-right in black. Dashboard: four number tiles (overdue in red when non-zero), then "Due back today" and "Recent activity" side by side.

FORM: pinned by the user ("remove the graph and stuff, remove the fluff, and maybe make it just black and white"; answers: remove dashboard charts and fake covers, B&W plus red for problems, light only, one sans). seed: none (pinned)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
