// 取引相場のない株式の評価明細書 — バックエンド（Hono + Prisma）
//
// 開発時は Vite が 3014 で動き、/stock-valuation-form/api だけがこのサーバへ
// プロキシされる（vite.config.ts）。本番はこのサーバが API と dist の両方を配信する。

import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { prisma } from './db.js';
import { createCaseRouter } from './routes/cases.js';
import { createCaseArchiveRouter } from './caseArchive.js';
import { createFieldCatalogRouter } from './routes/fieldCatalog.js';
import { createIndustryRouter } from './routes/industry.js';
import { createIndustryAdminRouter } from './routes/industryAdmin.js';
import { createIndustryTransferRouter } from './industryTransfer.js';
import { createWorkloadRouter } from './routes/workload.js';
import { seedIndustryData } from './seed.js';

const PORT = Number(process.env.PORT ?? 3014);
const BASE_PATH = '/stock-valuation-form';
// 業種目データの年分アーカイブ。Git 管理下に置き、`git pull` だけで復元できるようにしてある。
const INDUSTRY_DATA_DIR = process.env.INDUSTRY_DATA_DIR ?? path.resolve('prisma/industry-data');
const DIST_RELATIVE = process.env.DIST_DIR ?? './dist';
const DIST_DIR = path.resolve(DIST_RELATIVE);

// 取込に失敗した状態で「起動はしている」まま放置すると、業種目マスタが空のまま
// 静かに壊れ続ける。health を落として restart: unless-stopped に拾わせる。
let seedError: string | null = null;

const app = new Hono();

// DB にも問い合わせる（以前は取込の失敗しか見ておらず、DB に繋がらなくても healthy だった）
app.get(`${BASE_PATH}/api/health`, async (c) => {
  if (seedError !== null) return c.json({ status: 'degraded', error: seedError }, 503);
  try {
    await prisma.$queryRaw`SELECT 1`;
    return c.json({ status: 'ok' });
  } catch (error) {
    console.error('[health] DB に接続できません:', error);
    return c.json({ status: 'degraded', error: 'database unreachable' }, 503);
  }
});

app.route(`${BASE_PATH}/api`, createCaseRouter(prisma));
app.route(`${BASE_PATH}/api`, createCaseArchiveRouter(prisma));
app.route(`${BASE_PATH}/api`, createFieldCatalogRouter());
app.route(`${BASE_PATH}/api`, createIndustryRouter(prisma));
app.route(`${BASE_PATH}/api`, createIndustryAdminRouter(prisma));
app.route(`${BASE_PATH}/api`, createIndustryTransferRouter(prisma));
app.route(BASE_PATH, createWorkloadRouter(prisma));

// 本番のみ: Vite のビルド成果物を同じポートで配信する（開発時は Vite 自身が配信）。
if (fs.existsSync(DIST_DIR)) {
  const stripBasePath = (requestPath: string) =>
    requestPath.slice(BASE_PATH.length) || '/';

  app.use(`${BASE_PATH}/*`, serveStatic({ root: DIST_RELATIVE, rewriteRequestPath: stripBasePath }));

  // SPA フォールバック。API は上で解決済みなのでここには来ない。
  app.get(`${BASE_PATH}/*`, (c) =>
    c.html(fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8')),
  );
  app.get(BASE_PATH, (c) => c.redirect(`${BASE_PATH}/`));
}

async function main() {
  try {
    const result = await seedIndustryData(prisma, INDUSTRY_DATA_DIR);
    for (const year of result.years) {
      console.log(
        year.skipped
          ? `[seed] ${year.label} は登録済みのため取込をスキップしました`
          : `[seed] ${year.label} を取り込みました（業種目 ${year.categoryCount} 件 / 月別株価 ${year.monthlyPriceCount} 件）`,
      );
    }
  } catch (error) {
    seedError = error instanceof Error ? error.message : String(error);
    console.error('[seed] 業種目データの取込に失敗しました:', error);
  }

  const server = serve({ fetch: app.fetch, port: PORT, hostname: '0.0.0.0' }, (info) => {
    console.log(`stock-valuation-form server running on http://0.0.0.0:${info.port}${BASE_PATH}/`);
  });

  const shutdown = () => {
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void main();
