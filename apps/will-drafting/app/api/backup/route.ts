import { exportFileName } from '@/src/lib/export-filename';
import { createBackup } from '@/src/server/backup';
import { getDb } from '@/src/server/db';
import { route } from '@/src/server/http';

export const dynamic = 'force-dynamic';

export const GET = route(() => new Response(JSON.stringify(createBackup(getDb())), {
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exportFileName('全案件', 'json'))}`,
    'Cache-Control': 'no-store',
  },
}));
