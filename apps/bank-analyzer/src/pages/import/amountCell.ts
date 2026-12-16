import { parseAmountValue } from '../../../server/input';
import { num } from '../../lib/format';

// 取込の確認で、欄の金額（文字列）を表に出す形。空欄は「－」、読めない値はそのまま
export function amountCell(value: string, unit = ''): string {
  if (!value.trim()) return '－';
  const parsed = parseAmountValue(value.trim(), '金額', null);
  return parsed.ok ? num(parsed.value) + unit : value;
}
