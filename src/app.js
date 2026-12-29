import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { authModule } from './auth.js';
import { ApiError, ok } from './http.js';
import { need } from './perm.js';
import { feedbackRouter } from './routes/feedback.js';
import { approversRouter } from './routes/approvers.js';
import { jdRouter } from './routes/jd.js';
import { libraryRouter } from './routes/library.js';
import { listsRouter } from './routes/lists.js';
import { todoRouter } from './routes/todo.js';
import { resultsRouter } from './routes/results.js';
import { revisionsRouter } from './routes/revisions.js';
import { teamsRouter } from './routes/teams.js';
import { usersRouter } from './routes/users.js';

const root = fileURLToPath(new URL('..', import.meta.url));
export const version = JSON.parse(readFileSync(`${root}package.json`, 'utf8')).version;

export function createApp({ pool, config, log = console }) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.today = config.today; app.locals.firstYear = config.firstYear; // tests and trials set their own
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow',
    });
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try { await pool.query('SELECT 1'); } catch (error) {
      log.error('Health check: database not reachable:', error.code || error.message);
      return res.status(503).json({ success: false, message: 'Database not reachable', data: { version, database: 'down' } });
    }
    ok(res, { version, database: 'up' });
  });

  const auth = authModule(pool, config, log);
  const api = express.Router();
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  // Writes must come from this site's own pages: together with the strict cookie this blocks cross-site requests.
  api.use((req, _res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Requested-With') !== 'sti-k') throw new ApiError(403, 'Request refused', 'ORIGIN');
    next();
  });
  api.use(express.json({ limit: '200kb' }));
  api.get('/app-info', (_req, res) => ok(res, { version, environmentName: config.environmentName }));
  api.use(auth.loadUser);
  api.use('/auth', auth.router);
  api.use(auth.requireUser); // everything below needs a signed-in user
  api.use('/users', need('administer'), usersRouter(pool));
  api.use(teamsRouter(pool));
  api.use(approversRouter(pool));
  api.use(libraryRouter(pool));
  api.use(jdRouter(pool));
  api.use(listsRouter(pool));
  api.use(resultsRouter(pool));
  api.use(todoRouter(pool));
  api.use(revisionsRouter(pool));
  api.use(feedbackRouter(pool, version));
  api.use(() => { throw new ApiError(404, 'Not found', 'NOT_FOUND'); });
  app.use('/api', api);

  for (const [url, path] of [['rajdhani', '@fontsource/rajdhani'], ['open-sans', '@fontsource/open-sans'], ['sarabun', '@fontsource/sarabun'], ['icons', 'bootstrap-icons/font']]) {
    app.use(`/vendor/${url}`, express.static(`${root}node_modules/${path}`, { index: false, maxAge: '7d' }));
  }
  app.use(express.static(`${root}public`, { maxAge: 0 }));
  app.use((_req, res) => res.status(404).type('text').send('Not found'));

  app.use((error, req, res, _next) => {
    const status = error.status || 500;
    if (status >= 500) log.error(`${req.method} ${req.path}:`, error);
    const message = error instanceof ApiError ? error.message : status < 500 ? 'Request isn’t valid' : 'Something went wrong. Please try again · เกิดข้อผิดพลาด กรุณาลองใหม่';
    res.status(status).json({ success: false, message, data: null, code: error instanceof ApiError ? error.code : 'ERROR' });
  });
  return app;
}
