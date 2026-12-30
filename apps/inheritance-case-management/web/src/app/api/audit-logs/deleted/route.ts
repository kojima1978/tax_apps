import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { getDeletedCases } from '@/lib/services/audit-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getDeletedCases());
  } catch (e) {
    return handleApiError(e);
  }
}
