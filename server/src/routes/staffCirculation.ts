import { Router } from 'express';
import { z } from 'zod';
import { pools, select, withConnection } from '../db.js';
import { currentUser } from '../lib/auth.js';
import { notFound } from '../lib/errors.js';

/**
 * Loans, fines and payments. Every change here goes through a stored
 * procedure: the lms_staff account has no INSERT/UPDATE rights on
 * book_issues, fines or payments, so the rules cannot be bypassed.
 */
export const staffCirculationRouter = Router();

const Id = z.coerce.number().int().positive();
const Barcode = z.string().trim().regex(/^\d{11}$/, 'Barcodes are 11 digits');
const Condition = z.enum(['NEW', 'GOOD', 'WORN', 'DAMAGED']).nullish();

export const LoanListQuery = z.object({
  status: z.enum(['open', 'overdue', 'due_soon', 'returned']).default('open'),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function listLoans(query: z.infer<typeof LoanListQuery>, limit: number, offset: number) {
  const params: unknown[] = [];
  let search = '';
  if (query.q) {
    const like = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
    search = 'AND (title LIKE ? OR patron_name LIKE ? OR library_card LIKE ? OR barcode LIKE ?)';
    params.push(like, like, like, like);
  }
  let base: string;
  let order: string;
  if (query.status === 'returned') {
    base = `SELECT bi.issue_id, bc.barcode, b.book_id, b.title, pa.patron_id, pa.library_card,
                   CONCAT(pa.first_name, ' ', pa.last_name) AS patron_name,
                   bi.issued_at, bi.due_date, bi.returned_at, bi.renewal_count,
                   GREATEST(DATEDIFF(DATE(bi.returned_at), bi.due_date), 0) AS days_late
            FROM book_issues AS bi
            INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
            INNER JOIN books AS b ON b.book_id = bc.book_id
            INNER JOIN patrons AS pa ON pa.patron_id = bi.patron_id
            WHERE bi.returned_at IS NOT NULL`;
    order = 'returned_at DESC';
  } else {
    const extra = {
      open: '',
      overdue: 'AND days_overdue > 0',
      due_soon: 'AND due_date BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 7 DAY)',
    }[query.status];
    base = `SELECT * FROM v_open_loans WHERE 1 = 1 ${extra}`;
    order = 'due_date ASC, issue_id';
  }
  const rows = await select(
    pools.staff,
    `SELECT * FROM (${base}) AS t WHERE 1 = 1 ${search} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [count] = await select<{ total: number }>(
    pools.staff,
    `SELECT COUNT(*) AS total FROM (${base}) AS t WHERE 1 = 1 ${search}`,
    params,
  );
  return { rows, total: Number(count.total) };
}

staffCirculationRouter.get('/loans', async (req, res) => {
  const query = LoanListQuery.parse(req.query);
  const result = await listLoans(query, query.pageSize, (query.page - 1) * query.pageSize);
  res.json({ ...result, page: query.page, pageSize: query.pageSize });
});

staffCirculationRouter.post('/loans', async (req, res) => {
  const body = z.object({ barcode: Barcode, patronId: Id }).parse(req.body);
  const user = currentUser(req);
  const loan = await withConnection(pools.staff, user, async (conn) => {
    await conn.query('CALL sp_checkout(?, ?, ?, @issue_id)', [body.barcode, body.patronId, user.id]);
    const [row] = await select(conn, 'SELECT * FROM v_open_loans WHERE issue_id = @issue_id');
    return row;
  });
  res.status(201).json({ loan });
});

async function returnLoan(issueId: number, condition: string | null | undefined, req: Parameters<typeof currentUser>[0]) {
  const user = currentUser(req);
  return withConnection(pools.staff, user, async (conn) => {
    await conn.query('CALL sp_return(?, ?, ?, @fine)', [issueId, user.id, condition ?? null]);
    const [row] = await select<{ fine: number | string }>(conn, 'SELECT @fine AS fine');
    return { issueId, fineCharged: Number(row?.fine ?? 0) };
  });
}

staffCirculationRouter.post('/loans/:id/return', async (req, res) => {
  const id = Id.parse(req.params.id);
  const { condition } = z.object({ condition: Condition }).parse(req.body ?? {});
  res.json(await returnLoan(id, condition, req));
});

// Desk workflow: scan the item, the open loan is found automatically.
staffCirculationRouter.post('/returns', async (req, res) => {
  const body = z.object({ barcode: Barcode, condition: Condition }).parse(req.body);
  const [loan] = await select<{ issue_id: number; title: string; patron_name: string }>(
    pools.staff,
    'SELECT issue_id, title, patron_name FROM v_open_loans WHERE barcode = ?',
    [body.barcode],
  );
  if (!loan) throw notFound('An open loan for that barcode');
  const result = await returnLoan(loan.issue_id, body.condition, req);
  res.json({ ...result, title: loan.title, patronName: loan.patron_name });
});

staffCirculationRouter.post('/loans/:id/renew', async (req, res) => {
  const id = Id.parse(req.params.id);
  const dueDate = await withConnection(pools.staff, currentUser(req), async (conn) => {
    await conn.query('CALL sp_renew(?, NULL, @due)', [id]);
    const [row] = await select<{ due: string }>(conn, 'SELECT @due AS due');
    return row.due;
  });
  res.json({ issueId: id, dueDate });
});

staffCirculationRouter.post('/loans/:id/lost', async (req, res) => {
  const id = Id.parse(req.params.id);
  const user = currentUser(req);
  const fine = await withConnection(pools.staff, user, async (conn) => {
    await conn.query('CALL sp_mark_lost(?, ?, @fine)', [id, user.id]);
    const [row] = await select<{ fine: number | string }>(conn, 'SELECT @fine AS fine');
    return Number(row.fine);
  });
  res.json({ issueId: id, fineCharged: fine });
});

// ----------------------------------------------------------------- fines

export const FineListQuery = z.object({
  status: z.enum(['OPEN', 'SETTLED', 'WAIVED', 'ALL']).default('OPEN'),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function listFines(query: z.infer<typeof FineListQuery>, limit: number, offset: number) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.status !== 'ALL') {
    where.push('fb.fine_status = ?');
    params.push(query.status);
  }
  if (query.q) {
    const like = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
    where.push(`(CONCAT(pa.first_name, ' ', pa.last_name) LIKE ? OR pa.library_card LIKE ? OR b.title LIKE ?)`);
    params.push(like, like, like);
  }
  const from = `FROM v_fine_balances AS fb
     INNER JOIN book_issues AS bi ON bi.issue_id = fb.issue_id
     INNER JOIN patrons AS pa ON pa.patron_id = fb.patron_id
     INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
     INNER JOIN books AS b ON b.book_id = bc.book_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const rows = await select(
    pools.staff,
    `SELECT fb.fine_id, fb.issue_id, fb.fine_type, fb.amount, fb.waived_amount, fb.paid_amount,
            fb.outstanding_amount, fb.fine_status, fb.assessed_at,
            pa.patron_id, pa.library_card, CONCAT(pa.first_name, ' ', pa.last_name) AS patron_name,
            b.book_id, b.title
     ${from}
     ORDER BY fb.assessed_at DESC, fb.fine_id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [count] = await select<{ total: number; outstanding: number | null }>(
    pools.staff,
    `SELECT COUNT(*) AS total, SUM(fb.outstanding_amount) AS outstanding ${from}`,
    params,
  );
  return { rows, total: Number(count.total), outstanding: Number(count.outstanding ?? 0) };
}

staffCirculationRouter.get('/fines', async (req, res) => {
  const query = FineListQuery.parse(req.query);
  const result = await listFines(query, query.pageSize, (query.page - 1) * query.pageSize);
  res.json({ ...result, page: query.page, pageSize: query.pageSize });
});

staffCirculationRouter.get('/fines/:id/payments', async (req, res) => {
  const id = Id.parse(req.params.id);
  const rows = await select(
    pools.staff,
    `SELECT p.payment_id, p.amount, p.payment_method, p.receipt_number, p.paid_at,
            CONCAT(l.first_name, ' ', l.last_name) AS received_by
     FROM payments AS p INNER JOIN librarians AS l ON l.librarian_id = p.received_by_librarian_id
     WHERE p.fine_id = ? ORDER BY p.paid_at`,
    [id],
  );
  res.json({ payments: rows });
});

staffCirculationRouter.post('/fines/:id/payments', async (req, res) => {
  const id = Id.parse(req.params.id);
  const body = z
    .object({
      amount: z.coerce.number().positive().max(10000).multipleOf(0.01, 'Use dollars and cents'),
      method: z.enum(['CASH', 'CARD', 'CHECK', 'ONLINE']),
    })
    .parse(req.body);
  const user = currentUser(req);
  const receipt = await withConnection(pools.staff, user, async (conn) => {
    await conn.query('CALL sp_pay_fine(?, ?, ?, ?, @receipt)', [id, body.amount, body.method, user.id]);
    const [row] = await select<{ receipt: string }>(conn, 'SELECT @receipt AS receipt');
    return row.receipt;
  });
  res.status(201).json({ receipt });
});

staffCirculationRouter.post('/fines/:id/waive', async (req, res) => {
  const id = Id.parse(req.params.id);
  const body = z
    .object({
      amount: z.coerce.number().positive().max(10000),
      reason: z.string().trim().min(3, 'Give a short reason').max(255),
    })
    .parse(req.body);
  const user = currentUser(req);
  await withConnection(pools.staff, user, async (conn) => {
    await conn.query('CALL sp_waive_fine(?, ?, ?, ?)', [id, body.amount, body.reason, user.id]);
  });
  res.json({ ok: true });
});
