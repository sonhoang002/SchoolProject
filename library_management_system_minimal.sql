CREATE DATABASE IF NOT EXISTS library_management_system_minimal
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE library_management_system_minimal;

CREATE TABLE departments (
    department_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    department_code VARCHAR(20) NOT NULL,
    department_name VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE = InnoDB;

CREATE TABLE librarians (
    librarian_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    employee_number VARCHAR(30) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_librarians_name (last_name, first_name)
) ENGINE = InnoDB;

CREATE TABLE faculty (
    faculty_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
    INDEX idx_faculty_name (last_name, first_name),
    INDEX idx_faculty_department (department_id)
) ENGINE = InnoDB;

CREATE TABLE authors (
    author_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(100) NULL,
    last_name VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_authors_name (last_name, first_name)
) ENGINE = InnoDB;

CREATE TABLE publishers (
    publisher_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    publisher_name VARCHAR(200) NOT NULL,
    website_url VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE = InnoDB;

CREATE TABLE categories (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    category_name VARCHAR(100) NOT NULL,
    category_description VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE = InnoDB;

CREATE TABLE books (
    book_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
    INDEX idx_books_title (title),
    INDEX idx_books_publisher (publisher_id),
    INDEX idx_books_primary_category (primary_category_id),
    FULLTEXT INDEX ftx_books_search (title, book_description)
) ENGINE = InnoDB;

CREATE TABLE book_authors (
    book_id BIGINT UNSIGNED NOT NULL,
    author_id INT UNSIGNED NOT NULL,
    author_order TINYINT UNSIGNED NOT NULL DEFAULT 1,
    INDEX idx_book_authors_book (book_id),
    INDEX idx_book_authors_author (author_id)
) ENGINE = InnoDB;

CREATE TABLE book_copies (
    copy_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
    INDEX idx_book_copies_book (book_id),
    INDEX idx_book_copies_status (inventory_status)
) ENGINE = InnoDB;

CREATE TABLE book_issues (
    issue_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
    INDEX idx_book_issues_copy (copy_id),
    INDEX idx_book_issues_faculty (faculty_id),
    INDEX idx_book_issues_due_at (due_at),
    INDEX idx_book_issues_returned_at (returned_at),
    INDEX idx_book_issues_issued_by (issued_by_librarian_id),
    INDEX idx_book_issues_returned_to (returned_to_librarian_id)
) ENGINE = InnoDB;

CREATE TABLE fines (
    fine_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
    INDEX idx_fines_issue (issue_id),
    INDEX idx_fines_assessed_by (assessed_by_librarian_id),
    INDEX idx_fines_waived_by (waived_by_librarian_id)
) ENGINE = InnoDB;

CREATE TABLE payments (
    payment_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    fine_id BIGINT UNSIGNED NOT NULL,
    received_by_librarian_id INT UNSIGNED NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    payment_method VARCHAR(20) NOT NULL,
    transaction_reference VARCHAR(100) NULL,
    paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_payments_fine (fine_id),
    INDEX idx_payments_received_by (received_by_librarian_id),
    INDEX idx_payments_paid_at (paid_at)
) ENGINE = InnoDB;
