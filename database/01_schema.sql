DROP DATABASE IF EXISTS campus_library;
CREATE DATABASE campus_library
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE campus_library;

CREATE TABLE departments (
    department_id   SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
    department_code VARCHAR(10)  NOT NULL,
    department_name VARCHAR(100) NOT NULL,
    office_location VARCHAR(100) NULL,
    phone_number    CHAR(10)     NULL,
    CONSTRAINT pk_departments PRIMARY KEY (department_id),
    CONSTRAINT uq_departments_code UNIQUE (department_code),
    CONSTRAINT uq_departments_name UNIQUE (department_name),
    CONSTRAINT chk_departments_code CHECK (department_code REGEXP '^[A-Z]{2,10}$'),
    CONSTRAINT chk_departments_phone
        CHECK (phone_number IS NULL OR phone_number REGEXP '^[2-9][0-9]{9}$')
) ENGINE = InnoDB;

CREATE TABLE patron_types (
    patron_type_id   TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
    type_name        VARCHAR(40)  NOT NULL,
    loan_period_days TINYINT UNSIGNED NOT NULL,
    max_active_loans TINYINT UNSIGNED NOT NULL,
    max_renewals     TINYINT UNSIGNED NOT NULL,
    daily_fine_rate  DECIMAL(5, 2) NOT NULL,
    max_overdue_fine DECIMAL(6, 2) NOT NULL,
    CONSTRAINT pk_patron_types PRIMARY KEY (patron_type_id),
    CONSTRAINT uq_patron_types_name UNIQUE (type_name),
    CONSTRAINT chk_patron_types_period CHECK (loan_period_days BETWEEN 1 AND 180),
    CONSTRAINT chk_patron_types_loans CHECK (max_active_loans BETWEEN 1 AND 100),
    CONSTRAINT chk_patron_types_renewals CHECK (max_renewals <= 10),
    CONSTRAINT chk_patron_types_rate CHECK (daily_fine_rate >= 0),
    CONSTRAINT chk_patron_types_cap CHECK (max_overdue_fine >= 0)
) ENGINE = InnoDB;

CREATE TABLE patrons (
    patron_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    patron_type_id TINYINT UNSIGNED NOT NULL,
    department_id  SMALLINT UNSIGNED NULL,
    library_card   CHAR(9)      NOT NULL,
    first_name     VARCHAR(60)  NOT NULL,
    last_name      VARCHAR(60)  NOT NULL,
    email          VARCHAR(254) NOT NULL,
    phone_number   CHAR(10)     NULL,
    password_hash  VARCHAR(100) NOT NULL,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    joined_on      DATE         NOT NULL DEFAULT (CURRENT_DATE),
    CONSTRAINT pk_patrons PRIMARY KEY (patron_id),
    CONSTRAINT uq_patrons_card UNIQUE (library_card),
    CONSTRAINT uq_patrons_email UNIQUE (email),
    CONSTRAINT chk_patrons_card CHECK (library_card REGEXP '^P[0-9]{8}$'),
    CONSTRAINT chk_patrons_first CHECK (CHAR_LENGTH(TRIM(first_name)) > 0),
    CONSTRAINT chk_patrons_last CHECK (CHAR_LENGTH(TRIM(last_name)) > 0),
    CONSTRAINT chk_patrons_email
        CHECK (email REGEXP '^[^@[:space:]]+@[^@[:space:]]+\\.[a-z]{2,}$'),
    CONSTRAINT chk_patrons_phone
        CHECK (phone_number IS NULL OR phone_number REGEXP '^[2-9][0-9]{9}$'),
    CONSTRAINT fk_patrons_type FOREIGN KEY (patron_type_id)
        REFERENCES patron_types (patron_type_id) ON DELETE RESTRICT,
    CONSTRAINT fk_patrons_department FOREIGN KEY (department_id)
        REFERENCES departments (department_id) ON DELETE SET NULL,
    INDEX idx_patrons_name (last_name, first_name)
) ENGINE = InnoDB;

