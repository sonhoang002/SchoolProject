import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import type { ResultSetHeader } from 'mysql2/promise';
import { Router } from 'express';
import { z } from 'zod';
import { pools, select, withConnection, withTransaction } from '../db.js';
import { currentUser } from '../lib/auth.js';
import { notFound } from '../lib/errors.js';

export const staffPatronsRouter = Router();

const Id = z.coerce.number().int().positive();
// Accepts "(312) 555-0142", "312.555.0142", "" or null; stores 10 digits or NULL.
const Phone = z.preprocess(
  (v) => (v === undefined || v === null || v === '' ? null : String(v).replace(/\D/g, '')),
  z.string().regex(/^[2-9]\d{9}$/, 'Enter a 10-digit US phone number').nullable(),
);

const PatronBody = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid e-mail address')),
  phone: Phone,
  patronTypeId: z.coerce.number().int().positive(),
  departmentId: z.coerce.number().int().positive().nullish(),
});

/** Readable one-time password, e.g. "Maple-4821-Quill". */
function temporaryPassword(): string {
  const words = ['Maple', 'Quill', 'Atlas', 'Cedar', 'Folio', 'Harbor', 'Lumen', 'Orbit', 'Sage', 'Vellum', 'Willow', 'Zephyr'];
  const pick = () => words[randomInt(words.length)];
  return `${pick()}-${randomInt(1000, 10000)}-${pick()}`;
}

const ListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  typeId: z.coerce.number().int().positive().optional(),
  status: z.enum(['all', 'active', 'inactive', 'owing', 'overdue']).default('all'),
  sort: z.enum(['name', 'balance', 'loans', 'joined']).default('name'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function listPatrons(query: z.infer<typeof ListQuery>, limit: number, offset: number) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.q) {
    where.push(`(CONCAT(first_name, ' ', last_name) LIKE ? OR email LIKE ? OR library_card LIKE ? OR phone_number LIKE ?)`);
    const like = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
    params.push(like, like, like, like);
  }
  if (query.typeId) {
    where.push('patron_type_id = ?');
    params.push(query.typeId);
  }
  if (query.status === 'active') where.push('is_active = TRUE');
  if (query.status === 'inactive') where.push('is_active = FALSE');
  if (query.status === 'owing') where.push('outstanding_balance > 0');
  if (query.status === 'overdue') where.push('overdue_loans > 0');
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const order = {
    name: 'last_name, first_name',
    balance: 'outstanding_balance DESC, last_name',
    loans: 'open_loans DESC, last_name',
    joined: 'joined_on DESC, patron_id DESC',
  }[query.sort];
  const rows = await select(
    pools.staff,
    `SELECT * FROM v_patron_summary ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const [count] = await select<{ total: number }>(
    pools.staff,
    `SELECT COUNT(*) AS total FROM v_patron_summary ${whereSql}`,
    params,
  );
  return { rows, total: Number(count.total) };
}

staffPatronsRouter.get('/', async (req, res) => {
  const query = ListQuery.parse(req.query);
  const { rows, total } = await listPatrons(query, query.pageSize, (query.page - 1) * query.pageSize);
  res.json({ rows, total, page: query.page, pageSize: query.pageSize });
});

// Typeahead for the checkout desk.
staffPatronsRouter.get('/search', async (req, res) => {
  const q = z.string().trim().min(1).max(100).parse(req.query.q);
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
  const rows = await select(
    pools.staff,
    `SELECT patron_id, library_card, first_name, last_name, email, type_name, is_active,
            open_loans, overdue_loans, outstanding_balance
     FROM v_patron_summary
     WHERE library_card LIKE ? OR CONCAT(first_name, ' ', last_name) LIKE ? OR email LIKE ?
     ORDER BY is_active DESC, last_name LIMIT 8`,
    [like, like, like],
  );
  res.json({ patrons: rows });
});

staffPatronsRouter.get('/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const [patron] = await select(pools.staff, 'SELECT * FROM v_patron_summary WHERE patron_id = ?', [id]);
  if (!patron) throw notFound('Patron');
  const [loans, fines] = await Promise.all([
    select(
      pools.staff,
      `SELECT bi.issue_id, bi.copy_id, bc.barcode, b.book_id, b.title, bi.issued_at, bi.due_date,
              bi.returned_at, bi.renewal_count,
              IF(bi.returned_at IS NULL, GREATEST(DATEDIFF(CURRENT_DATE, bi.due_date), 0), 0) AS days_overdue
       FROM book_issues AS bi
       INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
       INNER JOIN books AS b ON b.book_id = bc.book_id
       WHERE bi.patron_id = ?
       ORDER BY bi.returned_at IS NULL DESC, bi.issued_at DESC
       LIMIT 100`,
      [id],
    ),
    select(
      pools.staff,
      `SELECT fb.*, b.title
       FROM v_fine_balances AS fb
       INNER JOIN book_issues AS bi ON bi.issue_id = fb.issue_id
       INNER JOIN book_copies AS bc ON bc.copy_id = bi.copy_id
       INNER JOIN books AS b ON b.book_id = bc.book_id
       WHERE fb.patron_id = ?
       ORDER BY fb.outstanding_amount > 0 DESC, fb.assessed_at DESC`,
      [id],
    ),
  ]);
  res.json({ patron, loans, fines });
});

staffPatronsRouter.post('/', async (req, res) => {
  const body = PatronBody.parse(req.body);
  const password = temporaryPassword();
  const hash = await bcrypt.hash(password, 12);
  const result = await withTransaction(pools.staff, currentUser(req), async (conn) => {
    const [last] = await select<{ card: string | null }>(
      conn,
      'SELECT MAX(library_card) AS card FROM patrons FOR UPDATE',
    );
    const nextNumber = last?.card ? Number(last.card.slice(1)) + 1 : 1;
    const card = `P${String(nextNumber).padStart(8, '0')}`;
    const [r] = await conn.query<ResultSetHeader>(
      `INSERT INTO patrons (patron_type_id, department_id, library_card, first_name, last_name,
                            email, phone_number, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [body.patronTypeId, body.departmentId ?? null, card, body.firstName, body.lastName,
       body.email, body.phone ?? null, hash],
    );
    return { patronId: r.insertId, libraryCard: card };
  });
  // The temporary password is shown once to the librarian and never stored in plain text.
  res.status(201).json({ ...result, temporaryPassword: password });
});

