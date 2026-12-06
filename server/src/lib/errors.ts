import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Record') => new HttpError(404, `${what} not found.`);

interface MysqlError {
  errno?: number;
  code?: string;
  sqlMessage?: string;
}

function isMysqlError(err: unknown): err is MysqlError {
  return typeof err === 'object' && err !== null && 'errno' in err && 'sqlMessage' in err;
}

/**
 * Translate errors into safe JSON responses. Business-rule violations raised
 * by our triggers/procedures (SIGNAL SQLSTATE '45000') carry a message that
 * was written for people, so it is passed through. Anything unexpected is
 * logged on the server and the client only sees a generic message.
 */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Some fields are invalid.',
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (isMysqlError(err)) {
    switch (err.errno) {
      case 1644: // SIGNAL from a trigger or procedure
        res.status(409).json({ error: err.sqlMessage });
        return;
      case 1062:
        res.status(409).json({ error: 'A record with that value already exists.', details: err.sqlMessage });
        return;
      case 1451:
        res.status(409).json({
          error: 'This record has history attached to it, so it cannot be deleted. Deactivate or withdraw it instead.',
        });
        return;
      case 1452:
        res.status(400).json({ error: 'A referenced record does not exist.' });
        return;
      case 3819:
        res.status(400).json({ error: 'A value breaks a database rule.', details: err.sqlMessage });
        return;
      case 1142:
      case 1143:
      case 1370:
        console.warn('[security] database permission denied:', err.sqlMessage);
        res.status(403).json({ error: 'Your account is not permitted to do that.' });
        return;
      case 1045:
      case 2003:
        console.error('[db] cannot connect:', err.sqlMessage ?? err.code);
        res.status(503).json({ error: 'The database is unavailable.' });
        return;
    }
  }
  if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'ECONNREFUSED') {
    res.status(503).json({ error: 'The database is unavailable.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
};