CREATE TABLE librarians (
    librarian_id    SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
    employee_number CHAR(7)      NOT NULL,
    first_name      VARCHAR(60)  NOT NULL,
    last_name       VARCHAR(60)  NOT NULL,
    email           VARCHAR(254) NOT NULL,
    password_hash   VARCHAR(100) NOT NULL,
    is_admin        BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    hired_on        DATE         NOT NULL,
    CONSTRAINT pk_librarians PRIMARY KEY (librarian_id),
    CONSTRAINT uq_librarians_employee UNIQUE (employee_number),
    CONSTRAINT uq_librarians_email UNIQUE (email),
    CONSTRAINT chk_librarians_employee CHECK (employee_number REGEXP '^LIB[0-9]{4}$'),
    CONSTRAINT chk_librarians_email
        CHECK (email REGEXP '^[^@[:space:]]+@[^@[:space:]]+\\.[a-z]{2,}$')
) ENGINE = InnoDB;

CREATE TABLE publishers (
    publisher_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    publisher_name VARCHAR(150) NOT NULL,
    CONSTRAINT pk_publishers PRIMARY KEY (publisher_id),
    CONSTRAINT uq_publishers_name UNIQUE (publisher_name),
    CONSTRAINT chk_publishers_name CHECK (CHAR_LENGTH(TRIM(publisher_name)) > 0)
) ENGINE = InnoDB;

CREATE TABLE categories (
    category_id        SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
    parent_category_id SMALLINT UNSIGNED NULL,
    category_name      VARCHAR(100) NOT NULL,
    parent_key SMALLINT UNSIGNED
        GENERATED ALWAYS AS (COALESCE(parent_category_id, 0)) STORED,
    CONSTRAINT pk_categories PRIMARY KEY (category_id),
    CONSTRAINT uq_categories_sibling_name UNIQUE (parent_key, category_name),
    CONSTRAINT chk_categories_name CHECK (CHAR_LENGTH(TRIM(category_name)) > 0),
    CONSTRAINT fk_categories_parent FOREIGN KEY (parent_category_id)
        REFERENCES categories (category_id) ON DELETE RESTRICT,
    INDEX idx_categories_parent (parent_category_id)
) ENGINE = InnoDB;

CREATE TABLE authors (
    author_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    last_name  VARCHAR(150) NOT NULL,
    first_name VARCHAR(100) NULL,
    CONSTRAINT pk_authors PRIMARY KEY (author_id),
    CONSTRAINT chk_authors_last CHECK (CHAR_LENGTH(TRIM(last_name)) > 0),
    INDEX idx_authors_name (last_name, first_name)
) ENGINE = InnoDB;

CREATE TABLE contributor_roles (
    role_code   CHAR(3)     NOT NULL,
    role_name   VARCHAR(40) NOT NULL,
    CONSTRAINT pk_contributor_roles PRIMARY KEY (role_code),
    CONSTRAINT uq_contributor_roles_name UNIQUE (role_name),
    CONSTRAINT chk_contributor_roles_code CHECK (role_code REGEXP '^[A-Z]{3}$')
) ENGINE = InnoDB;

CREATE TABLE books (
    book_id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
    title             VARCHAR(300) NOT NULL,
    book_description  TEXT NULL,
    publisher_id      INT UNSIGNED NULL,
    category_id       SMALLINT UNSIGNED NULL,
    list_price        DECIMAL(7, 2) NOT NULL,
    publication_year  SMALLINT UNSIGNED NULL,
    publication_month TINYINT UNSIGNED NULL,
    added_on          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_books PRIMARY KEY (book_id),
    CONSTRAINT chk_books_title CHECK (CHAR_LENGTH(TRIM(title)) > 0),
    CONSTRAINT chk_books_price CHECK (list_price >= 0),
    CONSTRAINT chk_books_year
        CHECK (publication_year IS NULL OR publication_year BETWEEN 1450 AND 2100),
    CONSTRAINT chk_books_month
        CHECK (publication_month IS NULL OR publication_month BETWEEN 1 AND 12),
    CONSTRAINT chk_books_month_needs_year
        CHECK (publication_month IS NULL OR publication_year IS NOT NULL),
    CONSTRAINT fk_books_publisher FOREIGN KEY (publisher_id)
        REFERENCES publishers (publisher_id) ON DELETE RESTRICT,
    CONSTRAINT fk_books_category FOREIGN KEY (category_id)
        REFERENCES categories (category_id) ON DELETE RESTRICT,
    INDEX idx_books_title (title),
    INDEX idx_books_year (publication_year),
    FULLTEXT INDEX ftx_books_title_description (title, book_description)
) ENGINE = InnoDB;

