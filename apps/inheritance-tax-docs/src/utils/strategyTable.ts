import { STRATEGY_HEADERS, type StrategyRow } from '../constants/strategyTable';

const plainCell = (value: string) => value.trim().replace(/\*\*/g, '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/&#124;/g, '|').trim();

/** 通常のMarkdown表と、チャットからコピーした \| / \* を含む表を受け付ける。 */
export function parseStrategyTable(source: string): StrategyRow[] {
  const normalized = source.replace(/\\([|*<>])/g, '$1').replace(/\\[ \t]*\r?\n/g, '\n')
    .replace(/<br\s*\/?\s*>\s*\n\s*(?:<br\s*\/?\s*>\s*)?/gi, '<br>');
  const lines = normalized.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith('|'));
  if (lines.length < 3) throw new Error('見出し・区切り行・データ行を含むMarkdown表を貼り付けてください。');
  const cells = lines.map((line) => line.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map(plainCell));
  if (!STRATEGY_HEADERS.every((header, index) => cells[0][index] === header) || cells[0].length !== 4) {
    throw new Error('見出しは「分類｜具体的な対策｜効果の仕組み｜主な注意点・制約」の4列にしてください。');
  }
  if (cells[1].length !== 4 || !cells[1].every((cell) => /^:?-{3,}:?$/.test(cell))) {
    throw new Error('見出しの次に | --- | --- | --- | --- | を入れてください。');
  }
  const rows = cells.slice(2);
  if (rows.length > 100) throw new Error('一度に取り込めるのは100行までです。');
  rows.forEach((row, index) => {
    if (row.length !== 4 || row.some((cell) => !cell)) throw new Error(`${index + 1}行目は空欄のない4列にしてください。`);
  });
  return rows as StrategyRow[];
}

export function strategyMarkdown(rows: StrategyRow[]): string {
  const escape = (value: string) => value.replace(/\|/g, '&#124;').replace(/\r?\n/g, '<br>');
  return [STRATEGY_HEADERS, ['---', '---', '---', '---'], ...rows].map((row) => `| ${row.map(escape).join(' | ')} |`).join('\n');
}

export type StrategyDocument = { title: string; note: string; rows: StrategyRow[] };

export async function createStrategyWorkbook({ title, note, rows }: StrategyDocument): Promise<Uint8Array> {
  const XLSX = (await import('xlsx-js-style')).default;
  const data = [[title], [...STRATEGY_HEADERS], ...rows, ...(note.trim() ? [[note]] : [])];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
  if (note.trim()) sheet['!merges'].push({ s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: 3 } });
  sheet['!cols'] = [{ wch: 22 }, { wch: 34 }, { wch: 60 }, { wch: 60 }];
  sheet['!rows'] = data.map((row, r) => ({ hpt: r === 0 ? 30 : r === 1 ? 25 : Math.max(55, ...row.map((text, c) => Math.ceil(text.length / [11, 17, 30, 30][c]) * 16)) }));
  data.forEach((row, r) => row.forEach((_value, c) => {
    const cell = sheet[XLSX.utils.encode_cell({ r, c })];
    // 入力を常に文字列で出力し、= で始まる原稿も数式として実行しない。
    cell.t = 's';
    cell.s = {
      font: { name: '游ゴシック', sz: r === 0 ? 16 : 11, bold: r < 2, color: { rgb: r === 1 ? 'FFFFFF' : '172B24' } },
      alignment: { vertical: 'top', wrapText: true },
      fill: { fgColor: { rgb: r === 1 ? '047857' : r % 2 === 0 ? 'F0FDF4' : 'FFFFFF' } },
      border: Object.fromEntries(['top', 'bottom', 'left', 'right'].map((side) => [side, { style: 'thin', color: { rgb: 'CBD5E1' } }])),
    };
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, '対策一覧');
  return new Uint8Array(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }));
}