staffPatronsRouter.put('/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const body = PatronBody.extend({ isActive: z.boolean() }).parse(req.body);
  await withConnection(pools.staff, currentUser(req), async (conn) => {
    const [r] = await conn.query<ResultSetHeader>(
      `UPDATE patrons SET first_name = ?, last_name = ?, email = ?, phone_number = ?,
              patron_type_id = ?, department_id = ?, is_active = ?
       WHERE patron_id = ?`,
      [body.firstName, body.lastName, body.email, body.phone ?? null, body.patronTypeId,
       body.departmentId ?? null, body.isActive, id],
    );
    if (r.affectedRows === 0) throw notFound('Patron');
  });
  res.json({ ok: true });
});

staffPatronsRouter.post('/:id/reset-password', async (req, res) => {
  const id = Id.parse(req.params.id);
  const password = temporaryPassword();
  const hash = await bcrypt.hash(password, 12);
  await withConnection(pools.staff, currentUser(req), async (conn) => {
    const [r] = await conn.query<ResultSetHeader>('UPDATE patrons SET password_hash = ? WHERE patron_id = ?', [hash, id]);
    if (r.affectedRows === 0) throw notFound('Patron');
  });
  res.json({ temporaryPassword: password });
});

staffPatronsRouter.delete('/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  await withConnection(pools.staff, currentUser(req), async (conn) => {
    const [r] = await conn.query<ResultSetHeader>('DELETE FROM patrons WHERE patron_id = ?', [id]);
    if (r.affectedRows === 0) throw notFound('Patron');
  });
  res.status(204).end();
});

export { ListQuery as PatronListQuery };
