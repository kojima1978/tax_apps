import { getDb } from '@/src/server/db';
import { route } from '@/src/server/http';
import { readPrintRecord } from '@/src/server/print-records';

export const dynamic = 'force-dynamic';

export const GET = route<{ id: string; recordId: string }>((_request, { id, recordId }) => readPrintRecord(getDb(), id, recordId));
