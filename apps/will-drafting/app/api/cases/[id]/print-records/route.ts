import { getDb } from '@/src/server/db';
import { operatorName, readJson, route } from '@/src/server/http';
import { addPrintRecord, listPrintRecords } from '@/src/server/print-records';

export const dynamic = 'force-dynamic';

type Params = { id: string };
export const GET = route<Params>((_request, { id }) => listPrintRecords(getDb(), id));
export const POST = route<Params>(async (request, { id }) => addPrintRecord(getDb(), id, await readJson(request), operatorName(request)));
