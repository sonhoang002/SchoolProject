import type { Pool, PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { select } from '../db.js';

export const CatalogFilters = z.object({
  q: z.string().trim().max(200).optional(),
  author: z.string().trim().max(100).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  publisherId: z.coerce.number().int().positive().optional(),
  yearFrom: z.coerce.number().int().min(1000).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1000).max(2100).optional(),
  availableOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sort: z.enum(['relevance', 'title', 'year_desc', 'year_asc', 'price_asc', 'price_desc', 'newest']).default('relevance'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type CatalogFilters = z.infer<typeof CatalogFilters>;

// InnoDB's default full-text stopword list; such words cannot be required.
const STOPWORDS = new Set(
  'a about an are as at be by com de en for from how i in is it la of on or that the this to was what when where who will with und www'.split(' '),
);

/**
 * Turn free text into a safe BOOLEAN MODE expression: every meaningful word
 * becomes required (+) with prefix matching (*). Operators typed by the user
 * are stripped so they cannot change the query's meaning.
 */
export function toBooleanQuery(text: string): string | null {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/'/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .slice(0, 8);
  return words.length ? words.map((w) => `+${w}*`).join(' ') : null;
}

interface Built {
  where: string;
  params: unknown[];
  scoreSql: string;
  scoreParams: unknown[];
  cte: string;
  cteParams: unknown[];
}

function buildWhere(f: CatalogFilters): Built {
  const clauses: string[] = [];
  const params: unknown[] = [];
  let scoreSql = '0';
  const scoreParams: unknown[] = [];
  let cte = '';
  const cteParams: unknown[] = [];

  if (f.q) {
    const boolean = toBooleanQuery(f.q);
    if (boolean) {
      clauses.push('MATCH(b.title, b.book_description) AGAINST (? IN BOOLEAN MODE)');
      params.push(boolean);
      // Titles that start with the search text rank first, then FT score.
      scoreSql = '(b.title LIKE ?) * 100 + MATCH(b.title, b.book_description) AGAINST (? IN BOOLEAN MODE)';
      scoreParams.push(`${f.q.replace(/[%_\\]/g, '\\$&')}%`, boolean);
    } else {
      clauses.push('b.title LIKE ?');
      params.push(`%${f.q.replace(/[%_\\]/g, '\\$&')}%`);
    }
  }
  if (f.author) {
    clauses.push(`b.book_id IN (
        SELECT ba.book_id FROM book_authors AS ba
        INNER JOIN authors AS a ON a.author_id = ba.author_id
        WHERE CONCAT_WS(' ', a.first_name, a.last_name) LIKE ?
           OR CONCAT_WS(', ', a.last_name, a.first_name) LIKE ?)`);
    const like = `%${f.author.replace(/[%_\\]/g, '\\$&')}%`;
    params.push(like, like);
  }
  if (f.categoryId) {
    // The chosen category plus everything beneath it in the tree.
    cte = `WITH RECURSIVE subtree AS (
        SELECT category_id FROM categories WHERE category_id = ?
        UNION ALL
        SELECT c.category_id FROM categories AS c
        INNER JOIN subtree AS s ON c.parent_category_id = s.category_id)`;
    cteParams.push(f.categoryId);
    clauses.push('b.category_id IN (SELECT category_id FROM subtree)');
  }
  if (f.publisherId) {
    clauses.push('b.publisher_id = ?');
    params.push(f.publisherId);
  }
  if (f.yearFrom) {
    clauses.push('b.publication_year >= ?');
    params.push(f.yearFrom);
  }
  if (f.yearTo) {
    clauses.push('b.publication_year <= ?');
    params.push(f.yearTo);
  }
  if (f.availableOnly) {
    clauses.push(`EXISTS (SELECT 1 FROM v_copy_status AS cs
        WHERE cs.book_id = b.book_id AND cs.availability = 'AVAILABLE')`);
  }
  return {
    where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
    scoreSql,
    scoreParams,
    cte,
    cteParams,
  };
}

const ORDER: Record<CatalogFilters['sort'], string> = {
  relevance: 'score DESC, b.title ASC',
  title: 'b.title ASC',
  year_desc: 'b.publication_year IS NULL, b.publication_year DESC, b.title',
  year_asc: 'b.publication_year IS NULL, b.publication_year ASC, b.title',
  price_asc: 'b.list_price ASC, b.title',
  price_desc: 'b.list_price DESC, b.title',
  newest: 'b.book_id DESC',
};

export interface CatalogRow {
  book_id: number;
  title: string;
  publication_year: number | null;
  publication_month: number | null;
  list_price: number;
  publisher_name: string | null;
  category_path: string | null;
  authors: string | null;
  total_copies: number;
  available_copies: number;
}

export async function searchCatalog(
  conn: Pool | PoolConnection,
  f: CatalogFilters,
  opts: { limit?: number; offset?: number; withCount?: boolean } = {},
): Promise<{ rows: CatalogRow[]; total: number | null }> {
  const built = buildWhere(f);
  const limit = opts.limit ?? f.pageSize;
  const offset = opts.offset ?? (f.page - 1) * f.pageSize;
  const sort = f.sort === 'relevance' && built.scoreSql === '0' ? 'title' : f.sort;

  const ids = await select<{ book_id: number }>(
    conn,
    `${built.cte}
     SELECT b.book_id, ${built.scoreSql} AS score
     FROM books AS b
     ${built.where}
     ORDER BY ${ORDER[sort]}
     LIMIT ? OFFSET ?`,
    [...built.cteParams, ...built.scoreParams, ...built.params, limit, offset],
  );

  let total: number | null = null;
  if (opts.withCount !== false) {
    const [countRow] = await select<{ total: number }>(
      conn,
      `${built.cte} SELECT COUNT(*) AS total FROM books AS b ${built.where}`,
      [...built.cteParams, ...built.params],
    );
    total = Number(countRow?.total ?? 0);
  }
  if (ids.length === 0) return { rows: [], total: total ?? 0 };

  const idList = ids.map((r) => r.book_id);
  const details = await select<CatalogRow>(
    conn,
    `SELECT b.book_id, b.title, b.publication_year, b.publication_month, b.list_price,
            p.publisher_name, cp.category_path,
            (SELECT GROUP_CONCAT(CONCAT_WS(' ', a.first_name, a.last_name)
                                 ORDER BY ba.author_order SEPARATOR ', ')
             FROM book_authors AS ba INNER JOIN authors AS a ON a.author_id = ba.author_id
             WHERE ba.book_id = b.book_id) AS authors,
            (SELECT COUNT(*) FROM v_copy_status AS cs
             WHERE cs.book_id = b.book_id AND cs.availability IN ('AVAILABLE', 'ON_LOAN')) AS total_copies,
            (SELECT COUNT(*) FROM v_copy_status AS cs
             WHERE cs.book_id = b.book_id AND cs.availability = 'AVAILABLE') AS available_copies
     FROM books AS b
     LEFT JOIN publishers AS p ON p.publisher_id = b.publisher_id
     LEFT JOIN v_category_paths AS cp ON cp.category_id = b.category_id
     WHERE b.book_id IN (?)`,
    [idList],
  );
  const byId = new Map(details.map((d) => [d.book_id, d]));
  const rows = idList.map((id) => byId.get(id)).filter((r): r is CatalogRow => !!r);
  return { rows, total };
}
