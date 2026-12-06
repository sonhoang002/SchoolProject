import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { Router } from 'express';
import { z } from 'zod';
import { pools, select, withConnection, withTransaction } from '../db.js';
import { currentUser } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';

/** Catalog maintenance for librarians: titles, contributors and copies. */
export const staffCatalogRouter = Router();

const Id = z.coerce.number().int().positive();
const Condition = z.enum(['NEW', 'GOOD', 'WORN', 'DAMAGED']);
const Status = z.enum(['ACTIVE', 'MAINTENANCE', 'LOST', 'WITHDRAWN']);
const Shelf = z.string().trim().min(1).max(20);

const BookBody = z.object({
  title: z.string().trim().min(1, 'Title is required').max(300),
  description: z.string().trim().max(20000).nullish(),
  publisherName: z.string().trim().max(150).nullish(),
  categoryId: z.coerce.number().int().positive().nullish(),
  listPrice: z.coerce.number().min(0).max(99999),
  publicationYear: z.coerce.number().int().min(1450).max(2100).nullish(),
  publicationMonth: z.coerce.number().int().min(1).max(12).nullish(),
  authors: z
    .array(
      z.object({
        firstName: z.string().trim().max(100).nullish(),
        lastName: z.string().trim().min(1, 'Contributor last name is required').max(150),
        roleCode: z.string().regex(/^[A-Z]{3}$/).default('AUT'),
      }),
    )
    .max(20)
    .default([]),
});

const NewBookBody = BookBody.extend({
  copies: z.coerce.number().int().min(0).max(20).default(1),
  shelfLocation: Shelf.default('NEW-00'),
});

async function findOrCreatePublisher(conn: PoolConnection, name: string | null | undefined) {
  if (!name) return null;
  // LAST_INSERT_ID(expr) makes insertId return the existing row's id on a duplicate.
  const [r] = await conn.query<ResultSetHeader>(
    `INSERT INTO publishers (publisher_name) VALUES (?)
     ON DUPLICATE KEY UPDATE publisher_id = LAST_INSERT_ID(publisher_id)`,
    [name],
  );
  return r.insertId;
}

async function setAuthors(conn: PoolConnection, bookId: number, authors: z.infer<typeof BookBody>['authors']) {
  await conn.query('DELETE FROM book_authors WHERE book_id = ?', [bookId]);
  const seen = new Set<string>();
  let order = 0;
  for (const a of authors) {
    const first = a.firstName || null;
    const [existing] = await select<{ author_id: number }>(
      conn,
      `SELECT author_id FROM authors WHERE last_name = ? AND first_name <=> ? LIMIT 1`,
      [a.lastName, first],
    );
    let authorId = existing?.author_id;
    if (!authorId) {
      const [r] = await conn.query<ResultSetHeader>(
        'INSERT INTO authors (last_name, first_name) VALUES (?, ?)',
        [a.lastName, first],
      );
      authorId = r.insertId;
    }
    const key = `${authorId}:${a.roleCode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await conn.query(
      'INSERT INTO book_authors (book_id, author_id, role_code, author_order) VALUES (?, ?, ?, ?)',
      [bookId, authorId, a.roleCode, ++order],
    );
  }
}

async function addCopies(conn: PoolConnection, bookId: number, count: number, shelf: string, condition = 'NEW') {
  if (count <= 0) return [];
  // Lock the highest barcode so two librarians cannot mint the same number.
  const [last] = await select<{ barcode: string | null }>(
    conn,
    'SELECT MAX(barcode) AS barcode FROM book_copies FOR UPDATE',
  );
  let next = last?.barcode ? Number(last.barcode) + 1 : 31000000001;
  const barcodes: string[] = [];
  for (let i = 0; i < count; i++, next++) {
    const barcode = String(next);
    await conn.query(
      `INSERT INTO book_copies (book_id, barcode, shelf_location, acquired_on, copy_condition)
       VALUES (?, ?, ?, CURRENT_DATE, ?)`,
      [bookId, barcode, shelf, condition],
    );
    barcodes.push(barcode);
  }
  return barcodes;
}

staffCatalogRouter.get('/lookups', async (req, res) => {
  const pool = pools.staff;
  const [patronTypes, departments, roles] = await Promise.all([
    select(pool, 'SELECT * FROM patron_types ORDER BY patron_type_id'),
    select(pool, 'SELECT department_id, department_code, department_name FROM departments ORDER BY department_name'),
    select(pool, 'SELECT role_code, role_name FROM contributor_roles ORDER BY role_name'),
  ]);
  currentUser(req);
  res.json({ patronTypes, departments, roles });
});

staffCatalogRouter.post('/books', async (req, res) => {
  const body = NewBookBody.parse(req.body);
  if (body.publicationMonth && !body.publicationYear) {
    throw new HttpError(400, 'A publication month needs a publication year.');
  }
  const result = await withTransaction(pools.staff, currentUser(req), async (conn) => {
    const publisherId = await findOrCreatePublisher(conn, body.publisherName);
    const [r] = await conn.query<ResultSetHeader>(
      `INSERT INTO books (title, book_description, publisher_id, category_id, list_price,
                          publication_year, publication_month)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [body.title, body.description || null, publisherId, body.categoryId ?? null, body.listPrice,
       body.publicationYear ?? null, body.publicationMonth ?? null],
    );
    await setAuthors(conn, r.insertId, body.authors);
    const barcodes = await addCopies(conn, r.insertId, body.copies, body.shelfLocation);
    return { bookId: r.insertId, barcodes };
  });
  res.status(201).json(result);
});

