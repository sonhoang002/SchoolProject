-- Library Management System - basic schema
-- Target database: MySQL 8.0
--
-- This beginner version keeps the same 12 tables as the full schema.
-- It intentionally leaves out advanced safety rules for now:
--   * no CHECK constraints
--   * no explicit ON DELETE actions
--   * no generated columns
--   * no views, triggers, or database roles
--
-- Primary keys, foreign keys, NOT NULL rules, and important UNIQUE rules
-- remain because they define the basic structure and relationships.
-- This file does not insert any data.

CREATE DATABASE IF NOT EXISTS library_management_system_basic
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE library_management_system_basic;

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
    CONSTRAINT uq_departments_name UNIQUE (department_name)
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
    CONSTRAINT fk_faculty_department
        FOREIGN KEY (department_id)
        REFERENCES departments (department_id),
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
    CONSTRAINT uq_publishers_name UNIQUE (publisher_name)
) ENGINE = InnoDB;

CREATE TABLE categories (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    category_name VARCHAR(100) NOT NULL,
    category_description VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_categories PRIMARY KEY (category_id),
    CONSTRAINT uq_categories_name UNIQUE (category_name)
) ENGINE = InnoDB;

-- One books row stores information shared by all copies of one title/edition.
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
    CONSTRAINT fk_books_publisher
        FOREIGN KEY (publisher_id)
        REFERENCES publishers (publisher_id),
    CONSTRAINT fk_books_primary_category
        FOREIGN KEY (primary_category_id)
        REFERENCES categories (category_id),
    INDEX idx_books_title (title),
    INDEX idx_books_publisher (publisher_id),
    INDEX idx_books_primary_category (primary_category_id),
    FULLTEXT INDEX ftx_books_search (title, book_description)
) ENGINE = InnoDB;

-- This table creates the many-to-many relationship between books and authors.
CREATE TABLE book_authors (
    book_id BIGINT UNSIGNED NOT NULL,
    author_id INT UNSIGNED NOT NULL,
    author_order TINYINT UNSIGNED NOT NULL DEFAULT 1,
    CONSTRAINT pk_book_authors PRIMARY KEY (book_id, author_id),
    CONSTRAINT uq_book_authors_order UNIQUE (book_id, author_order),
    CONSTRAINT fk_book_authors_book
        FOREIGN KEY (book_id)
        REFERENCES books (book_id),
    CONSTRAINT fk_book_authors_author
        FOREIGN KEY (author_id)
        REFERENCES authors (author_id),
    INDEX idx_book_authors_author (author_id)
) ENGINE = InnoDB;

-- Each row represents one physical copy owned by the library.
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
    CONSTRAINT fk_book_copies_book
        FOREIGN KEY (book_id)
        REFERENCES books (book_id),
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
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_book_issues PRIMARY KEY (issue_id),
    CONSTRAINT fk_book_issues_copy
        FOREIGN KEY (copy_id)
        REFERENCES book_copies (copy_id),
    CONSTRAINT fk_book_issues_faculty
        FOREIGN KEY (faculty_id)
        REFERENCES faculty (faculty_id),
    CONSTRAINT fk_book_issues_issued_by_librarian
        FOREIGN KEY (issued_by_librarian_id)
        REFERENCES librarians (librarian_id),
    CONSTRAINT fk_book_issues_returned_to_librarian
        FOREIGN KEY (returned_to_librarian_id)
        REFERENCES librarians (librarian_id),
    INDEX idx_book_issues_copy (copy_id),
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
    CONSTRAINT fk_fines_issue
        FOREIGN KEY (issue_id)
        REFERENCES book_issues (issue_id),
    CONSTRAINT fk_fines_assessed_by_librarian
        FOREIGN KEY (assessed_by_librarian_id)
        REFERENCES librarians (librarian_id),
    CONSTRAINT fk_fines_waived_by_librarian
        FOREIGN KEY (waived_by_librarian_id)
        REFERENCES librarians (librarian_id),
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
    CONSTRAINT fk_payments_fine
        FOREIGN KEY (fine_id)
        REFERENCES fines (fine_id),
    CONSTRAINT fk_payments_received_by_librarian
        FOREIGN KEY (received_by_librarian_id)
        REFERENCES librarians (librarian_id),
    INDEX idx_payments_fine (fine_id),
    INDEX idx_payments_received_by (received_by_librarian_id),
    INDEX idx_payments_paid_at (paid_at)
) ENGINE = InnoDB;
