# Database design notes

Working notes for the project document: the ER model, why the schema changed from the
proposal, the 3NF argument for each table, the security design, and how it was tested.
Table and column names are exactly as in `database/01_schema.sql`.

## 1. Changes from the proposal, and why

The proposal's ER diagram (Departments, Faculty, Authors, BookAuthors, Publishers, Categories,
Books, BookIssues, Fines, Payments) was adjusted to fit the real dataset and the security requirement:

| Change | Reason (from the dataset or the requirements) |
|---|---|
| `books.isbn` removed | The dataset has no ISBNs. Inventing them would be fake data. |
| `books.list_price`, `publication_month` added | The dataset provides "Price Starting With ($)" and the publish month. |
| `categories.parent_category_id` (a tree) | Dataset categories are paths such as `Fiction , Mystery & Detective , Women Sleuths` (3,507 distinct nodes, up to 4 levels). |
| `contributor_roles` table + `book_authors.role_code` | Author strings carry MARC relator codes, e.g. `Kulka, John (EDT)`: 21 different roles. |
| `book_copies` table | "Books - individual copies" mixed title facts with physical-item facts. A title can have several copies; storing title data once per copy would violate 3NF. |
| Faculty → `patrons` + `patron_types` | Borrowers include students, staff and community members. Loan period, limits and fine rates depend on the *type*, not the person. |
| `librarians` table | Needed to record who issued, returned, fined and took payments, and for staff sign-in. |
| `audit_log` table | Security requirement: a tamper-resistant history of changes. |

Data cleaning done by the seed script: non-breaking spaces and repeated whitespace collapsed
(the dataset contains both `Penguin Books` and `Penguin Books`); publishers, authors and
categories de-duplicated case- and accent-insensitively to match MySQL's `utf8mb4_0900_ai_ci`
collation; 8 blank publishers and 1,043 author-less titles stored with NULL / no contributors.

## 2. ER diagram

```mermaid
erDiagram
    DEPARTMENTS ||--o{ PATRONS : "belongs to"
    PATRON_TYPES ||--o{ PATRONS : "classifies"
    PUBLISHERS ||--o{ BOOKS : publishes
    CATEGORIES ||--o{ BOOKS : categorizes
    CATEGORIES ||--o{ CATEGORIES : "parent of"
    BOOKS ||--o{ BOOK_AUTHORS : has
    AUTHORS ||--o{ BOOK_AUTHORS : contributes
    CONTRIBUTOR_ROLES ||--o{ BOOK_AUTHORS : "role in"
    BOOKS ||--o{ BOOK_COPIES : "held as"
    BOOK_COPIES ||--o{ BOOK_ISSUES : "lent in"
    PATRONS ||--o{ BOOK_ISSUES : borrows
    LIBRARIANS ||--o{ BOOK_ISSUES : "issues / receives"
    BOOK_ISSUES ||--o{ FINES : incurs
    LIBRARIANS ||--o{ FINES : "assesses / waives"
    FINES ||--o{ PAYMENTS : "settled by"
    LIBRARIANS ||--o{ PAYMENTS : receives

    DEPARTMENTS { smallint department_id PK
                  varchar department_code UK
                  varchar department_name UK
                  varchar office_location
                  char phone_number }
    PATRON_TYPES { tinyint patron_type_id PK
                   varchar type_name UK
                   tinyint loan_period_days
                   tinyint max_active_loans
                   tinyint max_renewals
                   decimal daily_fine_rate
                   decimal max_overdue_fine }
    PATRONS { int patron_id PK
              tinyint patron_type_id FK
              smallint department_id FK
              char library_card UK
              varchar first_name
              varchar last_name
              varchar email UK
              char phone_number
              varchar password_hash
              boolean is_active
              date joined_on }
    LIBRARIANS { smallint librarian_id PK
                 char employee_number UK
                 varchar first_name
                 varchar last_name
                 varchar email UK
                 varchar password_hash
                 boolean is_admin
                 boolean is_active
                 date hired_on }
    PUBLISHERS { int publisher_id PK
                 varchar publisher_name UK }
    CATEGORIES { smallint category_id PK
                 smallint parent_category_id FK
                 varchar category_name }
    AUTHORS { int author_id PK
              varchar last_name
              varchar first_name }
    CONTRIBUTOR_ROLES { char role_code PK
                        varchar role_name UK }
    BOOKS { int book_id PK
            varchar title
            text book_description
            int publisher_id FK
            smallint category_id FK
            decimal list_price
            smallint publication_year
            tinyint publication_month
            datetime added_on }
    BOOK_AUTHORS { int book_id PK,FK
                   int author_id PK,FK
                   char role_code PK,FK
                   tinyint author_order }
    BOOK_COPIES { int copy_id PK
                  int book_id FK
                  char barcode UK
                  varchar shelf_location
                  date acquired_on
                  enum copy_condition
                  enum inventory_status }
    BOOK_ISSUES { int issue_id PK
                  int copy_id FK
                  int patron_id FK
                  smallint issued_by_librarian_id FK
                  smallint returned_to_librarian_id FK
                  datetime issued_at
                  date due_date
                  datetime returned_at
                  tinyint renewal_count }
    FINES { int fine_id PK
            int issue_id FK
            enum fine_type
            decimal amount
            datetime assessed_at
            smallint assessed_by_librarian_id FK
            decimal waived_amount
            smallint waived_by_librarian_id FK
            varchar waiver_reason }
    PAYMENTS { int payment_id PK
               int fine_id FK
               decimal amount
               enum payment_method
               char receipt_number UK
               datetime paid_at
               smallint received_by_librarian_id FK }
    AUDIT_LOG { bigint audit_id PK
                varchar table_name
                int record_id
                enum action
                varchar details
                varchar app_user
                varchar db_user
                datetime changed_at }
```

