import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { operatorNameFrom } from '@/lib/operator-name';
import { caseIdParamSchema } from '@/types/validation';
import { restoreDeletedCase } from '@/lib/services/deleted-case-service';

type RouteContext = { params: Promise<{ logId: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id: logId } = caseIdParamSchema.parse({ id: (await params).logId });
    const id = await restoreDeletedCase(logId, operatorNameFrom(request));
    if (id === null) {
      return NextResponse.json({ error: '元に戻せる案件が見つかりません。すでに元に戻したか、中身の控えがありません', code: 'NOT_FOUND' }, { status: 404 });
    }
    return NextResponse.json({ id });
  } catch (e) {
    return handleApiError(e);
  }
}
