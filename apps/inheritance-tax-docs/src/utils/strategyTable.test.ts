import { describe, expect, it } from 'vitest';
import XLSX from 'xlsx-js-style';
import { STRATEGY_SAMPLE, type StrategyRow } from '../constants/strategyTable';
import { createStrategyWorkbook, parseStrategyTable, strategyMarkdown } from './strategyTable';

describe('対策一覧表の取り込みと出力', () => {
  it('10項目を再取り込みでき、削除指定の2項目を含まない', () => {
    expect(parseStrategyTable(strategyMarkdown(STRATEGY_SAMPLE))).toEqual(STRATEGY_SAMPLE);
    expect(STRATEGY_SAMPLE).toHaveLength(10);
    expect(STRATEGY_SAMPLE.flat().join('')).not.toMatch(/土地評価の精査|小規模宅地等の特例/);
  });

  it('チャットのエスケープ、太字、複数行のbrを処理する', () => {
    const source = String.raw`\| 分類 | 具体的な対策 | 効果の仕組み | 主な注意点・制約 |\
\| --- | --- | --- | --- |\
\| \*\*王道・基本\*\* | \*\*生前贈与\*\*\<br>\
\
\<br>（暦年贈与・相続時精算課税） | 財産を移転 | 注意点 |`;
    expect(parseStrategyTable(source)).toEqual([['王道・基本', '生前贈与\n（暦年贈与・相続時精算課税）', '財産を移転', '注意点']]);
  });

  it('パイプや改行を含むセルも保存して再取り込みできる', () => {
    const rows: StrategyRow[] = [['分類', 'A | B', '説明\n続き', '制約']];
    expect(parseStrategyTable(strategyMarkdown(rows))).toEqual(rows);
  });

  it('不正な見出し・列不足・空セルをエラーにする', () => {
    expect(() => parseStrategyTable('原稿なし')).toThrow();
    const source = strategyMarkdown(STRATEGY_SAMPLE);
    expect(() => parseStrategyTable(source.replace('具体的な対策', '別の列'))).toThrow(/見出し/);
    expect(() => parseStrategyTable(source.replace('王道・基本', ''))).toThrow(/1行目/);
    expect(() => parseStrategyTable(source.replace('生前に財産を移転し、将来の相続財産を減らす |', ''))).toThrow(/1行目/);
    expect(() => parseStrategyTable(strategyMarkdown(Array.from({ length: 101 }, () => STRATEGY_SAMPLE[0])))).toThrow(/100行/);
  });

  it('実際のxlsxを読み戻してタイトル・全行・備考・文字列型を確認する', async () => {
    const rows: StrategyRow[] = [...STRATEGY_SAMPLE, ['分類', '=1+1', '+SUM(A1)', '@原稿']];
    const bytes = await createStrategyWorkbook({ title: '配布資料', note: '補足説明', rows });
    const book = XLSX.read(bytes, { type: 'array' });
    const sheet = book.Sheets['対策一覧'];
    const values = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    expect(values[0][0]).toBe('配布資料');
    expect(values.slice(2, 13)).toEqual(rows);
    expect(values[13][0]).toBe('補足説明');
    expect(sheet.B13.t).toBe('s');
    expect(sheet.B13.f).toBeUndefined();
  });
});
