export interface MonthRange {
  mode: 'all' | 'range';
  from: string;
  to: string;
}

export const ALL_MONTHS: MonthRange = { mode: 'all', from: '', to: '' };

function monthOrdinal(value: string): number | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  return match && Number(match[1]) > 0 ? Number(match[1]) * 12 + Number(match[2]) : null;
}

export function monthRangeError(range: MonthRange): string | null {
  if (range.mode === 'all') return null;
  const from = monthOrdinal(range.from);
  const to = monthOrdinal(range.to);
  if (from === null || to === null) return '開始月と終了月を年月で指定してください。';
  return from > to ? '終了月は開始月以降にしてください。' : null;
}

/** 不正な指定は全月へのフォールバックをせず、1件も対象にしない。 */
export function inMonthRange(value: { year: number; month: number }, range: MonthRange): boolean {
  if (monthRangeError(range)) return false;
  if (range.mode === 'all') return true;
  const ordinal = value.year * 12 + value.month;
  return ordinal >= monthOrdinal(range.from)! && ordinal <= monthOrdinal(range.to)!;
}

export function extractionPeriodInstruction(range: MonthRange): string {
  if (monthRangeError(range)) return '';
  return range.mode === 'all'
    ? '【今回の対象期間】\n資料に明示された公表済みの全月を対象とします。資料外の「最新値」を推測しないでください。'
    : `【今回の対象期間（他の収録月の説明より優先）】\n月別株価の抽出・収録は${range.from}から${range.to}まで（両端を含む）に限定します。範囲外の月は前年11・12月も含めmonthlyPricesから除外してください。評価年分はPDFの見出しに従い、指定月の年に合わせて変更しないでください。資料に対象月がない場合や空欄の場合は作成・推測せず、未収録年月を報告してください。対象月が1件もない場合は登録用JSONを完成扱いにしないでください。照合は対象月の全件と、その照合に必要な基礎情報を対象に行います。`;
}
