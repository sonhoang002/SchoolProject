# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Campus Library is a CSC 3800 semester project (group: Son Hoang, Maximus Lang). It has two kinds of audience.

**In-product roles**, which carry equal weight for the grade and the demo:

- **Librarians** use the staff console for circulation-desk work: check-out and check-in by barcode, loans, fines and payments, patron records, catalog maintenance, and the audit trail. Administrators are librarians with an admin flag.
- **Patrons** are students, staff and community members. They use the patron portal to see their loans, due dates, renewals and fines, to download their own data, and to search the catalog.

**Evaluators**, the people who decide the outcome:

- **The course instructor, running it locally.** They clone the project, follow the README (`npm run install:all`, `npm run db:reset`, `npm run dev`), and sign in with the demo accounts.
- **The class, at a live demo.** The team presents and switches between the librarian, administrator and patron demo accounts.

## Product Purpose

A secure university library management system: a MySQL database (`campus_library`) behind an Express + TypeScript API and a React + TypeScript web app. It manages a real catalog of 103,063 titles from `dataset/BooksDatasetClean.csv`, along with copies, patrons, loans, fines, payments and an audit trail.

Success means:

- the instructor can run it from the README without help;
- every feature works in a live demo for both roles;
- the database design (3NF, constraints, triggers, procedures, least-privilege accounts) is visible in the app and documented in `docs/DATABASE.md`.

## Positioning

The database itself enforces the rules; the UI is not the only safeguard:

- **Three least-privilege MySQL accounts** (`lms_auth`, `lms_staff`, `lms_patron`), chosen per request from the signed-in role.
- **Money and circulation only through procedures.** Stored procedures run each money and circulation action in a locked transaction.
- **Triggers** make payments and fines impossible to edit or delete, even for root. They also block lending a lost or withdrawn copy, and they write the audit trail.
- **Patron isolation.** Patron procedures return only the caller's own records, using an id taken from the signed session and never from the browser.

The UI's job is to make that rigor visible and usable, not to reimplement it.

## Operating Context

- **Local setup only:** Node.js 20+ and MySQL 8.0.19+. The API runs on `:4000` and Vite on `:5173`. `npm run build && npm start` serves both from `:4000`. Nothing is deployed.
- **Demo accounts** share the password `Library#2026`. The login page has one-click buttons for each:
  - `librarian@library.example.edu`: Marcus Bell, circulation desk.
  - `admin@library.example.edu`: Grace Holloway, head librarian.
  - `patron@example.edu`: Avery Johnson, graduate student, with one overdue loan and an unpaid fine.
- **Generated circulation data.** People and circulation history come from a seeded random generator, so every `db:reset` rebuilds the same data.
- **Resetting after tests.** `npm test` writes permanent rows: payments can never be deleted. Run `npm run db:reset` afterwards for a clean demo.
- **Librarian screens:** Dashboard, Catalog, Service desk, Loans, Fines & payments, Patrons (and patron detail), Audit trail.
- **Patron screens:** My account, Search catalog.
- **Shared:** Sign in.

## Capabilities and Constraints

- **Features are fixed.** Design work changes presentation only. Routes, API contracts, database objects and behavior stay as they are unless the team explicitly decides otherwise.
- **Removed on 2026-11-30, by the user's decision:** the dashboard's 12-month circulation chart and "Most borrowed subjects" bars, and the generated colored book covers. This was part of simplifying to a black-and-white interface. The `/staff/dashboard` API still returns `monthly` and `topCategories`, but the client no longer displays them.
- **Stack in place:**
  - Front end: React 19, React Router 7, Vite, TypeScript, plain CSS (`client/src/styles.css`) with design tokens. Light theme only.
  - Server: Express 5, mysql2, zod, bcrypt, JWT HttpOnly cookie sessions, helmet CSP.
  - Tests: Vitest + Supertest, 44 tests.
- **Fonts and CSP.** Fonts load from Google Fonts (Inter only). Helmet's CSP has to keep allowing any external origin the client uses.
- **Catalog behavior:** FULLTEXT search over the whole catalog with type-ahead, and a cascading subject tree of 3,507 nodes up to 4 levels deep, loaded level by level.
- **Exports:** CSV, JSON and XML. CSV exports are protected against formula injection.
- **Errors:** sign-in errors are identical for an unknown e-mail and a wrong password, and no stack traces reach the client.
- **Deadline:** due 2026-11-30.

## Brand Commitments

- **Name:** "Campus Library". The sidebar subtitle reads "Staff console" or "Patron portal"; the login page subtitle reads "Management system".
- **Brand mark:** an open-book SVG drawn in white on a rounded black tile (`BrandMark` in `client/src/components/Layout.tsx`, also used as `favicon.svg`).
- **Black and white (user decision, 2026-11-30):** the interface is black on white in a single sans-serif typeface, light theme only. Red is reserved for problems: overdue items, money owed, errors and destructive actions, always shown with words.
- **Login copy:** the headline is "Over 100,000 titles, one well-kept shelf." The footer credits "CSC 3800 semester project".
- **Voice:** plain, factual, operational. Copy describes what the system does and enforces, and avoids marketing claims.

## Evidence on Hand

- **Real data:** the 103,063-title catalog from the supplied dataset. There are no ISBNs; the dataset has none and they must not be invented.
- **Generated data:** patrons, librarians, copies, loans, fines and payments are seeded synthetic data, not real people.
- **Documentation:** `docs/DATABASE.md` covers the ER diagram, changes from the proposal, the 3NF argument, specialty features, the security design and testing.
- **Test results:** 44 automated tests, all passing on 2026-11-23 against MySQL 8.0.46. A manual curl check measured search at about 0.2 s over 103k titles.
- **Not done yet:** a recorded click-through of every page with the three demo accounts. Do not claim it exists.
- **Do not fabricate:** there are no real users, testimonials, usage metrics or deployment. Do not invent any.

## Product Principles

1. **Show what the database enforces.** Make constraints, procedures, receipts and audit entries visible, because they are the project's main achievement.
2. **Demo-ready on a fresh run.** Every screen must make sense right after `db:reset` with the demo accounts, for someone seeing it for the first time.
3. **Both roles are first-class.** The patron portal gets the same care as the staff console.
4. **Presentation only, never behavior.** Design work must not change what the system does or weaken any security check.
5. **Honest data.** Never show invented facts (ISBNs, metrics, users). Make it clear when circulation data is seeded.