staffCatalogRouter.put('/books/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const body = BookBody.parse(req.body);
  if (body.publicationMonth && !body.publicationYear) {
    throw new HttpError(400, 'A publication month needs a publication year.');
  }
  await withTransaction(pools.staff, currentUser(req), async (conn) => {
    const publisherId = await findOrCreatePublisher(conn, body.publisherName);
    const [r] = await conn.query<ResultSetHeader>(
      `UPDATE books SET title = ?, book_description = ?, publisher_id = ?, category_id = ?,
              list_price = ?, publication_year = ?, publication_month = ?
       WHERE book_id = ?`,
      [body.title, body.description || null, publisherId, body.categoryId ?? null, body.listPrice,
       body.publicationYear ?? null, body.publicationMonth ?? null, id],
    );
    if (r.affectedRows === 0) throw notFound('Book');
    await setAuthors(conn, id, body.authors);
  });
  res.json({ ok: true });
});

staffCatalogRouter.delete('/books/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  await withTransaction(pools.staff, currentUser(req), async (conn) => {
    // Copies that never circulated can go; a copy with loan history makes
    // the foreign key refuse the delete and the whole transaction rolls back.
    await conn.query('DELETE FROM book_copies WHERE book_id = ?', [id]);
    const [r] = await conn.query<ResultSetHeader>('DELETE FROM books WHERE book_id = ?', [id]);
    if (r.affectedRows === 0) throw notFound('Book');
  });
  res.status(204).end();
});

staffCatalogRouter.post('/books/:id/copies', async (req, res) => {
  const id = Id.parse(req.params.id);
  const body = z
    .object({ count: z.coerce.number().int().min(1).max(20).default(1), shelfLocation: Shelf, condition: Condition.default('NEW') })
    .parse(req.body);
  const barcodes = await withTransaction(pools.staff, currentUser(req), async (conn) => {
    const [book] = await select(conn, 'SELECT book_id FROM books WHERE book_id = ?', [id]);
    if (!book) throw notFound('Book');
    return addCopies(conn, id, body.count, body.shelfLocation, body.condition);
  });
  res.status(201).json({ barcodes });
});

staffCatalogRouter.patch('/copies/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const body = z
    .object({ inventoryStatus: Status.optional(), condition: Condition.optional(), shelfLocation: Shelf.optional() })
    .parse(req.body);
  if (body.inventoryStatus === 'LOST') {
    throw new HttpError(400, 'Use "Mark lost" on the loan so the patron is charged; or withdraw the copy instead.');
  }
  await withConnection(pools.staff, currentUser(req), async (conn) => {
    const [r] = await conn.query<ResultSetHeader>(
      `UPDATE book_copies
       SET inventory_status = COALESCE(?, inventory_status),
           copy_condition = COALESCE(?, copy_condition),
           shelf_location = COALESCE(?, shelf_location)
       WHERE copy_id = ?`,
      [body.inventoryStatus ?? null, body.condition ?? null, body.shelfLocation ?? null, id],
    );
    if (r.affectedRows === 0) throw notFound('Copy');
  });
  res.json({ ok: true });
});

staffCatalogRouter.delete('/copies/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  await withConnection(pools.staff, currentUser(req), async (conn) => {
    const [r] = await conn.query<ResultSetHeader>('DELETE FROM book_copies WHERE copy_id = ?', [id]);
    if (r.affectedRows === 0) throw notFound('Copy');
  });
  res.status(204).end();
});

// Barcode scan at the desk: what is this item and who has it?
staffCatalogRouter.get('/copies/lookup', async (req, res) => {
  const barcode = z.string().trim().regex(/^\d{11}$/, 'Barcodes are 11 digits').parse(req.query.barcode);
  const [copy] = await select(
    pools.staff,
    `SELECT cs.copy_id, cs.barcode, cs.shelf_location, cs.copy_condition, cs.inventory_status,
            cs.availability, cs.due_date, b.book_id, b.title,
            ol.issue_id, ol.patron_id, ol.patron_name, ol.library_card, ol.days_overdue, ol.accrued_fine
     FROM v_copy_status AS cs
     INNER JOIN books AS b ON b.book_id = cs.book_id
     LEFT JOIN v_open_loans AS ol ON ol.copy_id = cs.copy_id
     WHERE cs.barcode = ?`,
    [barcode],
  );
  if (!copy) throw notFound('Copy');
  res.json({ copy });
});
