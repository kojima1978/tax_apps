import { selectedOperatorHeaders } from '@/shared/staff-directory/operator';

// API の入口。既定値を複数箇所に書かないこと
// （ゲートウェイが /itcm/api-v1 → /itcm/api へ書き換える契約に依存する値）。
export const API_URL = process.env.NEXT_PUBLIC_API_URL || '/itcm/api-v1';

function normalizeEndpoint(endpoint: string): string {
  const [pathname, query = ''] = endpoint.split('?');
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return query ? `${normalizedPath}?${query}` : normalizedPath;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** ブラウザの英語の文言（Failed to fetch など）を画面へ出さず、次にすることが分かる日本語にする。 */
async function fetchOrExplain(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    // 呼んだ側が自分で止めた通信は、失敗として見せない
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'サーバーにつながりませんでした。通信を確かめて、もう一度お試しください。');
  }
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetchOrExplain(`${API_URL}${normalizeEndpoint(endpoint)}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      // 変更履歴に残す「変更した人」。自分で選んだ人のときだけ付く
      ...selectedOperatorHeaders(),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      error.code || 'UNKNOWN_ERROR',
      error.message || error.error || `サーバーでエラーが発生しました（HTTP ${response.status}）`,
      error.details
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}
