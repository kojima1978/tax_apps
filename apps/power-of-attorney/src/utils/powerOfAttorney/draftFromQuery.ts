/**
 * 検索して見つからなかった語を、新しく登録するときの初期値へ写す。
 * カタカナだけの語はフリガナで探したものとみなしてフリガナ欄へ、それ以外は氏名欄へ入れる
 * （打ち直しを省くだけなので、登録の画面でいつでも直せる）。
 */
const KATAKANA_ONLY = /^[\u30A1-\u30FA\u30FC\s\u3000]+$/;

export function draftFromQuery(query: string): { name?: string; nameKana?: string } {
  const text = query.trim();
  if (!text) return {};
  return KATAKANA_ONLY.test(text) ? { nameKana: text } : { name: text };
}
