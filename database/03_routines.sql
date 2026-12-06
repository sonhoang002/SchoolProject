USE campus_library;

DELIMITER $$

CREATE FUNCTION fn_patron_balance(p_patron_id INT UNSIGNED)
RETURNS DECIMAL(9, 2)
READS SQL DATA
BEGIN
    DECLARE v_balance DECIMAL(9, 2);
    SELECT COALESCE(SUM(outstanding_amount), 0.00) INTO v_balance
    FROM v_fine_balances
    WHERE patron_id = p_patron_id;
    RETURN v_balance;
END$$

CREATE PROCEDURE sp_checkout(
    IN  p_barcode      CHAR(11),
    IN  p_patron_id    INT UNSIGNED,
    IN  p_librarian_id SMALLINT UNSIGNED,
    OUT p_issue_id     INT UNSIGNED
)
BEGIN
    DECLARE v_copy_id INT UNSIGNED;
    DECLARE v_status VARCHAR(20);
    DECLARE v_active BOOLEAN;
    DECLARE v_period TINYINT UNSIGNED;
    DECLARE v_max_loans TINYINT UNSIGNED;
    DECLARE v_open INT;
    DECLARE v_overdue INT;
    DECLARE v_balance DECIMAL(9, 2);
    DECLARE v_msg VARCHAR(200);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT copy_id, inventory_status INTO v_copy_id, v_status
    FROM book_copies WHERE barcode = p_barcode FOR UPDATE;

    IF v_copy_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'No copy has that barcode.';
    END IF;
    IF v_status <> 'ACTIVE' THEN
        SET v_msg = CONCAT('This copy cannot circulate (status: ', v_status, ').');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
    IF EXISTS (SELECT 1 FROM book_issues
               WHERE copy_id = v_copy_id AND returned_at IS NULL) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This copy is already checked out.';
    END IF;

    SELECT pa.is_active, pt.loan_period_days, pt.max_active_loans
    INTO v_active, v_period, v_max_loans
    FROM patrons AS pa
    INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
    WHERE pa.patron_id = p_patron_id
    FOR UPDATE;

    IF v_active IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Patron not found.';
    END IF;
    IF NOT v_active THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Patron account is inactive.';
    END IF;

    SELECT COUNT(*), COALESCE(SUM(due_date < CURRENT_DATE), 0)
    INTO v_open, v_overdue
    FROM book_issues
    WHERE patron_id = p_patron_id AND returned_at IS NULL;

    IF v_overdue > 0 THEN
        SET v_msg = CONCAT('Patron has ', v_overdue, ' overdue item(s); return them first.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;
    IF v_open >= v_max_loans THEN
        SET v_msg = CONCAT('Patron has reached the limit of ', v_max_loans, ' loans.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    SET v_balance = fn_patron_balance(p_patron_id);
    IF v_balance > 10.00 THEN
        SET v_msg = CONCAT('Patron owes $', v_balance, ' in fines (limit $10.00).');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_msg;
    END IF;

    INSERT INTO book_issues (copy_id, patron_id, issued_by_librarian_id, due_date)
    VALUES (v_copy_id, p_patron_id, p_librarian_id,
            DATE_ADD(CURRENT_DATE, INTERVAL v_period DAY));
    SET p_issue_id = LAST_INSERT_ID();

    COMMIT;
END$$

CREATE PROCEDURE sp_return(
    IN  p_issue_id     INT UNSIGNED,
    IN  p_librarian_id SMALLINT UNSIGNED,
    IN  p_condition    VARCHAR(10),
    OUT p_fine_total   DECIMAL(9, 2)
)
BEGIN
    DECLARE v_copy_id INT UNSIGNED;
    DECLARE v_due DATE;
    DECLARE v_returned DATETIME;
    DECLARE v_rate DECIMAL(5, 2);
    DECLARE v_cap DECIMAL(6, 2);
    DECLARE v_price DECIMAL(7, 2);
    DECLARE v_old_condition VARCHAR(10);
    DECLARE v_days INT;
    DECLARE v_fine DECIMAL(9, 2) DEFAULT 0.00;
    DECLARE v_found BOOLEAN DEFAULT FALSE;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF p_condition IS NOT NULL
       AND p_condition NOT IN ('NEW', 'GOOD', 'WORN', 'DAMAGED') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown copy condition.';
    END IF;

    START TRANSACTION;

    SELECT TRUE, bi.copy_id, bi.due_date, bi.returned_at,
           pt.daily_fine_rate, pt.max_overdue_fine, b.list_price, bc.copy_condition
    INTO v_found, v_copy_id, v_due, v_returned, v_rate, v_cap, v_price, v_old_condition
    FROM book_issues AS bi
    INNER JOIN patrons AS pa ON pa.patron_id = bi.patron_id
    INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
    INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
    INNER JOIN books AS b ON b.book_id = bc.book_id
    WHERE bi.issue_id = p_issue_id
    FOR UPDATE;

    IF NOT v_found THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Loan not found.';
    END IF;
    IF v_returned IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This loan was already returned.';
    END IF;

    UPDATE book_issues
    SET returned_at = NOW(), returned_to_librarian_id = p_librarian_id
    WHERE issue_id = p_issue_id;

    SET v_days = DATEDIFF(CURRENT_DATE, v_due);
    IF v_days > 0 AND v_rate > 0 THEN
        SET v_fine = LEAST(v_days * v_rate, v_cap);
        INSERT INTO fines (issue_id, fine_type, amount, assessed_by_librarian_id)
        VALUES (p_issue_id, 'OVERDUE', v_fine, p_librarian_id);
    END IF;

    IF p_condition = 'DAMAGED' AND v_old_condition <> 'DAMAGED' AND v_price > 0 THEN
        INSERT INTO fines (issue_id, fine_type, amount, assessed_by_librarian_id)
        VALUES (p_issue_id, 'DAMAGE', GREATEST(ROUND(v_price / 2, 2), 1.00), p_librarian_id);
        SET v_fine = v_fine + GREATEST(ROUND(v_price / 2, 2), 1.00);
    END IF;

    IF p_condition IS NOT NULL AND p_condition <> v_old_condition THEN
        UPDATE book_copies SET copy_condition = p_condition WHERE copy_id = v_copy_id;
    END IF;

    SET p_fine_total = v_fine;
    COMMIT;
END$$

CREATE PROCEDURE sp_renew(
    IN  p_issue_id  INT UNSIGNED,
    IN  p_patron_id INT UNSIGNED,
    OUT p_new_due   DATE
)
BEGIN
    DECLARE v_owner INT UNSIGNED;
    DECLARE v_due DATE;
    DECLARE v_returned DATETIME;
    DECLARE v_count TINYINT UNSIGNED;
    DECLARE v_max TINYINT UNSIGNED;
    DECLARE v_period TINYINT UNSIGNED;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT bi.patron_id, bi.due_date, bi.returned_at, bi.renewal_count,
           pt.max_renewals, pt.loan_period_days
    INTO v_owner, v_due, v_returned, v_count, v_max, v_period
    FROM book_issues AS bi
    INNER JOIN patrons AS pa ON pa.patron_id = bi.patron_id
    INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
    WHERE bi.issue_id = p_issue_id
    FOR UPDATE;

    IF v_owner IS NULL OR (p_patron_id IS NOT NULL AND v_owner <> p_patron_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Loan not found.';
    END IF;
    IF v_returned IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Returned loans cannot be renewed.';
    END IF;
    IF v_due < CURRENT_DATE THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Overdue loans cannot be renewed; please return the item.';
    END IF;
    IF v_count >= v_max THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Renewal limit reached for this loan.';
    END IF;

    SET p_new_due = DATE_ADD(v_due, INTERVAL v_period DAY);
    UPDATE book_issues
    SET due_date = p_new_due, renewal_count = renewal_count + 1
    WHERE issue_id = p_issue_id;

    COMMIT;
END$$

CREATE PROCEDURE sp_mark_lost(
    IN  p_issue_id     INT UNSIGNED,
    IN  p_librarian_id SMALLINT UNSIGNED,
    OUT p_fine_total   DECIMAL(9, 2)
)
BEGIN
    DECLARE v_copy_id INT UNSIGNED;
    DECLARE v_due DATE;
    DECLARE v_returned DATETIME;
    DECLARE v_rate DECIMAL(5, 2);
    DECLARE v_cap DECIMAL(6, 2);
    DECLARE v_price DECIMAL(7, 2);
    DECLARE v_overdue DECIMAL(9, 2) DEFAULT 0.00;
    DECLARE v_found BOOLEAN DEFAULT FALSE;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT TRUE, bi.copy_id, bi.due_date, bi.returned_at,
           pt.daily_fine_rate, pt.max_overdue_fine, b.list_price
    INTO v_found, v_copy_id, v_due, v_returned, v_rate, v_cap, v_price
    FROM book_issues AS bi
    INNER JOIN patrons AS pa ON pa.patron_id = bi.patron_id
    INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
    INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
    INNER JOIN books AS b ON b.book_id = bc.book_id
    WHERE bi.issue_id = p_issue_id
    FOR UPDATE;

    IF NOT v_found THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Loan not found.';
    END IF;
    IF v_returned IS NOT NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This loan is already closed.';
    END IF;

    UPDATE book_issues
    SET returned_at = NOW(), returned_to_librarian_id = p_librarian_id
    WHERE issue_id = p_issue_id;
    UPDATE book_copies SET inventory_status = 'LOST' WHERE copy_id = v_copy_id;

    IF DATEDIFF(CURRENT_DATE, v_due) > 0 AND v_rate > 0 THEN
        SET v_overdue = LEAST(DATEDIFF(CURRENT_DATE, v_due) * v_rate, v_cap);
        INSERT INTO fines (issue_id, fine_type, amount, assessed_by_librarian_id)
        VALUES (p_issue_id, 'OVERDUE', v_overdue, p_librarian_id);
    END IF;

    INSERT INTO fines (issue_id, fine_type, amount, assessed_by_librarian_id)
    VALUES (p_issue_id, 'LOST', GREATEST(v_price, 5.00), p_librarian_id);

    SET p_fine_total = v_overdue + GREATEST(v_price, 5.00);
    COMMIT;
END$$

CREATE PROCEDURE sp_pay_fine(
    IN  p_fine_id      INT UNSIGNED,
    IN  p_amount       DECIMAL(7, 2),
    IN  p_method       VARCHAR(10),
    IN  p_librarian_id SMALLINT UNSIGNED,
    OUT p_receipt      CHAR(12)
)
BEGIN
    DECLARE v_next INT UNSIGNED;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM fines WHERE fine_id = p_fine_id FOR UPDATE) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fine not found.';
    END IF;

    SELECT COALESCE(MAX(payment_id), 0) + 1 INTO v_next FROM payments FOR UPDATE;
    SET p_receipt = CONCAT('RCPT', LPAD(v_next, 8, '0'));

    INSERT INTO payments (fine_id, amount, payment_method, receipt_number,
                          received_by_librarian_id)
    VALUES (p_fine_id, p_amount, p_method, p_receipt, p_librarian_id);
    COMMIT;
END$$

CREATE PROCEDURE sp_waive_fine(
    IN p_fine_id      INT UNSIGNED,
    IN p_amount       DECIMAL(7, 2),
    IN p_reason       VARCHAR(255),
    IN p_librarian_id SMALLINT UNSIGNED
)
BEGIN
    DECLARE v_outstanding DECIMAL(9, 2);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
    SELECT f.amount - f.waived_amount
           - COALESCE((SELECT SUM(amount) FROM payments WHERE fine_id = f.fine_id), 0)
    INTO v_outstanding
    FROM fines AS f WHERE f.fine_id = p_fine_id FOR UPDATE;

    IF v_outstanding IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fine not found.';
    END IF;
    IF p_amount <= 0 OR p_amount > v_outstanding THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Waiver must be positive and no more than the outstanding balance.';
    END IF;
    IF p_reason IS NULL OR CHAR_LENGTH(TRIM(p_reason)) = 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A waiver reason is required.';
    END IF;

    UPDATE fines
    SET waived_amount = waived_amount + p_amount,
        waived_by_librarian_id = p_librarian_id,
        waiver_reason = p_reason
    WHERE fine_id = p_fine_id;
    COMMIT;
END$$

CREATE PROCEDURE sp_patron_renew(
    IN  p_issue_id  INT UNSIGNED,
    IN  p_patron_id INT UNSIGNED,
    OUT p_new_due   DATE
)
BEGIN
    IF p_patron_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Patron is required.';
    END IF;
    CALL sp_renew(p_issue_id, p_patron_id, p_new_due);
END$$

CREATE PROCEDURE sp_patron_profile(IN p_patron_id INT UNSIGNED)
READS SQL DATA
BEGIN
    SELECT s.*, pt.loan_period_days, pt.max_active_loans, pt.max_renewals,
           pt.daily_fine_rate
    FROM v_patron_summary AS s
    INNER JOIN patron_types AS pt ON pt.patron_type_id = s.patron_type_id
    WHERE s.patron_id = p_patron_id;
END$$

CREATE PROCEDURE sp_patron_loans(IN p_patron_id INT UNSIGNED)
READS SQL DATA
BEGIN
    SELECT bi.issue_id, b.book_id, b.title, bc.barcode, bi.issued_at,
           bi.due_date, bi.returned_at, bi.renewal_count, pt.max_renewals,
           GREATEST(DATEDIFF(CURRENT_DATE, bi.due_date), 0) * (bi.returned_at IS NULL)
               AS days_overdue
    FROM book_issues AS bi
    INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
    INNER JOIN books AS b ON b.book_id = bc.book_id
    INNER JOIN patrons AS pa ON pa.patron_id = bi.patron_id
    INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
    WHERE bi.patron_id = p_patron_id
    ORDER BY bi.returned_at IS NULL DESC, bi.due_date ASC, bi.issued_at DESC
    LIMIT 200;
END$$

CREATE PROCEDURE sp_patron_fines(IN p_patron_id INT UNSIGNED)
READS SQL DATA
BEGIN
    SELECT fb.fine_id, fb.fine_type, fb.amount, fb.waived_amount, fb.paid_amount,
           fb.outstanding_amount, fb.fine_status, fb.assessed_at, b.title
    FROM v_fine_balances AS fb
    INNER JOIN book_issues AS bi ON bi.issue_id = fb.issue_id
    INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
    INNER JOIN books AS b ON b.book_id = bc.book_id
    WHERE fb.patron_id = p_patron_id
    ORDER BY fb.outstanding_amount > 0 DESC, fb.assessed_at DESC;
END$$

CREATE TRIGGER trg_book_issues_before_insert
BEFORE INSERT ON book_issues
FOR EACH ROW
BEGIN
    IF (SELECT inventory_status FROM book_copies WHERE copy_id = NEW.copy_id) <> 'ACTIVE'
       AND NEW.returned_at IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only ACTIVE copies can be checked out.';
    END IF;
    IF (SELECT is_active FROM patrons WHERE patron_id = NEW.patron_id) = FALSE
       AND NEW.returned_at IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Inactive patrons cannot borrow.';
    END IF;
END$$

CREATE TRIGGER trg_book_copies_before_update
BEFORE UPDATE ON book_copies
FOR EACH ROW
BEGIN
    IF NEW.inventory_status IN ('WITHDRAWN', 'MAINTENANCE')
       AND OLD.inventory_status <> NEW.inventory_status
       AND EXISTS (SELECT 1 FROM book_issues
                   WHERE copy_id = OLD.copy_id AND returned_at IS NULL) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Return the copy before changing its status.';
    END IF;
END$$

CREATE TRIGGER trg_payments_before_insert
BEFORE INSERT ON payments
FOR EACH ROW
BEGIN
    DECLARE v_collectible DECIMAL(9, 2);
    DECLARE v_paid DECIMAL(9, 2);

    SELECT amount - waived_amount INTO v_collectible
    FROM fines WHERE fine_id = NEW.fine_id;
    SELECT COALESCE(SUM(amount), 0.00) INTO v_paid
    FROM payments WHERE fine_id = NEW.fine_id;

    IF NEW.amount > v_collectible - v_paid THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment exceeds the outstanding fine balance.';
    END IF;
END$$

CREATE TRIGGER trg_payments_before_update
BEFORE UPDATE ON payments
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment records are permanent and cannot be changed.';
END$$

CREATE TRIGGER trg_payments_before_delete
BEFORE DELETE ON payments
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment records are permanent and cannot be deleted.';
END$$

CREATE TRIGGER trg_fines_before_update
BEFORE UPDATE ON fines
FOR EACH ROW
BEGIN
    DECLARE v_paid DECIMAL(9, 2);
    SELECT COALESCE(SUM(amount), 0.00) INTO v_paid
    FROM payments WHERE fine_id = OLD.fine_id;
    IF NEW.amount - NEW.waived_amount < v_paid THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A fine cannot be reduced below what has already been paid.';
    END IF;
END$$

CREATE TRIGGER trg_fines_before_delete
BEFORE DELETE ON fines
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fines cannot be deleted; waive them instead.';
END$$

CREATE TRIGGER trg_books_audit_insert AFTER INSERT ON books FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('books', NEW.book_id, 'INSERT', LEFT(CONCAT('Added "', NEW.title, '"'), 500),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_books_audit_update AFTER UPDATE ON books FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('books', NEW.book_id, 'UPDATE',
                LEFT(CONCAT('Edited "', NEW.title, '"',
                     IF(OLD.list_price <> NEW.list_price,
                        CONCAT('; price ', OLD.list_price, ' -> ', NEW.list_price), '')), 500),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_books_audit_delete AFTER DELETE ON books FOR EACH ROW
BEGIN
    INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
    VALUES ('books', OLD.book_id, 'DELETE', LEFT(CONCAT('Deleted "', OLD.title, '"'), 500),
            @app_user, USER());
END$$

CREATE TRIGGER trg_book_copies_audit_insert AFTER INSERT ON book_copies FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('book_copies', NEW.copy_id, 'INSERT',
                CONCAT('New copy ', NEW.barcode, ' of book #', NEW.book_id), @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_book_copies_audit_update AFTER UPDATE ON book_copies FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL AND (OLD.inventory_status <> NEW.inventory_status
        OR OLD.copy_condition <> NEW.copy_condition
        OR OLD.shelf_location <> NEW.shelf_location) THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('book_copies', NEW.copy_id, 'UPDATE',
                CONCAT('Copy ', NEW.barcode, ': ',
                       OLD.inventory_status, '/', OLD.copy_condition, '/', OLD.shelf_location, ' -> ',
                       NEW.inventory_status, '/', NEW.copy_condition, '/', NEW.shelf_location),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_book_copies_audit_delete AFTER DELETE ON book_copies FOR EACH ROW
BEGIN
    INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
    VALUES ('book_copies', OLD.copy_id, 'DELETE', CONCAT('Deleted copy ', OLD.barcode),
            @app_user, USER());
END$$

CREATE TRIGGER trg_patrons_audit_insert AFTER INSERT ON patrons FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('patrons', NEW.patron_id, 'INSERT',
                CONCAT('Registered ', NEW.library_card, ' ', NEW.first_name, ' ', NEW.last_name),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_patrons_audit_update AFTER UPDATE ON patrons FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('patrons', NEW.patron_id, 'UPDATE',
                CONCAT('Updated ', NEW.library_card,
                       IF(OLD.is_active <> NEW.is_active,
                          IF(NEW.is_active, ' (reactivated)', ' (deactivated)'), ''),
                       IF(OLD.password_hash <> NEW.password_hash, ' (password changed)', '')),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_patrons_audit_delete AFTER DELETE ON patrons FOR EACH ROW
BEGIN
    INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
    VALUES ('patrons', OLD.patron_id, 'DELETE', CONCAT('Deleted ', OLD.library_card),
            @app_user, USER());
END$$

CREATE TRIGGER trg_book_issues_audit_insert AFTER INSERT ON book_issues FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('book_issues', NEW.issue_id, 'INSERT',
                CONCAT('Copy #', NEW.copy_id, ' checked out to patron #', NEW.patron_id,
                       ', due ', NEW.due_date), @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_book_issues_audit_update AFTER UPDATE ON book_issues FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('book_issues', NEW.issue_id, 'UPDATE',
                IF(OLD.returned_at IS NULL AND NEW.returned_at IS NOT NULL,
                   CONCAT('Copy #', NEW.copy_id, ' returned'),
                   CONCAT('Due date ', OLD.due_date, ' -> ', NEW.due_date,
                          ' (renewal ', NEW.renewal_count, ')')),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_fines_audit_insert AFTER INSERT ON fines FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('fines', NEW.fine_id, 'INSERT',
                CONCAT(NEW.fine_type, ' fine of $', NEW.amount, ' on loan #', NEW.issue_id),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_fines_audit_update AFTER UPDATE ON fines FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('fines', NEW.fine_id, 'UPDATE',
                LEFT(CONCAT('Waived $', NEW.waived_amount - OLD.waived_amount,
                            ': ', COALESCE(NEW.waiver_reason, '')), 500),
                @app_user, USER());
    END IF;
END$$

CREATE TRIGGER trg_payments_audit_insert AFTER INSERT ON payments FOR EACH ROW
BEGIN
    IF @lms_seeding IS NULL THEN
        INSERT INTO audit_log (table_name, record_id, action, details, app_user, db_user)
        VALUES ('payments', NEW.payment_id, 'INSERT',
                CONCAT(NEW.receipt_number, ': $', NEW.amount, ' ', NEW.payment_method,
                       ' toward fine #', NEW.fine_id), @app_user, USER());
    END IF;
END$$

DELIMITER ;
