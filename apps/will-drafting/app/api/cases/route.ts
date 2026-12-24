import { createCase, listCases } from '@/src/server/cases';
import { getDb } from '@/src/server/db';
import { readJson, route } from '@/src/server/http';

export const dynamic = 'force-dynamic';

export const GET = route((request) => listCases(getDb(), new URL(request.url).searchParams.get('deleted') === '1'));
export const POST = route(async (request) => createCase(getDb(), await readJson(request)));
