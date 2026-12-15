import { extractImprovementResponse } from '../../../server/lib/import/format';

const lines = (text: string) => new Set(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
const containsTable = (text: string) => text.split('\n').some((line) => {
  const columns = line.split(/[,\t|]/).map((value) => value.trim().replace(/^"|"$/g, ''));
  return columns.includes('摘要') && columns.length >= 4 &&
    (columns.includes('日付') || columns.includes('AIの元分類'));
});

// 見出しなしのルールも受け付けるため、抽出後に取引表が残っていないか確認する。
export function reviewRules(current: string, raw: string) {
  const { rules, changes } = extractImprovementResponse(raw);
  const before = lines(current);
  const after = lines(rules);
  const added = [...after].filter((line) => !before.has(line));
  const removed = [...before].filter((line) => !after.has(line));
  let error = '';
  if (containsTable(rules) || containsTable(changes) || /^#{1,6}\s*(?:分類済みCSV|取引CSV|今回の変更点)\s*$/m.test(rules)) {
    error = '改善ルールを取り出せません。「# 改善後のルール全文」から始まる部分か、ルール本文だけを貼り付けてください。';
  } else if (!rules && raw.trim()) {
    error = '「改善後のルール全文」の下にルール本文を入力してください。';
  } else if (rules.length > 20000) {
    error = 'ルール本文を20,000文字以内にしてください。';
  }
  return { rules, changes, added, removed, error, canSave: !!rules && !error && !!(added.length || removed.length) };
}