`audit_log` intentionally has no foreign keys: it must keep entries about rows that were later deleted.
`categories.parent_key` and `book_issues.open_copy_id` are generated columns (derived, never written)
used only to enforce uniqueness.

## 3. Normalization (3NF / BCNF)

Method for every table: (1) **1NF**: every column is atomic and there are no repeating groups;
(2) list the functional dependencies (FDs); (3) **2NF**: no non-key attribute depends on part of a
composite key; (4) **3NF**: no non-key attribute depends on another non-key attribute (no transitive
dependency); (5) **BCNF**: every determinant is a candidate key.

1NF across the schema: the dataset's multi-valued fields were split. The `Authors` string became
rows in `book_authors`, and the `Category` path became rows in `categories`. Phone numbers are
stored as 10 digits only, and names as separate first/last columns.

| Table | Candidate keys | Non-trivial FDs | Result |
|---|---|---|---|
| departments | department_id; department_code; department_name | each key → all other columns | BCNF |
| patron_types | patron_type_id; type_name | key → loan rules | BCNF |
| patrons | patron_id; library_card; email | each key → all columns. Loan rules are **not** stored here (they would depend on patron_type_id, a transitive dependency); they live in patron_types | BCNF |
| librarians | librarian_id; employee_number; email | key → all columns | BCNF |
| publishers | publisher_id; publisher_name | key → name | BCNF |
| categories | category_id; (parent_category_id, category_name) | key → parent, name. The full path is *not* stored; it is computed by the recursive view `v_category_paths` | BCNF |
| authors | author_id | author_id → names | BCNF (two people may share a name, so names are not a key) |
| contributor_roles | role_code; role_name | code → name | BCNF |
| books | book_id | book_id → title, description, publisher_id, category_id, price, year, month. Publisher name and category name are **not** stored here; they come from their own tables | BCNF |
| book_authors | (book_id, author_id, role_code); (book_id, author_order) | composite key → author_order. author_order depends on the whole key (a person's position on that book), not on book_id or author_id alone, so 2NF holds | BCNF |
| book_copies | copy_id; barcode | key → book_id, shelf, condition, status. Title data is not repeated per copy | BCNF |
| book_issues | issue_id | issue_id → copy, patron, librarians, dates, renewals. due_date is a recorded fact that changes with renewals, not derivable from issued_at alone | BCNF |
| fines | fine_id; (issue_id, fine_type) | key → amount, waiver fields. The patron is reached through issue_id, not stored again | BCNF |
| payments | payment_id; receipt_number | key → fine, amount, method, time, librarian | BCNF |
| audit_log | audit_id | audit_id → all columns | BCNF |

Balances, overdue days and accrued fines are never stored. They are computed in views
(`v_fine_balances`, `v_open_loans`, `v_patron_summary`), so they can never disagree with the facts.

## 4. Specialty features

- **Views**: `v_category_paths` (recursive CTE), `v_copy_status`, `v_fine_balances`, `v_open_loans`, `v_patron_summary`.
- **Stored function**: `fn_patron_balance`.
- **Stored procedures**: `sp_checkout`, `sp_return` (automatic overdue and damage fines), `sp_renew`,
  `sp_mark_lost`, `sp_pay_fine` (receipt numbers), `sp_waive_fine`, and the patron self-service
  `sp_patron_profile`, `sp_patron_loans`, `sp_patron_fines`, `sp_patron_renew`. Each runs in its own
  transaction with row locks (`SELECT … FOR UPDATE`).
- **Triggers** (21): integrity (no lending of lost or withdrawn copies; no status change while on loan;
  no overpayment; payments and fines can never be edited away or deleted; a fine cannot drop below
  what is already paid) and auditing (inserts, updates and deletes on books, copies, patrons, loans,
  fines and payments).
- **Constraints**: CHECK constraints (phone and e-mail format, barcode and card formats, date order,
  amounts), a generated-column UNIQUE index for "one open loan per copy", ENUM domains, and FOREIGN KEYs
  with RESTRICT, CASCADE (book → book_authors) or SET NULL (department) chosen per relationship.
- **FULLTEXT index** on books(title, book_description) for boolean-mode search.
- **Roles and account policies**: `CREATE ROLE`, column-level `GRANT`s, `FAILED_LOGIN_ATTEMPTS` and `PASSWORD_LOCK_TIME`.

## 5. Security design

| Account / role | Can | Cannot |
|---|---|---|
| `lms_auth` (`lms_role_auth`) | read e-mail, password hash, name, active flag | read anything else |
| `lms_staff` (`lms_role_staff`) | read operational data; edit catalog and patrons; run circulation and money procedures | read any password hash; INSERT/UPDATE/DELETE loans, fines, payments, audit_log directly; change the schema |
| `lms_patron` (`lms_role_patron`) | read the public catalog and copy availability; run `sp_patron_*` with their own id | read loans, fines, or other patrons' data; run staff procedures |
| `lms_role_admin` | everything in `campus_library` (for a human DBA) | not given to the application |

The web application picks the account per request from the signed-in user's role. The patron id
passed to `sp_patron_*` comes from the signed session cookie, never from the browser.

## 6. Testing (what was run)

`npm test` runs 44 automated tests (all passing on 2026-11-23 against MySQL 8.0.46):

- **Unit (11)**: author-string parsing (roles, "and", "Jr.", corporate names), SQL file splitting,
  search-query sanitizing, CSV/XML escaping and formula-injection protection.
- **API end-to-end (22)**: sign-in and identical error messages, cookie flags, 401/403 role checks,
  forged token, cross-site/non-JSON write blocking, full-text and subtree category search, input
  validation, exports in all three formats, patron registration, checkout, double-checkout refusal,
  audit attribution, renew, return, damage fine, overpayment refusal, payment receipt, history-protected
  delete, patron isolation (cannot renew another patron's loan or an overdue loan).
- **Database (11)**: each MySQL account is denied what it should be (error 1142/1143/1370), CHECK
  constraints, the one-open-loan rule, the lost-copy trigger, payment/fine immutability even for root,
  fine-balance consistency, and no orphaned categories.

Manual checks: the API endpoints were exercised with curl (sign-in, search timing ~0.2 s over 103k titles,
dashboard, patron procedures). A recorded click-through of every page in the browser with the three
demo accounts is still to be done and written up by the team.
