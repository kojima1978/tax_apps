import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { getScheduleStandard, saveScheduleStandard } from '@/lib/services/schedule-standard-service';
import { saveScheduleStandardSchema } from '@/types/validation';

// 引数の無い GET はビルド時に固定されるので、毎回 DB を読む
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getScheduleStandard());
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const result = await saveScheduleStandard(saveScheduleStandardSchema.parse(await request.json()));
    if (result === 'CONFLICT') {
      return NextResponse.json(
        { error: 'ほかの画面で先に保存されています。画面を読み直してください。', code: 'CONFLICT' },
        { status: 409 }
      );
    }
    return NextResponse.json(result);
  } catch (e) {
    return handleApiError(e);
  }
}
