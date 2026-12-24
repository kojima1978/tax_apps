import { NextResponse } from 'next/server';

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code = 'error') { super(message); }
}

type Context<P> = { params: Promise<P> };

/** API の共通の入口。失敗の文と記録に、氏名や財産の内容を出さない */
export const route = <P = Record<string, never>>(handler: (request: Request, params: P) => unknown) =>
  async (request: Request, context: Context<P>): Promise<Response> => {
    try {
      const result = await handler(request, await context.params);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error instanceof HttpError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
      const { name, code } = error as { name?: string; code?: string };
      console.error(`API の失敗: ${name ?? 'Error'} ${code ?? ''}`);
      return NextResponse.json({ error: '処理できませんでした。時間をおいてもう一度試してください。', code: 'error' }, { status: 500 });
    }
  };

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'JSON を読み取れません');
  }
}

export function operatorName(request: Request): string {
  try {
    return decodeURIComponent(request.headers.get('x-operator-name') ?? '').slice(0, 100);
  } catch {
    return '';
  }
}
