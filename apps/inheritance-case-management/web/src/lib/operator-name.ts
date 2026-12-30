const MAX_LENGTH = 100;

/**
 * 画面が送ってくる操作者の氏名（`x-operator-name`。日本語はヘッダーに直接入らないので URL エンコードされている）。
 * 未選択・読めない値は null（変更した人の記録なし）。名前が無いことを理由に保存は止めない。
 */
export function operatorNameFrom(request: { headers: Headers }): string | null {
  const value = request.headers.get('x-operator-name');
  if (!value) return null;
  try {
    // 制御文字は落とす（NUL は PostgreSQL の文字列に入らず、保存ごと失敗する）
    return decodeURIComponent(value).replace(/\p{Cc}/gu, '').trim().slice(0, MAX_LENGTH) || null;
  } catch {
    return null;
  }
}
