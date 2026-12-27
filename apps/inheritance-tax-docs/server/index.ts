import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { checkDbHealth, seedAcquisitionGuideImagesIfMissing, seedDocumentMastersIfEmpty, seedIfEmpty, seedNomineePropertyFlowchartIfMissing } from './db.js';
import { createResourcesRouter } from './routes/resources.js';
import { createDocumentMastersRouter } from './routes/documentMasters.js';
import { createAuditLogsRouter } from './routes/auditLogs.js';
import { createResourceFilesRouter } from './routes/resourceFiles.js';
import { createResourcePreviewsRouter } from './routes/resourcePreviews.js';
import { createAcquisitionGuideImagesRouter } from './routes/acquisitionGuideImages.js';
import { createGuidelineRouter } from './routes/guideline.js';
import { MASTER_SEEDS } from './masterDefaults.js';
import { runMasterMigrations } from './masterMigrations.js';

const PORT = Number(process.env.PORT ?? 3003);
const BASE_PATH = '/inheritance-tax-docs';
const DATA_DIR = process.env.DATA_DIR ?? path.resolve('data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PUBLIC_FILES_DIR = path.resolve('public', 'files');
const DIST_DIR = path.resolve('dist');
const isProduction = process.env.NODE_ENV === 'production';

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Seed initial data
seedIfEmpty(UPLOADS_DIR, PUBLIC_FILES_DIR);
seedNomineePropertyFlowchartIfMissing(UPLOADS_DIR, PUBLIC_FILES_DIR);
seedAcquisitionGuideImagesIfMissing(PUBLIC_FILES_DIR);
seedDocumentMastersIfEmpty(MASTER_SEEDS);
runMasterMigrations();

const app = express();
const httpServer = createHttpServer(app);
app.use(express.json());

// 前のブックマークを残す。台帳のタブや、委任者・被相続人IDのクエリも渡す。
for (const [legacy, destination] of [['/power-of-attorney', '/power-of-attorney/'], ['/power-of-attorney/principals', '/power-of-attorney/principals']]) {
  app.get(BASE_PATH + legacy, (req, res) => {
    const queryIndex = req.originalUrl.indexOf('?');
    res.redirect(302, destination + (queryIndex < 0 ? '' : req.originalUrl.slice(queryIndex)));
  });
}
app.get(BASE_PATH + '/masters', (req, res, next) => {
  if (req.query.tab !== 'poa-matters') return next();
  res.redirect(302, '/power-of-attorney/matters');
});
for (const legacy of ['poa-matters', 'poa-principals', 'poa-deceased']) {
  // 切替前に開いたタブから旧DBへ書き込ませない。APIのPOST等は転送もしない。
  app.use(`${BASE_PATH}/api/${legacy}`, (_req, res) => {
    res.status(410).json({ error: '委任状は別アプリに移動しました。画面を開き直してください。' });
  });
}

// Health check
// DB が使えないときは 503 で healthcheck を落とす（以前は DB を見ていなかった）
app.get(`${BASE_PATH}/api/health`, (_req, res) => {
  const dbError = checkDbHealth();
  if (dbError !== null) {
    res.status(503).json({ status: 'degraded', database: dbError });
    return;
  }
  res.json({ status: 'ok', database: 'ok' });
});

// API routes
app.use(`${BASE_PATH}/api/resources`, createResourcesRouter(UPLOADS_DIR));
app.use(`${BASE_PATH}/api/resources`, createResourcePreviewsRouter(UPLOADS_DIR));
app.use(`${BASE_PATH}/api/document-masters`, createDocumentMastersRouter());
app.use(`${BASE_PATH}/api/audit-logs`, createAuditLogsRouter());
app.use(`${BASE_PATH}/api/acquisition-guide-images`, createAcquisitionGuideImagesRouter(PUBLIC_FILES_DIR));
app.use(`${BASE_PATH}/api/guideline`, createGuidelineRouter());

// Only active master records can expose their retained upload.
app.use(`${BASE_PATH}/files`, createResourceFilesRouter(UPLOADS_DIR));
// PDF.jsの日本語CMap・標準フォント・画像デコーダもローカルから配信する。
for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
  app.use(`${BASE_PATH}/pdfjs-assets/${directory}`, express.static(path.resolve('node_modules/pdfjs-dist', directory)));
}

// 画面の配信。本番はビルド済みの dist/、dev は Vite をミドルウェアとして組み込む。
// 以前は「dist/ があれば配信」だけで、dev のイメージには dist/ が無いため
// dev モードでは API しか応答せず画面は 404 だった。
if (isProduction) {
  app.use(BASE_PATH, express.static(DIST_DIR));
  // SPA fallback (Express 5: named wildcard)
  app.get(`${BASE_PATH}/{*splat}`, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  // vite は devDependencies なので本番イメージには無い。dev のときだけ読み込む
  const { createServer: createViteServer } = await import('vite');
  const hmrClientPort = Number(process.env.VITE_HMR_CLIENT_PORT ?? PORT);
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server: httpServer, clientPort: hmrClientPort } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`inheritance-tax-docs server running on http://0.0.0.0:${PORT}${BASE_PATH}/`);
});
