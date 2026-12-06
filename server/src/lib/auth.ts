import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config, isProduction } from '../config.js';
import { HttpError } from './errors.js';

export const SESSION_COOKIE = 'lms_session';
const SESSION_HOURS = 8;

const SessionSchema = z.object({
  id: z.number().int().positive(),
  role: z.enum(['librarian', 'patron']),
  name: z.string(),
  email: z.string(),
  isAdmin: z.boolean(),
  card: z.string().nullable(),
});
export type SessionUser = z.infer<typeof SessionSchema>;

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

export function startSession(res: Response, user: SessionUser): void {
  const token = jwt.sign(user, config.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${SESSION_HOURS}h`,
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, // not readable by page scripts (XSS cannot steal it)
    sameSite: 'strict', // not sent on cross-site requests (CSRF)
    secure: isProduction,
    maxAge: SESSION_HOURS * 3600 * 1000,
    path: '/',
  });
}

export function endSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Reads the session cookie if present; never throws. */
export const loadSession: RequestHandler = (req, _res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string') {
    try {
      const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
      const parsed = SessionSchema.safeParse(payload);
      if (parsed.success) req.user = parsed.data;
    } catch {
      // expired or tampered token: treat as signed out
    }
  }
  next();
};

export function requireRole(...roles: SessionUser['role'][]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Please sign in.'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this page.'));
    next();
  };
}

export function currentUser(req: Request): SessionUser {
  if (!req.user) throw new HttpError(401, 'Please sign in.');
  return req.user;
}
