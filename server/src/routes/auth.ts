import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { pools, select } from '../db.js';
import { endSession, startSession, type SessionUser } from '../lib/auth.js';
import { HttpError } from '../lib/errors.js';

export const authRouter = Router();

// Slow down password guessing: 10 attempts per 15 minutes per IP address.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' },
});

const LoginBody = z.object({
  email: z.string().trim().toLowerCase().max(254),
  password: z.string().min(1).max(200),
});

// Compared against when the e-mail is unknown, so a wrong e-mail and a wrong
// password take the same time (prevents discovering valid e-mail addresses).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

interface CredentialRow {
  id: number;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  is_active: number;
  is_admin: number;
  card: string | null;
}

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = LoginBody.parse(req.body);

  // The lms_auth account can read only these credential columns.
  let role: SessionUser['role'] = 'librarian';
  let [row] = await select<CredentialRow>(
    pools.auth,
    `SELECT librarian_id AS id, email, password_hash, first_name, last_name,
            is_active, is_admin, NULL AS card
     FROM librarians WHERE email = ?`,
    [email],
  );
  if (!row) {
    role = 'patron';
    [row] = await select<CredentialRow>(
      pools.auth,
      `SELECT patron_id AS id, email, password_hash, first_name, last_name,
              is_active, 0 AS is_admin, library_card AS card
       FROM patrons WHERE email = ?`,
      [email],
    );
  }

  const ok = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new HttpError(401, 'Incorrect e-mail or password.');
  if (!row.is_active) throw new HttpError(403, 'This account is inactive. Please contact the library.');

  const user: SessionUser = {
    id: row.id,
    role,
    name: `${row.first_name} ${row.last_name}`,
    email: row.email,
    isAdmin: Boolean(row.is_admin),
    card: row.card,
  };
  startSession(res, user);
  res.json({ user });
});

authRouter.get('/me', (req, res) => {
  if (!req.user) throw new HttpError(401, 'Not signed in.');
  res.json({ user: req.user });
});

authRouter.post('/logout', (_req, res) => {
  endSession(res);
  res.status(204).end();
});
