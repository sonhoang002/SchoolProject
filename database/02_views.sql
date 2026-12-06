USE campus_library;

CREATE OR REPLACE VIEW v_category_paths AS
WITH RECURSIVE tree (category_id, top_category_id, category_path, depth) AS (
    SELECT category_id,
           category_id,
           CAST(category_name AS CHAR(400)),
           1
    FROM categories
    WHERE parent_category_id IS NULL
    UNION ALL
    SELECT c.category_id,
           t.top_category_id,
           CONCAT(t.category_path, ' > ', c.category_name),
           t.depth + 1
    FROM categories AS c
    INNER JOIN tree AS t ON c.parent_category_id = t.category_id
)
SELECT category_id, top_category_id, category_path, depth FROM tree;

CREATE OR REPLACE VIEW v_copy_status AS
SELECT bc.copy_id,
       bc.book_id,
       bc.barcode,
       bc.shelf_location,
       bc.copy_condition,
       bc.inventory_status,
       bi.due_date,
       CASE
           WHEN bc.inventory_status <> 'ACTIVE' THEN bc.inventory_status
           WHEN bi.issue_id IS NOT NULL THEN 'ON_LOAN'
           ELSE 'AVAILABLE'
       END AS availability
FROM book_copies AS bc
LEFT JOIN book_issues AS bi
       ON bi.copy_id = bc.copy_id AND bi.returned_at IS NULL;

CREATE OR REPLACE VIEW v_fine_balances AS
SELECT f.fine_id,
       f.issue_id,
       bi.patron_id,
       f.fine_type,
       f.amount,
       f.waived_amount,
       COALESCE(p.paid, 0.00) AS paid_amount,
       f.amount - f.waived_amount - COALESCE(p.paid, 0.00) AS outstanding_amount,
       CASE
           WHEN f.amount - f.waived_amount - COALESCE(p.paid, 0.00) > 0 THEN 'OPEN'
           WHEN f.waived_amount = f.amount THEN 'WAIVED'
           ELSE 'SETTLED'
       END AS fine_status,
       f.assessed_at
FROM fines AS f
INNER JOIN book_issues AS bi ON bi.issue_id = f.issue_id
LEFT JOIN (
    SELECT fine_id, SUM(amount) AS paid
    FROM payments
    GROUP BY fine_id
) AS p ON p.fine_id = f.fine_id;

CREATE OR REPLACE VIEW v_open_loans AS
SELECT bi.issue_id,
       bi.copy_id,
       bc.barcode,
       b.book_id,
       b.title,
       bi.patron_id,
       pa.library_card,
       CONCAT(pa.first_name, ' ', pa.last_name) AS patron_name,
       bi.issued_at,
       bi.due_date,
       bi.renewal_count,
       pt.max_renewals,
       GREATEST(DATEDIFF(CURRENT_DATE, bi.due_date), 0) AS days_overdue,
       LEAST(GREATEST(DATEDIFF(CURRENT_DATE, bi.due_date), 0) * pt.daily_fine_rate,
             pt.max_overdue_fine) AS accrued_fine
FROM book_issues AS bi
INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
INNER JOIN books AS b ON b.book_id = bc.book_id
INNER JOIN patrons AS pa ON pa.patron_id = bi.patron_id
INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
WHERE bi.returned_at IS NULL;

CREATE OR REPLACE VIEW v_patron_summary AS
SELECT pa.patron_id,
       pa.library_card,
       pa.first_name,
       pa.last_name,
       pa.email,
       pa.phone_number,
       pa.is_active,
       pa.joined_on,
       pa.patron_type_id,
       pt.type_name,
       pa.department_id,
       d.department_name,
       COALESCE(l.open_loans, 0) AS open_loans,
       COALESCE(l.overdue_loans, 0) AS overdue_loans,
       COALESCE(f.balance, 0.00) AS outstanding_balance
FROM patrons AS pa
INNER JOIN patron_types AS pt ON pt.patron_type_id = pa.patron_type_id
LEFT JOIN departments AS d ON d.department_id = pa.department_id
LEFT JOIN (
    SELECT patron_id,
           COUNT(*) AS open_loans,
           SUM(due_date < CURRENT_DATE) AS overdue_loans
    FROM book_issues
    WHERE returned_at IS NULL
    GROUP BY patron_id
) AS l ON l.patron_id = pa.patron_id
LEFT JOIN (
    SELECT patron_id, SUM(outstanding_amount) AS balance
    FROM v_fine_balances
    GROUP BY patron_id
) AS f ON f.patron_id = pa.patron_id;