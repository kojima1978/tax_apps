import { allVersions, currentTemplates } from '@/src/server/clauses';
import { getDb } from '@/src/server/db';
import { route } from '@/src/server/http';

export const dynamic = 'force-dynamic';

export const GET = route(() => ({ current: currentTemplates(getDb()), versions: allVersions(getDb()) }));
