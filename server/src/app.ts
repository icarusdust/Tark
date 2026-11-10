import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { errorHandler } from './http.ts';
import { requireAppHeader, requireUser } from './auth.ts';
import { authRouter } from './routes/auth.ts';
import { companiesRouter } from './routes/companies.ts';
import { openPixel, publicRouter } from './routes/public.ts';
import { invitesRouter } from './routes/invites.ts';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // behind a proxy (render/fly/nginx) - needed for req.ip + secure cookies
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.use(express.json({ limit: '3mb' })); // logos arrive as base64 JSON

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api', requireAppHeader);
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/companies', requireUser, companiesRouter);
  app.use('/api/invites', invitesRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route.' });
  });

  app.get('/t/o/:file', openPixel);

  // prod: serve the built client
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (process.env.NODE_ENV === 'production' && existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
