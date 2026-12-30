import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-error-handler';
import { operatorNameFrom } from '@/lib/operator-name';
import { selectedCaseIdsSchema } from '@/types/validation';
import { bulkDeleteCases } from '@/lib/services/case-service';

export async function DELETE(request: NextRequest) {
  try {
    const { ids } = selectedCaseIdsSchema.parse(await request.json());
    const deleted = await bulkDeleteCases([...new Set(ids)], operatorNameFrom(request));
    return NextResponse.json({ deleted });
  } catch (e) {
    return handleApiError(e);
  }
}
