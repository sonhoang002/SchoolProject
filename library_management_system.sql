-- Library Management System
-- CSC 3800 semester project
-- Target database: MySQL 8.0.16 or newer
--
-- This file creates database objects only. It does not insert sample data.
-- Run it with an account that can create databases, roles, tables, views,
-- triggers, and grants.

CREATE DATABASE IF NOT EXISTS library_management_system
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE library_management_system;

-- ============================================================
-- People and university organization
-- ============================================================

CREATE TABLE departments (
    department_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    department_code VARCHAR(20) NOT NULL,
    department_name VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_departments PRIMARY KEY (department_id),
    CONSTRAINT uq_departments_code UNIQUE (department_code),
    CONSTRAINT uq_departments_name UNIQUE (department_name),
    CONSTRAINT chk_departments_code_not_blank
        CHECK (CHAR_LENGTH(TRIM(department_code)) > 0),
    CONSTRAINT chk_departments_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(department_name)) > 0)
) ENGINE = InnoDB;

CREATE TABLE librarians (
    librarian_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    employee_number VARCHAR(30) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_librarians PRIMARY KEY (librarian_id),
    CONSTRAINT uq_librarians_employee_number UNIQUE (employee_number),
    CONSTRAINT uq_librarians_email UNIQUE (email),
    CONSTRAINT chk_librarians_first_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(first_name)) > 0),
    CONSTRAINT chk_librarians_last_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(last_name)) > 0),
    CONSTRAINT chk_librarians_email_not_blank
        CHECK (CHAR_LENGTH(TRIM(email)) > 0),
    CONSTRAINT chk_librarians_password_hash_not_blank
        CHECK (CHAR_LENGTH(TRIM(password_hash)) > 0),
    INDEX idx_librarians_name (last_name, first_name)
) ENGINE = InnoDB;

CREATE TABLE faculty (
    faculty_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    department_id INT UNSIGNED NOT NULL,
    university_id VARCHAR(30) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    phone_number CHAR(10) NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_faculty PRIMARY KEY (faculty_id),
    CONSTRAINT uq_faculty_university_id UNIQUE (university_id),
    CONSTRAINT uq_faculty_email UNIQUE (email),
    CONSTRAINT chk_faculty_first_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(first_name)) > 0),
    CONSTRAINT chk_faculty_last_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(last_name)) > 0),
    CONSTRAINT chk_faculty_email_not_blank
        CHECK (CHAR_LENGTH(TRIM(email)) > 0),
    CONSTRAINT chk_faculty_phone_number
        CHECK (
            phone_number IS NULL
            OR phone_number REGEXP '^[0-9]{10}$'
        ),
    CONSTRAINT chk_faculty_password_hash_not_blank
        CHECK (CHAR_LENGTH(TRIM(password_hash)) > 0),
    CONSTRAINT fk_faculty_department
        FOREIGN KEY (department_id)
        REFERENCES departments (department_id)
        ON DELETE RESTRICT,
    INDEX idx_faculty_name (last_name, first_name),
    INDEX idx_faculty_department (department_id)
) ENGINE = InnoDB;

-- ============================================================
-- Catalog
-- ============================================================

CREATE TABLE authors (
    author_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    first_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_authors PRIMARY KEY (author_id),
    CONSTRAINT chk_authors_first_name_not_blank
        CHECK (
            first_name IS NULL
            OR CHAR_LENGTH(TRIM(first_name)) > 0
        ),
    CONSTRAINT chk_authors_last_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(last_name)) > 0),
    INDEX idx_authors_name (last_name, first_name)
) ENGINE = InnoDB;

CREATE TABLE publishers (
    publisher_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    publisher_name VARCHAR(200) NOT NULL,
    website_url VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_publishers PRIMARY KEY (publisher_id),
    CONSTRAINT uq_publishers_name UNIQUE (publisher_name),
    CONSTRAINT chk_publishers_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(publisher_name)) > 0)
) ENGINE = InnoDB;

CREATE TABLE categories (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    category_name VARCHAR(100) NOT NULL,
    category_description VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_categories PRIMARY KEY (category_id),
    CONSTRAINT uq_categories_name UNIQUE (category_name),
    CONSTRAINT chk_categories_name_not_blank
        CHECK (CHAR_LENGTH(TRIM(category_name)) > 0)
) ENGINE = InnoDB;

