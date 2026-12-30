import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { operatorNameFrom } from '@/lib/operator-name';
import { getCaseSchedule, saveCaseSchedule } from '@/lib/services/case-schedule-service';
import { caseIdParamSchema, saveCaseScheduleSchema } from '@/types/validation';

type RouteContext = { params: Promise<{ id: string }> };

/** 保存した工程表。まだ保存していない案件は null */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = caseIdParamSchema.parse(await params);
    return NextResponse.json(await getCaseSchedule(id));
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = caseIdParamSchema.parse(await params);
    const result = await saveCaseSchedule(id, saveCaseScheduleSchema.parse(await request.json()), operatorNameFrom(request));
    if (result === 'NOT_FOUND') {
      return NextResponse.json({ error: '案件が見つかりません', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (result === 'CONFLICT') {
      return NextResponse.json(
        { error: 'ほかの画面で先に保存されています。画面を再読み込みしてください。', code: 'CONFLICT' },
        { status: 409 }
      );
    }
    return NextResponse.json(result);
  } catch (e) {
    return handleApiError(e);
  }
}
