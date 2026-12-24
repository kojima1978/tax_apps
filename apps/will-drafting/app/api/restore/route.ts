import { restoreBackup } from '@/src/server/backup';
import { getDb } from '@/src/server/db';
import { readJson, route } from '@/src/server/http';

export const POST = route(async (request) => restoreBackup(getDb(), await readJson(request)));
