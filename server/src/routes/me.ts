import { Router } from 'express';
import { z } from 'zod';
import { callForRows, pools, select, withConnection } from '../db.js';
import { currentUser } from '../lib/auth.js';
import { ExportFormat, sendExport } from '../lib/export.js';

/**
 * Patron self-service. Runs on the lms_patron account, which cannot SELECT
 * loans or fines at all; it can only CALL the sp_patron_* procedures. The
 * patron id always comes from the signed session, never from the request.
 */
export const meRouter = Router();

meRouter.get('/profile', async (req, res) => {
  const user = currentUser(req);
  const [profile] = await callForRows(pools.patron, 'CALL sp_patron_profile(?)', [user.id]);
  res.json({ profile });
});

meRouter.get('/loans', async (req, res) => {
  const user = currentUser(req);
  const loans = await callForRows(pools.patron, 'CALL sp_patron_loans(?)', [user.id]);
  res.json({ loans });
});

meRouter.get('/fines', async (req, res) => {
  const user = currentUser(req);
  const fines = await callForRows(pools.patron, 'CALL sp_patron_fines(?)', [user.id]);
  res.json({ fines });
});

meRouter.post('/loans/:id/renew', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const user = currentUser(req);
  const dueDate = await withConnection(pools.patron, user, async (conn) => {
    await conn.query('CALL sp_patron_renew(?, ?, @due)', [id, user.id]);
    const [row] = await select<{ due: string }>(conn, 'SELECT @due AS due');
    return row.due;
  });
  res.json({ issueId: id, dueDate });
});

meRouter.get('/export', async (req, res) => {
  const user = currentUser(req);
  const format = ExportFormat.parse(req.query.format);
  const what = z.enum(['loans', 'fines']).default('loans').parse(req.query.what);
  const rows = await callForRows(pools.patron, what === 'loans' ? 'CALL sp_patron_loans(?)' : 'CALL sp_patron_fines(?)', [user.id]);
  sendExport(res, rows, format, `my-${what}`, what === 'loans' ? 'loan' : 'fine');
});
