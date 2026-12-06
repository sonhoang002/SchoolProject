USE campus_library;

DROP ROLE IF EXISTS lms_role_auth, lms_role_staff, lms_role_patron, lms_role_admin;
CREATE ROLE lms_role_auth, lms_role_staff, lms_role_patron, lms_role_admin;

GRANT SELECT (librarian_id, email, password_hash, first_name, last_name, is_admin, is_active)
    ON campus_library.librarians TO lms_role_auth;
GRANT SELECT (patron_id, email, password_hash, first_name, last_name, library_card, is_active)
    ON campus_library.patrons TO lms_role_auth;

GRANT SELECT ON campus_library.books             TO lms_role_patron;
GRANT SELECT ON campus_library.authors           TO lms_role_patron;
GRANT SELECT ON campus_library.book_authors      TO lms_role_patron;
GRANT SELECT ON campus_library.contributor_roles TO lms_role_patron;
GRANT SELECT ON campus_library.publishers        TO lms_role_patron;
GRANT SELECT ON campus_library.categories        TO lms_role_patron;
GRANT SELECT ON campus_library.v_category_paths  TO lms_role_patron;
GRANT SELECT ON campus_library.v_copy_status     TO lms_role_patron;
GRANT EXECUTE ON PROCEDURE campus_library.sp_patron_profile TO lms_role_patron;
GRANT EXECUTE ON PROCEDURE campus_library.sp_patron_loans   TO lms_role_patron;
GRANT EXECUTE ON PROCEDURE campus_library.sp_patron_fines   TO lms_role_patron;
GRANT EXECUTE ON PROCEDURE campus_library.sp_patron_renew   TO lms_role_patron;

GRANT SELECT ON campus_library.departments       TO lms_role_staff;
GRANT SELECT ON campus_library.patron_types      TO lms_role_staff;
GRANT SELECT ON campus_library.publishers        TO lms_role_staff;
GRANT SELECT ON campus_library.categories        TO lms_role_staff;
GRANT SELECT ON campus_library.authors           TO lms_role_staff;
GRANT SELECT ON campus_library.contributor_roles TO lms_role_staff;
GRANT SELECT ON campus_library.books             TO lms_role_staff;
GRANT SELECT ON campus_library.book_authors      TO lms_role_staff;
GRANT SELECT ON campus_library.book_copies       TO lms_role_staff;
GRANT SELECT ON campus_library.book_issues       TO lms_role_staff;
GRANT SELECT ON campus_library.fines             TO lms_role_staff;
GRANT SELECT ON campus_library.payments          TO lms_role_staff;
GRANT SELECT ON campus_library.audit_log         TO lms_role_staff;
GRANT SELECT ON campus_library.v_category_paths  TO lms_role_staff;
GRANT SELECT ON campus_library.v_copy_status     TO lms_role_staff;
GRANT SELECT ON campus_library.v_fine_balances   TO lms_role_staff;
GRANT SELECT ON campus_library.v_open_loans      TO lms_role_staff;
GRANT SELECT ON campus_library.v_patron_summary  TO lms_role_staff;

GRANT SELECT (patron_id, patron_type_id, department_id, library_card, first_name, last_name,
              email, phone_number, is_active, joined_on)
    ON campus_library.patrons TO lms_role_staff;
GRANT SELECT (librarian_id, employee_number, first_name, last_name, email, is_admin,
              is_active, hired_on)
    ON campus_library.librarians TO lms_role_staff;

GRANT INSERT, UPDATE, DELETE ON campus_library.books        TO lms_role_staff;
GRANT INSERT, UPDATE, DELETE ON campus_library.book_authors TO lms_role_staff;
GRANT INSERT, UPDATE, DELETE ON campus_library.book_copies  TO lms_role_staff;
GRANT INSERT, UPDATE         ON campus_library.authors      TO lms_role_staff;
GRANT INSERT, UPDATE         ON campus_library.publishers   TO lms_role_staff;

GRANT INSERT, DELETE ON campus_library.patrons TO lms_role_staff;
GRANT UPDATE (patron_type_id, department_id, first_name, last_name, email, phone_number,
              is_active, password_hash)
    ON campus_library.patrons TO lms_role_staff;

GRANT EXECUTE ON FUNCTION  campus_library.fn_patron_balance TO lms_role_staff;
GRANT EXECUTE ON PROCEDURE campus_library.sp_checkout       TO lms_role_staff;
GRANT EXECUTE ON PROCEDURE campus_library.sp_return         TO lms_role_staff;
GRANT EXECUTE ON PROCEDURE campus_library.sp_renew          TO lms_role_staff;
GRANT EXECUTE ON PROCEDURE campus_library.sp_mark_lost      TO lms_role_staff;
GRANT EXECUTE ON PROCEDURE campus_library.sp_pay_fine       TO lms_role_staff;
GRANT EXECUTE ON PROCEDURE campus_library.sp_waive_fine     TO lms_role_staff;

GRANT ALL PRIVILEGES ON campus_library.* TO lms_role_admin;

-- {{DB_APP_HOST}} is where the web app connects from: 'localhost' on a
-- developer machine, '%' when the app runs on a different host (e.g. Render).
DROP USER IF EXISTS 'lms_auth'@'{{DB_APP_HOST}}', 'lms_staff'@'{{DB_APP_HOST}}', 'lms_patron'@'{{DB_APP_HOST}}';

CREATE USER 'lms_auth'@'{{DB_APP_HOST}}' IDENTIFIED BY '{{LMS_AUTH_PASSWORD}}'
    FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'lms_staff'@'{{DB_APP_HOST}}' IDENTIFIED BY '{{LMS_STAFF_PASSWORD}}'
    FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;
CREATE USER 'lms_patron'@'{{DB_APP_HOST}}' IDENTIFIED BY '{{LMS_PATRON_PASSWORD}}'
    FAILED_LOGIN_ATTEMPTS 5 PASSWORD_LOCK_TIME 1;

GRANT lms_role_auth   TO 'lms_auth'@'{{DB_APP_HOST}}';
GRANT lms_role_staff  TO 'lms_staff'@'{{DB_APP_HOST}}';
GRANT lms_role_patron TO 'lms_patron'@'{{DB_APP_HOST}}';

SET DEFAULT ROLE ALL TO 'lms_auth'@'{{DB_APP_HOST}}', 'lms_staff'@'{{DB_APP_HOST}}', 'lms_patron'@'{{DB_APP_HOST}}';