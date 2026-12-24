import { selectedOperatorHeaders } from '@/src/shared/staff-directory/operator';

export const API_BASE = '/will-drafting/api';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) { super(message); }
}

/** path は「/cases?deleted=1」の形。末尾の / はここで付ける（付けないと 308 で往復が増える） */
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const [route, query] = path.split('?');
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${route}/${query ? `?${query}` : ''}`, {
      method,
      headers: { ...selectedOperatorHeaders(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('サーバーにつながりません', 0, 'network');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error ?? '処理できませんでした', response.status, data?.code ?? 'error');
  return data as T;
}

export const messageOf = (error: unknown): string => error instanceof ApiError ? error.message : '処理できませんでした';

export const downloadJson = (fileName: string, data: unknown): void =>
  downloadBlob(fileName, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));

export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
