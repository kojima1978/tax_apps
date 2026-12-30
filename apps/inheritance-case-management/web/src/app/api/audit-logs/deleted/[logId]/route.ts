import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { operatorNameFrom } from '@/lib/operator-name';
import { caseIdParamSchema } from '@/types/validation';
import { getDeletedCaseLogs } from '@/lib/services/audit-service';
import { purgeDeletedCase } from '@/lib/services/deleted-case-service';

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

/** 控えと変更履歴を完全に消す（元に戻せない） */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = caseIdParamSchema.parse({ id: (await params).logId });
    if (!await purgeDeletedCase(id, operatorNameFrom(request))) {
      return NextResponse.json({ error: '削除の記録が見つかりません。すでに元に戻したか、完全に消されています', code: 'NOT_FOUND' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (e) {
    return handleApiError(e);
  }
}
