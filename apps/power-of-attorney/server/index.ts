import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { DEFAULT_MATTER_MASTER } from '../src/constants/powerOfAttorneyMatters.js';
import { checkDbHealth, seedPoaMatterMasterIfEmpty } from './db.js';
import { runMasterMigrations } from './masterMigrations.js';
import { createPoaMattersRouter } from './routes/poaMatters.js';
import { createPoaPrincipalsRouter } from './routes/poaPrincipals.js';
import { createPoaDeceasedRouter } from './routes/poaDeceased.js';
import { createAuditLogsRouter } from './routes/auditLogs.js';
import { createFinancialProceduresRouter, seedFinancialInstitutions } from './routes/financialProcedures.js';
import { createImprovementsRouter } from './routes/improvements.js';

const BASE = '/power-of-attorney';
const app = express();
const server = createServer(app);
const port = Number(process.env.PORT ?? 3036);
seedPoaMatterMasterIfEmpty(DEFAULT_MATTER_MASTER);
runMasterMigrations();
seedFinancialInstitutions();

app.use(express.json());
app.get(BASE, (req, res, next) => {
  if (req.path.endsWith('/')) return next();
  return res.redirect(302, `${BASE}/${req.originalUrl.slice(req.path.length)}`);
});
app.get(`${BASE}/api/health`, (_req, res) => {
  const error = checkDbHealth();
  return error === null ? res.json({ status: 'ok', database: 'ok' })
    : res.status(503).json({ status: 'degraded', database: error });
});
app.use(`${BASE}/api`, (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use(`${BASE}/api/poa-matters`, createPoaMattersRouter());
app.use(`${BASE}/api/poa-principals`, createPoaPrincipalsRouter());
app.use(`${BASE}/api/poa-deceased`, createPoaDeceasedRouter());
app.use(`${BASE}/api/audit-logs`, createAuditLogsRouter());
app.use(`${BASE}/api/financial-procedures`, createFinancialProceduresRouter());
app.use(`${BASE}/api/improvements`, createImprovementsRouter());
app.use(`${BASE}/api`, (_req, res) => { res.status(404).json({ error: 'APIが見つかりません。' }); });
for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
  app.use(`${BASE}/pdfjs-assets/${directory}`, express.static(path.resolve('node_modules/pdfjs-dist', directory)));
}

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve('dist');
  app.use(BASE, express.static(dist));
  app.get(`${BASE}/{*splat}`, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer: viteServer } = await import('vite');
  const vite = await viteServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
}
server.listen(port, '0.0.0.0', () => console.log(`power-of-attorney ready on port ${port}`));
