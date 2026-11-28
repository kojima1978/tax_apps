import fs from 'node:fs/promises';
import path from 'node:path';
import { STRATEGY_SAMPLE } from '../src/constants/strategyTable';
import { createStrategyWorkbook, strategyMarkdown } from '../src/utils/strategyTable';

// Docker内で実行する。同梱ファイルも画面と同じ出力処理で生成する。
const directory = process.argv[2] ?? '/output';
await fs.mkdir(directory, { recursive: true });
await fs.writeFile(path.join(directory, 'inheritance-tax-strategies-sample.txt'), strategyMarkdown(STRATEGY_SAMPLE));
await fs.writeFile(path.join(directory, 'inheritance-tax-strategies-sample.xlsx'), await createStrategyWorkbook({
  title: '相続税対策の一覧表', note: '', rows: STRATEGY_SAMPLE,
}));
console.log('サンプル原稿・Excelを出力しました。');
