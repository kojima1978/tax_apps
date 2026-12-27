import { ASSET_TYPES, type AssetField } from './asset-types';
import { isRealDate } from './dates';
import type { Asset, AssetType, CaseBody } from './schema';

export const MAX_ASSETS = 300;
export const MAX_ASSET_VALUE = 9_999_999_999_999;

export function emptyAsset(id: string, type: AssetType): Asset {
  return { id, type, details: {}, value: null, valuedOn: '', valueBasis: '', memo: '' };
}

/** 一括入力は、財産の特定に要る項目だけを扱う。 */
export const basicAssetFields = (type: AssetType): AssetField[] =>
  ASSET_TYPES[type].fields.filter((field) => field.required || field.type === 'check');

export const hasAssetInput = (asset: Asset) =>
  asset.value !== null || Object.values(asset.details).some((value) => typeof value === 'string' ? value.trim() !== '' : value === true);

export function mergeAssetEntries(body: CaseBody, rows: Asset[]): CaseBody {
  const edits = new Map(rows.map((row) => [row.id, row]));
  const ids = new Set(body.assets.map((asset) => asset.id));
  const updated = body.assets.map((asset) => {
    const row = edits.get(asset.id);
    if (!row || asset.type !== row.type) return asset;
    const details = { ...asset.details };
    for (const field of basicAssetFields(asset.type)) {
      if (Object.hasOwn(row.details, field.key)) details[field.key] = row.details[field.key];
    }
    return { ...asset, details, value: row.value };
  });
  const added = rows.filter((row) => !ids.has(row.id) && hasAssetInput(row));
  return { ...body, assets: [...updated, ...added] };
}

type PasteResult = { rows: Asset[]; error?: never } | { rows?: never; error: string };

/** 表の左上のセルから、Excelなどのタブ区切りを貼り付ける。失敗時は全行そのまま。 */
export function pasteAssetEntries(rows: Asset[], startRow: number, startColumn: number, clipboard: string, type: AssetType, createId: () => string, maxRows: number): PasteResult {
  const fields = basicAssetFields(type);
  const lines = clipboard.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((line) => line.split('\t'));
  if (lines.some((line) => startColumn + line.length > fields.length + 1)) return { error: '貼り付ける列数が多すぎます。現在の表の項目に合わせてください。' };
  if (startRow + lines.length > maxRows) return { error: '登録できる財産は300件までです。' };
  const next = rows.map((row) => ({ ...row, details: { ...row.details } }));
  for (let offset = 0; offset < lines.length; offset++) {
    const index = startRow + offset;
    const row = next[index] ?? emptyAsset(createId(), type);
    next[index] = row;
    for (let column = 0; column < lines[offset].length; column++) {
      const raw = lines[offset][column].trim();
      const field = fields[startColumn + column];
      if (!field) {
        const amount = raw.normalize('NFKC').replace(/[,\s]/g, '').replace(/円$/, '');
        if (amount !== '' && (!/^\d+$/.test(amount) || Number(amount) > MAX_ASSET_VALUE)) return { error: `${index + 1}行目の評価額は円単位の整数を入れてください。` };
        row.value = amount === '' ? null : Number(amount);
      } else if (field.type === 'check') {
        if (!['', '0', '1', 'false', 'true', '未登記', '登記済', '○', '×'].includes(raw)) return { error: `${index + 1}行目の「${field.label}」を確認してください。` };
        row.details[field.key] = ['1', 'true', '未登記', '○'].includes(raw);
      } else {
        const value = field.type === 'date' ? raw.replace(/\//g, '-').replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`) : raw;
        if (value.length > 1000 || (field.type === 'date' && value !== '' && !isRealDate(value))) return { error: `${index + 1}行目の「${field.label}」を確認してください。` };
        row.details[field.key] = value;
      }
    }
  }
  return { rows: next };
}
