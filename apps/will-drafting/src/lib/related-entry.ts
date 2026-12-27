import { MAX_ASSET_VALUE } from './asset-entry';
import { isRealDate } from './dates';
import type { Debt, Gift, Person } from './schema';

export const MAX_RELATED_ENTRIES = 100;
export const INCLUDE_GIFT_OPTIONS = [{ value: 'auto', label: '自動で判定' }, { value: 'yes', label: '入れる' }, { value: 'no', label: '入れない' }] as const;
export const emptyDebt = (id: string): Debt => ({ id, name: '', creditor: '', balance: null });
export const emptyGift = (id: string): Gift => ({ id, personId: null, date: '', description: '', amount: null, includeInBase: 'auto', specialBenefit: false });
export const hasDebtInput = (row: Debt) => row.name.trim() !== '' || row.creditor.trim() !== '' || row.balance !== null;
export const hasGiftInput = (row: Gift) => row.personId !== null || row.date !== '' || row.description.trim() !== '' || row.amount !== null || row.specialBenefit || row.includeInBase !== 'auto';

/** 既存IDはそのまま更新し、入力された新規行だけを追加する。 */
export function mergeRelatedEntries<T extends { id: string }>(registered: T[], drafts: T[], hasInput: (row: T) => boolean): T[] {
  const updates = new Map(drafts.map((row) => [row.id, row]));
  const ids = new Set(registered.map((row) => row.id));
  return [...registered.map((row) => updates.get(row.id) ?? row), ...drafts.filter((row) => !ids.has(row.id) && hasInput(row))];
}

type PasteResult<T> = { rows: T[]; error?: never } | { rows?: never; error: string };
type Column<T> = { label: string; patch: (raw: string) => Partial<T> };
const textValue = (value: string, max: number) => {
  if (value.length > max) throw new Error('文字数が多すぎます');
  return value;
};
function amountValue(raw: string) {
  const value = raw.normalize('NFKC').replace(/[,\s]/g, '').replace(/円$/, '');
  if (value === '') return null;
  if (!/^\d+$/.test(value) || Number(value) > MAX_ASSET_VALUE) throw new Error('円単位の整数を入力してください');
  return Number(value);
}
function dateValue(raw: string) {
  const value = raw.normalize('NFKC').replace(/\//g, '-').replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
  if (value !== '' && !isRealDate(value)) throw new Error('年月日を確認してください');
  return value;
}
const compactName = (name: string) => name.normalize('NFKC').replace(/\s/g, '');

function pasteEntries<T extends { id: string }>(rows: T[], startRow: number, startColumn: number, clipboard: string, columns: Column<T>[], create: () => T): PasteResult<T> {
  const lines = clipboard.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((line) => line.split('\t'));
  if (lines.some((line) => startColumn + line.length > columns.length)) return { error: '貼り付ける列数を、現在の表の項目に合わせてください。' };
  if (startRow + lines.length > MAX_RELATED_ENTRIES) return { error: '登録できる明細は100件までです。' };
  const next = [...rows];
  for (let offset = 0; offset < lines.length; offset++) {
    const index = startRow + offset;
    let row = next[index] ?? create();
    for (let i = 0; i < lines[offset].length; i++) {
      const column = columns[startColumn + i];
      try { row = { ...row, ...column.patch(lines[offset][i].trim()) }; }
      catch (failure) { return { error: `${index + 1}行目の「${column.label}」: ${failure instanceof Error ? failure.message : '内容を確認してください'}。` }; }
    }
    next[index] = row;
  }
  return { rows: next };
}

export function pasteDebtEntries(rows: Debt[], row: number, column: number, clipboard: string, create: () => Debt): PasteResult<Debt> {
  return pasteEntries(rows, row, column, clipboard, [
    { label: '名称', patch: (raw) => ({ name: textValue(raw, 100) }) },
    { label: '債権者', patch: (raw) => ({ creditor: textValue(raw, 100) }) },
    { label: '残高', patch: (raw) => ({ balance: amountValue(raw) }) },
  ], create);
}

export function pasteGiftEntries(rows: Gift[], row: number, column: number, clipboard: string, create: () => Gift, persons: Person[], showSettings: boolean): PasteResult<Gift> {
  const columns: Column<Gift>[] = [
    { label: '渡した相手', patch: (raw) => {
      if (!raw) return { personId: null };
      const matches = persons.filter((person) => compactName(person.name) === compactName(raw));
      if (matches.length !== 1) throw new Error('登録済みの相手を名前で指定するか、表の選択欄から選んでください');
      return { personId: matches[0].id };
    } },
    { label: '時期', patch: (raw) => ({ date: dateValue(raw) }) },
    { label: '内容', patch: (raw) => ({ description: textValue(raw, 200) }) },
    { label: '金額', patch: (raw) => ({ amount: amountValue(raw) }) },
    { label: '特別受益', patch: (raw) => {
      const value = raw.normalize('NFKC').toLowerCase();
      if (!['', '0', '1', 'false', 'true', 'はい', 'いいえ', '○', '×', 'あり', 'なし'].includes(value)) throw new Error('あり・なしを確認してください');
      return { specialBenefit: ['1', 'true', 'はい', '○', 'あり'].includes(value) };
    } },
  ];
  if (showSettings) columns.push({ label: '遺留分の計算', patch: (raw) => {
    const value = INCLUDE_GIFT_OPTIONS.find((option) => option.value === raw || option.label === raw)?.value ?? (raw === '' ? 'auto' : undefined);
    if (!value) throw new Error('自動で判定・入れる・入れないのいずれかを入力してください');
    return { includeInBase: value };
  } });
  return pasteEntries(rows, row, column, clipboard, columns, create);
}
