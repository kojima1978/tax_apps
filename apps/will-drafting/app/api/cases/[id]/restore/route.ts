import { setDeleted } from '@/src/server/cases';
import { getDb } from '@/src/server/db';
import { route } from '@/src/server/http';

export const POST = route<{ id: string }>((_request, { id }) => setDeleted(getDb(), id, false));
