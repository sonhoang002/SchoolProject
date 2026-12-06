import cookieParser from 'cookie-parser';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, isProduction } from './config.js';
import { pools } from './db.js';
import { loadSession, requireRole } from './lib/auth.js';
import { HttpError, errorHandler } from './lib/errors.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { meRouter } from './routes/me.js';
import { staffCatalogRouter } from './routes/staffCatalog.js';
import { staffCirculationRouter } from './routes/staffCirculation.js';
import { staffPatronsRouter } from './routes/staffPatrons.js';
import { staffReportsRouter } from './routes/staffReports.js';

/**
 * Cross-site request forgery guard. The session cookie is SameSite=Strict,
 * and as a second layer any state-changing request must come from our own
 * front end (matching Origin header) and carry JSON.
 */
const sameOriginWrites: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  const self = `${req.protocol}://${req.get('host')}`;
  if (origin && origin !== config.CLIENT_ORIGIN && origin !== self) {
    return next(new HttpError(403, 'Cross-site request blocked.'));
  }
  const length = req.get('content-length');
  const hasBody = (length !== undefined && length !== '0') || req.get('transfer-encoding') !== undefined;
  if (hasBody && !req.is('application/json')) {
    return next(new HttpError(415, 'Requests must be JSON.'));
  }
  next();
};

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind a host's proxy (Render), trust its X-Forwarded-* headers so req.ip is
  // the real visitor (rate limiting) and req.protocol is https (origin check).
  app.set('trust proxy', config.TRUST_PROXY_HOPS ?? 'loopback');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          // Only force HTTPS when actually deployed behind HTTPS.
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      strictTransportSecurity: isProduction,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(loadSession);

  const api = express.Router();
  api.use(sameOriginWrites);
  api.get('/health', async (_req, res) => {
    // Proves the app can reach MySQL with its least-privilege account.
    await pools.auth.query('SELECT 1');
    res.json({ ok: true, database: 'connected' });
  });
  api.use('/auth', authRouter);
  api.use('/catalog', requireRole('librarian', 'patron'), catalogRouter);
  api.use('/me', requireRole('patron'), meRouter);
  api.use('/staff', requireRole('librarian'), staffCatalogRouter);
  api.use('/staff/patrons', requireRole('librarian'), staffPatronsRouter);
  api.use('/staff', requireRole('librarian'), staffCirculationRouter);
  api.use('/staff', requireRole('librarian'), staffReportsRouter);
  api.use((_req, _res, next) => next(new HttpError(404, 'Unknown API route.')));
  app.use('/api', api);

  // In production the server also hosts the built React app.
  // (src/app.ts under tsx, dist/src/app.js after tsc)
  const here = path.dirname(fileURLToPath(import.meta.url));
  const distDir = [path.resolve(here, '../../client/dist'), path.resolve(here, '../../../client/dist')].find((d) =>
    existsSync(path.join(d, 'index.html')),
  );
  if (distDir) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