CREATE TABLE book_authors (
    book_id      INT UNSIGNED NOT NULL,
    author_id    INT UNSIGNED NOT NULL,
    role_code    CHAR(3) NOT NULL DEFAULT 'AUT',
    author_order TINYINT UNSIGNED NOT NULL,
    CONSTRAINT pk_book_authors PRIMARY KEY (book_id, author_id, role_code),
    CONSTRAINT uq_book_authors_order UNIQUE (book_id, author_order),
    CONSTRAINT chk_book_authors_order CHECK (author_order > 0),
    CONSTRAINT fk_book_authors_book FOREIGN KEY (book_id)
        REFERENCES books (book_id) ON DELETE CASCADE,
    CONSTRAINT fk_book_authors_author FOREIGN KEY (author_id)
        REFERENCES authors (author_id) ON DELETE RESTRICT,
    CONSTRAINT fk_book_authors_role FOREIGN KEY (role_code)
        REFERENCES contributor_roles (role_code) ON DELETE RESTRICT,
    INDEX idx_book_authors_author (author_id)
) ENGINE = InnoDB;

CREATE TABLE book_copies (
    copy_id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    book_id          INT UNSIGNED NOT NULL,
    barcode          CHAR(11)     NOT NULL,
    shelf_location   VARCHAR(20)  NOT NULL,
    acquired_on      DATE         NOT NULL,
    copy_condition   ENUM('NEW', 'GOOD', 'WORN', 'DAMAGED') NOT NULL DEFAULT 'NEW',
    inventory_status ENUM('ACTIVE', 'MAINTENANCE', 'LOST', 'WITHDRAWN')
                     NOT NULL DEFAULT 'ACTIVE',
    CONSTRAINT pk_book_copies PRIMARY KEY (copy_id),
    CONSTRAINT uq_book_copies_barcode UNIQUE (barcode),
    CONSTRAINT chk_book_copies_barcode CHECK (barcode REGEXP '^310[0-9]{8}$'),
    CONSTRAINT chk_book_copies_shelf CHECK (CHAR_LENGTH(TRIM(shelf_location)) > 0),
    CONSTRAINT fk_book_copies_book FOREIGN KEY (book_id)
        REFERENCES books (book_id) ON DELETE RESTRICT,
    INDEX idx_book_copies_book_status (book_id, inventory_status)
) ENGINE = InnoDB;

CREATE TABLE book_issues (
    issue_id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
    copy_id                  INT UNSIGNED NOT NULL,
    patron_id                INT UNSIGNED NOT NULL,
    issued_by_librarian_id   SMALLINT UNSIGNED NOT NULL,
    returned_to_librarian_id SMALLINT UNSIGNED NULL,
    issued_at                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    due_date                 DATE NOT NULL,
    returned_at              DATETIME NULL,
    renewal_count            TINYINT UNSIGNED NOT NULL DEFAULT 0,
    open_copy_id INT UNSIGNED
        GENERATED ALWAYS AS (IF(returned_at IS NULL, copy_id, NULL)) STORED,
    CONSTRAINT pk_book_issues PRIMARY KEY (issue_id),
    CONSTRAINT uq_book_issues_open_copy UNIQUE (open_copy_id),
    CONSTRAINT chk_book_issues_due CHECK (due_date > DATE(issued_at)),
    CONSTRAINT chk_book_issues_return CHECK (returned_at IS NULL OR returned_at >= issued_at),
    CONSTRAINT chk_book_issues_return_staff CHECK (
        (returned_at IS NULL AND returned_to_librarian_id IS NULL)
        OR (returned_at IS NOT NULL AND returned_to_librarian_id IS NOT NULL)),
    CONSTRAINT fk_book_issues_copy FOREIGN KEY (copy_id)
        REFERENCES book_copies (copy_id) ON DELETE RESTRICT,
    CONSTRAINT fk_book_issues_patron FOREIGN KEY (patron_id)
        REFERENCES patrons (patron_id) ON DELETE RESTRICT,
    CONSTRAINT fk_book_issues_issued_by FOREIGN KEY (issued_by_librarian_id)
        REFERENCES librarians (librarian_id) ON DELETE RESTRICT,
    CONSTRAINT fk_book_issues_returned_to FOREIGN KEY (returned_to_librarian_id)
        REFERENCES librarians (librarian_id) ON DELETE RESTRICT,
    INDEX idx_book_issues_patron (patron_id, returned_at),
    INDEX idx_book_issues_due (returned_at, due_date),
    INDEX idx_book_issues_issued_at (issued_at)
) ENGINE = InnoDB;

