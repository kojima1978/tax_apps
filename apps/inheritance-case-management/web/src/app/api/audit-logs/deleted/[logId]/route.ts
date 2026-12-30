import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { caseIdParamSchema } from '@/types/validation';
import { getDeletedCaseLogs } from '@/lib/services/audit-service';

type RouteContext = { params: Promise<{ logId: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = caseIdParamSchema.parse({ id: (await params).logId });
    const logs = await getDeletedCaseLogs(id);
    if (!logs) return NextResponse.json({ error: '削除の記録が見つかりません', code: 'NOT_FOUND' }, { status: 404 });
    return NextResponse.json(logs);
  } catch (e) {
    return handleApiError(e);
  }
}
