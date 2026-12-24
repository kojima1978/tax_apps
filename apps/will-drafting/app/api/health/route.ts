import { NextResponse } from 'next/server';
import { checkDbHealth } from '@/src/server/db';

export const dynamic = 'force-dynamic';

export function GET() {
  const database = checkDbHealth();
  return database === null
    ? NextResponse.json({ status: 'ok', database: 'ok' })
    : NextResponse.json({ status: 'degraded', database }, { status: 503 });
}
