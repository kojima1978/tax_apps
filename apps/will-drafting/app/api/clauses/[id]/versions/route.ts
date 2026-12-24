import { addVersion } from '@/src/server/clauses';
import { getDb } from '@/src/server/db';
import { readJson, route } from '@/src/server/http';

export const POST = route<{ id: string }>(async (request, { id }) => addVersion(getDb(), id, await readJson(request)));
