import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { HttpError } from './lib/util.js';
import { requireAuth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import masterRoutes from './routes/master.js';
import docRoutes from './routes/docs.js';
import inventoryRoutes from './routes/inventory.js';
import financeRoutes from './routes/finance.js';
import adminRoutes from './routes/admin.js';
import reportRoutes from './routes/reports.js';
import retreadRoutes from './routes/retread.js';
import companyRoutes from './routes/companies.js';
import searchRoutes from './routes/search.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date() }));
  app.use('/api/auth', authRoutes);

  // everything below needs a signed-in user
  app.use('/api', requireAuth);
  app.use('/api', companyRoutes);
  app.use('/api', masterRoutes);
  app.use('/api', docRoutes);
  app.use('/api', inventoryRoutes);
  app.use('/api', financeRoutes);
  app.use('/api', adminRoutes);
  app.use('/api', reportRoutes);
  app.use('/api', searchRoutes);
  app.use('/api/retread', retreadRoutes);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'No such API route')));

  // In production the API also serves the built front end (frontend/dist).
  const dist = path.resolve(here, '../../frontend/dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid JSON' });
    if (err?.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors).map((e) => e.message).join('. ') });
    if (err?.code === 11000) return res.status(409).json({ error: 'That number or code is already in use. Try again.' });
    console.error('[api]', err);
    return res.status(500).json({ error: 'Something went wrong on the server. Nothing was saved by this step; try again.' });
  });

  return app;
}
