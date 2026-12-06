import { Router } from 'express';
import { z } from 'zod';
import { pools, select } from '../db.js';
import { CatalogFilters, searchCatalog } from '../lib/catalogQuery.js';
import { ExportFormat, sendExport } from '../lib/export.js';
import { FineListQuery, LoanListQuery, listFines, listLoans } from './staffCirculation.js';
import { PatronListQuery, listPatrons } from './staffPatrons.js';

/** Dashboard statistics, the audit trail and data export. */
export const staffReportsRouter = Router();

staffReportsRouter.get('/dashboard', async (_req, res) => {
  const pool = pools.staff;
  const [[totals], monthly, topCategories, dueToday, recent] = await Promise.all([
    select(
      pool,
      `SELECT
         (SELECT COUNT(*) FROM books) AS titles,
         (SELECT COUNT(*) FROM book_copies WHERE inventory_status = 'ACTIVE') AS active_copies,
         (SELECT COUNT(*) FROM authors) AS authors,
         (SELECT COUNT(*) FROM patrons WHERE is_active) AS active_patrons,
         (SELECT COUNT(*) FROM book_issues WHERE returned_at IS NULL) AS open_loans,
         (SELECT COUNT(*) FROM book_issues WHERE returned_at IS NULL AND due_date < CURRENT_DATE) AS overdue_loans,
         (SELECT COALESCE(SUM(outstanding_amount), 0) FROM v_fine_balances) AS outstanding_fines,
         (SELECT COALESCE(SUM(amount), 0) FROM payments
            WHERE paid_at >= DATE_SUB(CURRENT_DATE, INTERVAL 30 DAY)) AS collected_30d`,
    ),
    // Checkouts and returns per month for the last 12 months.
    select(
      pool,
      `WITH RECURSIVE months AS (
          SELECT DATE_FORMAT(DATE_SUB(CURRENT_DATE, INTERVAL 11 MONTH), '%Y-%m-01') AS m
          UNION ALL
          SELECT DATE_FORMAT(DATE_ADD(m, INTERVAL 1 MONTH), '%Y-%m-01') FROM months
          WHERE m < DATE_FORMAT(CURRENT_DATE, '%Y-%m-01'))
       SELECT DATE_FORMAT(months.m, '%Y-%m') AS month,
              (SELECT COUNT(*) FROM book_issues
                 WHERE issued_at >= months.m AND issued_at < DATE_ADD(months.m, INTERVAL 1 MONTH)) AS checkouts,
              (SELECT COUNT(*) FROM book_issues
                 WHERE returned_at >= months.m AND returned_at < DATE_ADD(months.m, INTERVAL 1 MONTH)) AS returns
       FROM months ORDER BY months.m`,
    ),
    select(
      pool,
      `SELECT cp_top.category_name AS category, COUNT(*) AS loans
       FROM book_issues AS bi
       INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
       INNER JOIN books AS b ON b.book_id = bc.book_id
       INNER JOIN v_category_paths AS cp ON cp.category_id = b.category_id
       INNER JOIN categories AS cp_top ON cp_top.category_id = cp.top_category_id
       WHERE bi.issued_at >= DATE_SUB(CURRENT_DATE, INTERVAL 12 MONTH)
       GROUP BY cp_top.category_name
       ORDER BY loans DESC LIMIT 8`,
    ),
    select(pool, `SELECT * FROM v_open_loans WHERE due_date = CURRENT_DATE ORDER BY title LIMIT 10`),
    select(
      pool,
      `SELECT audit_id, table_name, record_id, action, details, app_user, changed_at
       FROM audit_log ORDER BY audit_id DESC LIMIT 8`,
    ),
  ]);
  res.json({ totals, monthly, topCategories, dueToday, recent });
});

staffReportsRouter.get('/audit', async (req, res) => {
  const query = z
    .object({
      table: z.enum(['books', 'book_copies', 'patrons', 'book_issues', 'fines', 'payments']).optional(),
      action: z.enum(['INSERT', 'UPDATE', 'DELETE']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(30),
    })
    .parse(req.query);
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.table) {
    where.push('a.table_name = ?');
    params.push(query.table);
  }
  if (query.action) {
    where.push('a.action = ?');
    params.push(query.action);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  // Resolve "librarian:3" to a readable name for the trail.
  const rows = await select(
    pools.staff,
    `SELECT a.*, COALESCE(CONCAT(l.first_name, ' ', l.last_name), a.app_user) AS actor
     FROM audit_log AS a
     LEFT JOIN librarians AS l
       ON a.app_user LIKE 'librarian:%' AND l.librarian_id = CAST(SUBSTRING(a.app_user, 11) AS UNSIGNED)
     ${whereSql}
     ORDER BY a.audit_id DESC LIMIT ? OFFSET ?`,
    [...params, query.pageSize, (query.page - 1) * query.pageSize],
  );
  const [count] = await select<{ total: number }>(pools.staff, `SELECT COUNT(*) AS total FROM audit_log AS a ${whereSql}`, params);
  res.json({ rows, total: Number(count.total), page: query.page, pageSize: query.pageSize });
});

const EXPORT_LIMIT = 5000;

staffReportsRouter.get('/export/:dataset', async (req, res) => {
  const dataset = z.enum(['catalog', 'loans', 'fines', 'patrons']).parse(req.params.dataset);
  const format = ExportFormat.parse(req.query.format);
  switch (dataset) {
    case 'catalog': {
      const filters = CatalogFilters.parse(req.query);
      const { rows } = await searchCatalog(pools.staff, filters, { limit: EXPORT_LIMIT, offset: 0, withCount: false });
      return sendExport(res, rows as unknown as Record<string, unknown>[], format, 'catalog', 'book');
    }
    case 'loans': {
      const { rows } = await listLoans(LoanListQuery.parse(req.query), EXPORT_LIMIT, 0);
      return sendExport(res, rows, format, 'loans', 'loan');
    }
    case 'fines': {
      const { rows } = await listFines(FineListQuery.parse(req.query), EXPORT_LIMIT, 0);
      return sendExport(res, rows, format, 'fines', 'fine');
    }
    case 'patrons': {
      const { rows } = await listPatrons(PatronListQuery.parse(req.query), EXPORT_LIMIT, 0);
      return sendExport(res, rows, format, 'patrons', 'patron');
    }
  }
});
