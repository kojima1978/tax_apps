import { z } from 'zod';
import { readCase, saveCase, setDeleted } from '@/src/server/cases';
import { getDb } from '@/src/server/db';
import { HttpError, readJson, route } from '@/src/server/http';

export const dynamic = 'force-dynamic';

type Params = { id: string };
const saveSchema = z.object({ expectedUpdatedAt: z.string(), body: z.unknown() });

export const GET = route<Params>((_request, { id }) => readCase(getDb(), id));
export const PUT = route<Params>(async (request, { id }) => {
  const parsed = saveSchema.safeParse(await readJson(request));
  if (!parsed.success) throw new HttpError(400, '入力の形が正しくありません');
  return saveCase(getDb(), id, parsed.data.body, parsed.data.expectedUpdatedAt);
});
export const DELETE = route<Params>((_request, { id }) => setDeleted(getDb(), id, true));