CREATE TABLE fines (
    fine_id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    issue_id                 INT UNSIGNED NOT NULL,
    fine_type                ENUM('OVERDUE', 'DAMAGE', 'LOST') NOT NULL,
    amount                   DECIMAL(7, 2) NOT NULL,
    assessed_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    assessed_by_librarian_id SMALLINT UNSIGNED NOT NULL,
    waived_amount            DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
    waived_by_librarian_id   SMALLINT UNSIGNED NULL,
    waiver_reason            VARCHAR(255) NULL,
    CONSTRAINT pk_fines PRIMARY KEY (fine_id),
    CONSTRAINT uq_fines_issue_type UNIQUE (issue_id, fine_type),
    CONSTRAINT chk_fines_amount CHECK (amount > 0),
    CONSTRAINT chk_fines_waived CHECK (waived_amount >= 0 AND waived_amount <= amount),
    CONSTRAINT chk_fines_waiver_details CHECK (
        (waived_amount = 0 AND waived_by_librarian_id IS NULL AND waiver_reason IS NULL)
        OR (waived_amount > 0 AND waived_by_librarian_id IS NOT NULL
            AND CHAR_LENGTH(TRIM(waiver_reason)) > 0)),
    CONSTRAINT fk_fines_issue FOREIGN KEY (issue_id)
        REFERENCES book_issues (issue_id) ON DELETE RESTRICT,
    CONSTRAINT fk_fines_assessed_by FOREIGN KEY (assessed_by_librarian_id)
        REFERENCES librarians (librarian_id) ON DELETE RESTRICT,
    CONSTRAINT fk_fines_waived_by FOREIGN KEY (waived_by_librarian_id)
        REFERENCES librarians (librarian_id) ON DELETE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE payments (
    payment_id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
    fine_id                  INT UNSIGNED NOT NULL,
    amount                   DECIMAL(7, 2) NOT NULL,
    payment_method           ENUM('CASH', 'CARD', 'CHECK', 'ONLINE') NOT NULL,
    receipt_number           CHAR(12) NOT NULL,
    paid_at                  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    received_by_librarian_id SMALLINT UNSIGNED NOT NULL,
    CONSTRAINT pk_payments PRIMARY KEY (payment_id),
    CONSTRAINT uq_payments_receipt UNIQUE (receipt_number),
    CONSTRAINT chk_payments_amount CHECK (amount > 0),
    CONSTRAINT chk_payments_receipt CHECK (receipt_number REGEXP '^RCPT[0-9]{8}$'),
    CONSTRAINT fk_payments_fine FOREIGN KEY (fine_id)
        REFERENCES fines (fine_id) ON DELETE RESTRICT,
    CONSTRAINT fk_payments_received_by FOREIGN KEY (received_by_librarian_id)
        REFERENCES librarians (librarian_id) ON DELETE RESTRICT,
    INDEX idx_payments_fine (fine_id),
    INDEX idx_payments_paid_at (paid_at)
) ENGINE = InnoDB;

CREATE TABLE audit_log (
    audit_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    table_name  VARCHAR(40)  NOT NULL,
    record_id   INT UNSIGNED NOT NULL,
    action      ENUM('INSERT', 'UPDATE', 'DELETE') NOT NULL,
    details     VARCHAR(500) NULL,
    app_user    VARCHAR(60)  NULL,
    db_user     VARCHAR(100) NOT NULL,
    changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_audit_log PRIMARY KEY (audit_id),
    INDEX idx_audit_log_changed_at (changed_at),
    INDEX idx_audit_log_record (table_name, record_id)
) ENGINE = InnoDB;