-- One row represents one title/edition, not one physical copy. Keeping title
-- information here avoids repeating it whenever the library owns two copies.
CREATE TABLE books (
    book_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    publisher_id INT UNSIGNED NOT NULL,
    primary_category_id INT UNSIGNED NOT NULL,
    isbn VARCHAR(13) NOT NULL,
    title VARCHAR(255) NOT NULL,
    edition VARCHAR(50) NULL,
    publication_year SMALLINT UNSIGNED NULL,
    page_count SMALLINT UNSIGNED NULL,
    language_code CHAR(2) NOT NULL DEFAULT 'en',
    book_description TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_books PRIMARY KEY (book_id),
    CONSTRAINT uq_books_isbn UNIQUE (isbn),
    CONSTRAINT chk_books_isbn
        CHECK (
            (CHAR_LENGTH(isbn) = 10 AND isbn REGEXP '^[0-9]{9}[0-9X]$')
            OR (CHAR_LENGTH(isbn) = 13 AND isbn REGEXP '^[0-9]{13}$')
        ),
    CONSTRAINT chk_books_title_not_blank
        CHECK (CHAR_LENGTH(TRIM(title)) > 0),
    CONSTRAINT chk_books_publication_year
        CHECK (
            publication_year IS NULL
            OR publication_year BETWEEN 1000 AND 9999
        ),
    CONSTRAINT chk_books_page_count
        CHECK (page_count IS NULL OR page_count > 0),
    CONSTRAINT chk_books_language_code
        CHECK (language_code REGEXP '^[a-z]{2}$'),
    CONSTRAINT fk_books_publisher
        FOREIGN KEY (publisher_id)
        REFERENCES publishers (publisher_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_books_primary_category
        FOREIGN KEY (primary_category_id)
        REFERENCES categories (category_id)
        ON DELETE RESTRICT,
    INDEX idx_books_title (title),
    INDEX idx_books_publisher (publisher_id),
    INDEX idx_books_primary_category (primary_category_id),
    FULLTEXT INDEX ftx_books_search (title, book_description)
) ENGINE = InnoDB;

-- A junction table is required because one book can have several authors and
-- one author can write several books.
CREATE TABLE book_authors (
    book_id BIGINT UNSIGNED NOT NULL,
    author_id INT UNSIGNED NOT NULL,
    author_order TINYINT UNSIGNED NOT NULL DEFAULT 1,
    CONSTRAINT pk_book_authors PRIMARY KEY (book_id, author_id),
    CONSTRAINT uq_book_authors_order UNIQUE (book_id, author_order),
    CONSTRAINT chk_book_authors_order CHECK (author_order > 0),
    CONSTRAINT fk_book_authors_book
        FOREIGN KEY (book_id)
        REFERENCES books (book_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_book_authors_author
        FOREIGN KEY (author_id)
        REFERENCES authors (author_id)
        ON DELETE RESTRICT,
    INDEX idx_book_authors_author (author_id)
) ENGINE = InnoDB;

-- A row in book_copies is a physical item that can be checked out.
CREATE TABLE book_copies (
    copy_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    book_id BIGINT UNSIGNED NOT NULL,
    barcode VARCHAR(50) NOT NULL,
    acquired_on DATE NULL,
    purchase_price DECIMAL(10, 2) NULL,
    shelf_location VARCHAR(50) NOT NULL,
    copy_condition VARCHAR(20) NOT NULL DEFAULT 'GOOD',
    inventory_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_book_copies PRIMARY KEY (copy_id),
    CONSTRAINT uq_book_copies_barcode UNIQUE (barcode),
    CONSTRAINT chk_book_copies_barcode_not_blank
        CHECK (CHAR_LENGTH(TRIM(barcode)) > 0),
    CONSTRAINT chk_book_copies_purchase_price
        CHECK (purchase_price IS NULL OR purchase_price >= 0),
    CONSTRAINT chk_book_copies_shelf_location_not_blank
        CHECK (CHAR_LENGTH(TRIM(shelf_location)) > 0),
    CONSTRAINT chk_book_copies_condition
        CHECK (
            copy_condition IN ('NEW', 'GOOD', 'WORN', 'DAMAGED')
        ),
    CONSTRAINT chk_book_copies_inventory_status
        CHECK (
            inventory_status IN (
                'ACTIVE',
                'LOST',
                'WITHDRAWN',
                'MAINTENANCE'
            )
        ),
    CONSTRAINT fk_book_copies_book
        FOREIGN KEY (book_id)
        REFERENCES books (book_id)
        ON DELETE RESTRICT,
    INDEX idx_book_copies_book (book_id),
    INDEX idx_book_copies_status (inventory_status)
) ENGINE = InnoDB;

-- ============================================================
-- Circulation, fines, and payments
-- ============================================================

CREATE TABLE book_issues (
    issue_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    copy_id BIGINT UNSIGNED NOT NULL,
    faculty_id INT UNSIGNED NOT NULL,
    issued_by_librarian_id INT UNSIGNED NOT NULL,
    returned_to_librarian_id INT UNSIGNED NULL,
    checked_out_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    due_at DATETIME NOT NULL,
    returned_at DATETIME NULL,
    renewal_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
    -- NULL values do not conflict in a UNIQUE index. Therefore, this generated
    -- column allows old returned loans while preventing two active loans for
    -- the same physical copy.
    active_copy_id BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            CASE
                WHEN returned_at IS NULL THEN copy_id
                ELSE NULL
            END
        ) STORED,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_book_issues PRIMARY KEY (issue_id),
    CONSTRAINT uq_book_issues_one_active_copy UNIQUE (active_copy_id),
    CONSTRAINT chk_book_issues_due_after_checkout
        CHECK (due_at > checked_out_at),
    CONSTRAINT chk_book_issues_return_after_checkout
        CHECK (
            returned_at IS NULL
            OR returned_at >= checked_out_at
        ),
    CONSTRAINT chk_book_issues_return_librarian
        CHECK (
            (returned_at IS NULL AND returned_to_librarian_id IS NULL)
            OR
            (returned_at IS NOT NULL AND returned_to_librarian_id IS NOT NULL)
        ),
    CONSTRAINT chk_book_issues_renewal_count
        CHECK (renewal_count <= 3),
    CONSTRAINT fk_book_issues_copy
        FOREIGN KEY (copy_id)
        REFERENCES book_copies (copy_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_book_issues_faculty
        FOREIGN KEY (faculty_id)
        REFERENCES faculty (faculty_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_book_issues_issued_by_librarian
        FOREIGN KEY (issued_by_librarian_id)
        REFERENCES librarians (librarian_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_book_issues_returned_to_librarian
        FOREIGN KEY (returned_to_librarian_id)
        REFERENCES librarians (librarian_id)
        ON DELETE RESTRICT,
    INDEX idx_book_issues_faculty (faculty_id),
    INDEX idx_book_issues_due_at (due_at),
    INDEX idx_book_issues_returned_at (returned_at),
    INDEX idx_book_issues_issued_by (issued_by_librarian_id),
    INDEX idx_book_issues_returned_to (returned_to_librarian_id)
) ENGINE = InnoDB;

CREATE TABLE fines (
    fine_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    issue_id BIGINT UNSIGNED NOT NULL,
    assessed_by_librarian_id INT UNSIGNED NOT NULL,
    fine_type VARCHAR(20) NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    waived_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    assessed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    waived_at DATETIME NULL,
    waived_by_librarian_id INT UNSIGNED NULL,
    waiver_reason VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_fines PRIMARY KEY (fine_id),
    CONSTRAINT chk_fines_type
        CHECK (fine_type IN ('OVERDUE', 'DAMAGE', 'LOST', 'OTHER')),
    CONSTRAINT chk_fines_amount CHECK (amount > 0),
    CONSTRAINT chk_fines_waived_amount
        CHECK (waived_amount >= 0 AND waived_amount <= amount),
    CONSTRAINT chk_fines_waiver_details
        CHECK (
            (
                waived_amount = 0
                AND waived_at IS NULL
                AND waived_by_librarian_id IS NULL
                AND waiver_reason IS NULL
            )
            OR
            (
                waived_amount > 0
                AND waived_at IS NOT NULL
                AND waived_by_librarian_id IS NOT NULL
                AND CHAR_LENGTH(TRIM(waiver_reason)) > 0
            )
        ),
    CONSTRAINT fk_fines_issue
        FOREIGN KEY (issue_id)
        REFERENCES book_issues (issue_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_fines_assessed_by_librarian
        FOREIGN KEY (assessed_by_librarian_id)
        REFERENCES librarians (librarian_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_fines_waived_by_librarian
        FOREIGN KEY (waived_by_librarian_id)
        REFERENCES librarians (librarian_id)
        ON DELETE RESTRICT,
    INDEX idx_fines_issue (issue_id),
    INDEX idx_fines_assessed_by (assessed_by_librarian_id),
    INDEX idx_fines_waived_by (waived_by_librarian_id)
) ENGINE = InnoDB;

CREATE TABLE payments (
    payment_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    fine_id BIGINT UNSIGNED NOT NULL,
    received_by_librarian_id INT UNSIGNED NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    payment_method VARCHAR(20) NOT NULL,
    transaction_reference VARCHAR(100) NULL,
    paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_payments PRIMARY KEY (payment_id),
    CONSTRAINT uq_payments_transaction_reference
        UNIQUE (transaction_reference),
    CONSTRAINT chk_payments_amount CHECK (amount > 0),
    CONSTRAINT chk_payments_method
        CHECK (payment_method IN ('CASH', 'CARD', 'CHECK', 'ONLINE')),
    CONSTRAINT fk_payments_fine
        FOREIGN KEY (fine_id)
        REFERENCES fines (fine_id)
        ON DELETE RESTRICT,
    CONSTRAINT fk_payments_received_by_librarian
        FOREIGN KEY (received_by_librarian_id)
        REFERENCES librarians (librarian_id)
        ON DELETE RESTRICT,
    INDEX idx_payments_fine (fine_id),
    INDEX idx_payments_received_by (received_by_librarian_id),
    INDEX idx_payments_paid_at (paid_at)
) ENGINE = InnoDB;

-- ============================================================
-- Specialty feature 1: views for common application queries
-- ============================================================

CREATE VIEW available_book_copies AS
SELECT
    bc.copy_id,
    bc.barcode,
    b.book_id,
    b.isbn,
    b.title,
    GROUP_CONCAT(
        CONCAT_WS(' ', a.first_name, a.last_name)
        ORDER BY ba.author_order
        SEPARATOR ', '
    ) AS authors,
    p.publisher_name,
    c.category_name,
    bc.shelf_location,
    bc.copy_condition
FROM book_copies AS bc
INNER JOIN books AS b
    ON b.book_id = bc.book_id
INNER JOIN publishers AS p
    ON p.publisher_id = b.publisher_id
INNER JOIN categories AS c
    ON c.category_id = b.primary_category_id
LEFT JOIN book_authors AS ba
    ON ba.book_id = b.book_id
LEFT JOIN authors AS a
    ON a.author_id = ba.author_id
WHERE bc.inventory_status = 'ACTIVE'
  AND NOT EXISTS (
      SELECT 1
      FROM book_issues AS bi
      WHERE bi.copy_id = bc.copy_id
        AND bi.returned_at IS NULL
  )
GROUP BY
    bc.copy_id,
    bc.barcode,
    b.book_id,
    b.isbn,
    b.title,
    p.publisher_name,
    c.category_name,
    bc.shelf_location,
    bc.copy_condition;

CREATE VIEW fine_balances AS
SELECT
    f.fine_id,
    f.issue_id,
    bi.faculty_id,
    f.fine_type,
    f.amount AS assessed_amount,
    f.waived_amount,
    COALESCE(SUM(pay.amount), 0.00) AS paid_amount,
    f.amount - f.waived_amount - COALESCE(SUM(pay.amount), 0.00)
        AS outstanding_amount
FROM fines AS f
INNER JOIN book_issues AS bi
    ON bi.issue_id = f.issue_id
LEFT JOIN payments AS pay
    ON pay.fine_id = f.fine_id
GROUP BY
    f.fine_id,
    f.issue_id,
    bi.faculty_id,
    f.fine_type,
    f.amount,
    f.waived_amount;

-- ============================================================
-- Specialty feature 2: payment integrity and audit triggers
-- ============================================================

DELIMITER $$

CREATE TRIGGER trg_payments_prevent_overpayment
BEFORE INSERT ON payments
FOR EACH ROW
BEGIN
    DECLARE collectible_amount DECIMAL(10, 2) DEFAULT NULL;
    DECLARE amount_already_paid DECIMAL(10, 2) DEFAULT 0.00;

    -- Locking the fine row makes two simultaneous payments serialize safely.
    SELECT amount - waived_amount
    INTO collectible_amount
    FROM fines
    WHERE fine_id = NEW.fine_id
    FOR UPDATE;

    IF collectible_amount IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot pay a fine that does not exist.';
    END IF;

    SELECT COALESCE(SUM(amount), 0.00)
    INTO amount_already_paid
    FROM payments
    WHERE fine_id = NEW.fine_id;

    IF NEW.amount > collectible_amount - amount_already_paid THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Payment exceeds the outstanding fine balance.';
    END IF;
END$$

-- Payments are financial audit records. Correct a mistake with a controlled
-- reversal/refund feature later instead of silently changing history.
CREATE TRIGGER trg_payments_prevent_update
BEFORE UPDATE ON payments
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Existing payment records cannot be updated.';
END$$

CREATE TRIGGER trg_payments_prevent_delete
BEFORE DELETE ON payments
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Existing payment records cannot be deleted.';
END$$

-- A later waiver or fine adjustment cannot make the balance negative.
CREATE TRIGGER trg_fines_prevent_negative_balance
BEFORE UPDATE ON fines
FOR EACH ROW
BEGIN
    DECLARE amount_already_paid DECIMAL(10, 2) DEFAULT 0.00;

    SELECT COALESCE(SUM(amount), 0.00)
    INTO amount_already_paid
    FROM payments
    WHERE fine_id = OLD.fine_id;

    IF NEW.amount - NEW.waived_amount < amount_already_paid THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Fine amount after waivers cannot be less than payments already received.';
    END IF;
END$$

DELIMITER ;

-- ============================================================
-- Database security roles
-- ============================================================

CREATE ROLE IF NOT EXISTS
    'library_catalog_reader',
    'library_staff',
    'library_admin';

-- Catalog readers can search availability but cannot see personal or
-- financial information.
GRANT SELECT
    ON library_management_system.available_book_copies
    TO 'library_catalog_reader';

-- Staff can read the operational database, except for credential hashes.
GRANT SELECT
    ON library_management_system.available_book_copies
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.fine_balances
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.departments
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.authors
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.publishers
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.categories
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.books
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.book_authors
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.book_copies
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.book_issues
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.fines
    TO 'library_staff';
GRANT SELECT
    ON library_management_system.payments
    TO 'library_staff';
GRANT SELECT (
        faculty_id,
        department_id,
        university_id,
        first_name,
        last_name,
        email,
        phone_number,
        is_active,
        created_at,
        updated_at
    )
    ON library_management_system.faculty
    TO 'library_staff';
GRANT SELECT (
        librarian_id,
        employee_number,
        first_name,
        last_name,
        email,
        is_active,
        created_at,
        updated_at
    )
    ON library_management_system.librarians
    TO 'library_staff';

-- Staff can perform normal circulation and catalog work. No DELETE privilege
-- is granted; copies should be marked WITHDRAWN so history remains intact.
GRANT INSERT, UPDATE
    ON library_management_system.departments
    TO 'library_staff';
-- Password hashes are intentionally excluded from the staff role. Account
-- creation and password changes belong to an administrator/auth workflow.
GRANT UPDATE (
        department_id,
        university_id,
        first_name,
        last_name,
        email,
        phone_number,
        is_active
    )
    ON library_management_system.faculty
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.authors
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.publishers
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.categories
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.books
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.book_authors
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.book_copies
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.book_issues
    TO 'library_staff';
GRANT INSERT, UPDATE
    ON library_management_system.fines
    TO 'library_staff';
GRANT INSERT
    ON library_management_system.payments
    TO 'library_staff';

GRANT ALL PRIVILEGES
    ON library_management_system.*
    TO 'library_admin';

-- No database login accounts are created here because passwords and allowed
-- host names depend on the deployment. After creating a login, assign exactly
-- one of the roles above and make it the user's default role.
