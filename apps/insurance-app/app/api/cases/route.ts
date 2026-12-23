import { NextResponse } from 'next/server';
import { listCases, createCase } from '@/services/cases';

export const dynamic = 'force-dynamic';

export function GET() {
  try {
    const cases = listCases();
    return NextResponse.json(cases);
  } catch (err) {
    console.error('[GET /api/cases]', err);
    return NextResponse.json({ error: '案件一覧の取得に失敗しました' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { name?: unknown; nameKana?: unknown } | null;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const nameKana = typeof body?.nameKana === 'string' ? body.nameKana.trim() : '';
  if (!name) {
    return NextResponse.json({ error: 'お客様の氏名を入力してください' }, { status: 400 });
  }
  try {
    const newCase = createCase({ name, nameKana });
    return NextResponse.json(newCase, { status: 201 });
  } catch (err) {
    console.error('[POST /api/cases]', err);
    return NextResponse.json({ error: '案件の作成に失敗しました' }, { status: 500 });
  }
}
