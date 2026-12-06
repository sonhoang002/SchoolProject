import { Router } from 'express';
import { z } from 'zod';
import { poolFor, select } from '../db.js';
import { currentUser } from '../lib/auth.js';
import { CatalogFilters, searchCatalog, toBooleanQuery } from '../lib/catalogQuery.js';
import { notFound } from '../lib/errors.js';

/** Catalog browsing, available to every signed-in user. */
export const catalogRouter = Router();

const Id = z.coerce.number().int().positive();

catalogRouter.get('/books', async (req, res) => {
  const filters = CatalogFilters.parse(req.query);
  const pool = poolFor(currentUser(req));
  const result = await searchCatalog(pool, filters);
  res.json({ ...result, page: filters.page, pageSize: filters.pageSize });
});

// Search-as-you-type suggestions for the search box.
catalogRouter.get('/suggest', async (req, res) => {
  const q = z.string().trim().max(100).parse(req.query.q ?? '');
  const boolean = toBooleanQuery(q);
  if (!boolean) return void res.json({ titles: [], authors: [] });
  const pool = poolFor(currentUser(req));
  const like = `${q.replace(/[%_\\]/g, '\\$&')}%`;
  const [titles, authors] = await Promise.all([
    select(
      pool,
      `SELECT book_id, title, publication_year
       FROM books
       WHERE MATCH(title, book_description) AGAINST (? IN BOOLEAN MODE)
       ORDER BY (title LIKE ?) DESC, MATCH(title, book_description) AGAINST (? IN BOOLEAN MODE) DESC
       LIMIT 6`,
      [boolean, like, boolean],
    ),
    select(
      pool,
      `SELECT a.author_id, CONCAT_WS(' ', a.first_name, a.last_name) AS name,
              COUNT(*) AS books
       FROM authors AS a INNER JOIN book_authors AS ba ON ba.author_id = a.author_id
       WHERE a.last_name LIKE ? OR a.first_name LIKE ?
       GROUP BY a.author_id
       ORDER BY books DESC
       LIMIT 4`,
      [like, like],
    ),
  ]);
  res.json({ titles, authors });
});

catalogRouter.get('/books/:id', async (req, res) => {
  const id = Id.parse(req.params.id);
  const pool = poolFor(currentUser(req));
  const [book] = await select(
    pool,
    `SELECT b.book_id, b.title, b.book_description, b.list_price, b.publication_year,
            b.publication_month, b.category_id, b.publisher_id, b.added_on,
            p.publisher_name, cp.category_path, cp.top_category_id
     FROM books AS b
     LEFT JOIN publishers AS p ON p.publisher_id = b.publisher_id
     LEFT JOIN v_category_paths AS cp ON cp.category_id = b.category_id
     WHERE b.book_id = ?`,
    [id],
  );
  if (!book) throw notFound('Book');

  const [authors, copies, related] = await Promise.all([
    select(
      pool,
      `SELECT a.author_id, a.first_name, a.last_name, ba.role_code, cr.role_name, ba.author_order
       FROM book_authors AS ba
       INNER JOIN authors AS a ON a.author_id = ba.author_id
       INNER JOIN contributor_roles AS cr ON cr.role_code = ba.role_code
       WHERE ba.book_id = ? ORDER BY ba.author_order`,
      [id],
    ),
    select(
      pool,
      `SELECT copy_id, barcode, shelf_location, copy_condition, inventory_status,
              availability, due_date
       FROM v_copy_status WHERE book_id = ? ORDER BY barcode`,
      [id],
    ),
    // "You might also like": other titles in the same subject.
    book.category_id
      ? select(
          pool,
          `SELECT b.book_id, b.title, b.publication_year
           FROM books AS b
           WHERE b.category_id = ? AND b.book_id <> ?
           ORDER BY ABS(COALESCE(b.publication_year, 0) - ?) , b.book_id
           LIMIT 6`,
          [book.category_id, id, book.publication_year ?? 0],
        )
      : Promise.resolve([]),
  ]);
  res.json({ book, authors, copies, related });
});

// Children of a category (or the top level). Used by the cascading picker.
catalogRouter.get('/categories', async (req, res) => {
  const parentId = req.query.parentId ? Id.parse(req.query.parentId) : null;
  const pool = poolFor(currentUser(req));
  const rows = await select(
    pool,
    `SELECT c.category_id, c.category_name,
            EXISTS (SELECT 1 FROM categories AS k WHERE k.parent_category_id = c.category_id) AS has_children
     FROM categories AS c
     WHERE c.parent_key = ?
     ORDER BY c.category_name`,
    [parentId ?? 0],
  );
  res.json({ categories: rows.map((r) => ({ ...r, has_children: Boolean(r.has_children) })) });
});

catalogRouter.get('/categories/:id/path', async (req, res) => {
  const id = Id.parse(req.params.id);
  const pool = poolFor(currentUser(req));
  // Walk up the tree so the picker can pre-select every level.
  const rows = await select(
    pool,
    `WITH RECURSIVE up AS (
        SELECT category_id, parent_category_id, category_name, 0 AS lvl
        FROM categories WHERE category_id = ?
        UNION ALL
        SELECT c.category_id, c.parent_category_id, c.category_name, up.lvl + 1
        FROM categories AS c INNER JOIN up ON c.category_id = up.parent_category_id)
     SELECT category_id, category_name FROM up ORDER BY lvl DESC`,
    [id],
  );
  res.json({ path: rows });
});

catalogRouter.get('/publishers', async (req, res) => {
  const q = z.string().trim().max(100).parse(req.query.q ?? '');
  const pool = poolFor(currentUser(req));
  const rows = await select(
    pool,
    `SELECT publisher_id, publisher_name FROM publishers
     WHERE publisher_name LIKE ? ORDER BY publisher_name LIMIT 10`,
    [`${q.replace(/[%_\\]/g, '\\$&')}%`],
  );
  res.json({ publishers: rows });
});
