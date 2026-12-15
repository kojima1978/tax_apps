import { expect, it } from 'vitest';
import { examplesCsv, historyCsv, improvementPrompt, type Example } from './aiExamples';

it('出力は修正例と既存のルールだけに限定する', () => {
  const example: Example = { key: 'private-key', description: '=A1,"例"', original: '未分類', category: '税金', count: 3,
    direction: '出金', status: 'new', conflict: false };
  expect(examplesCsv([example])).toContain(`"'=A1,""例"""`);
  const prompt = improvementPrompt({ groups: [], current: { version: 5, rules: '従来の内容' }, unresolved: 0, categories: ['税金'] }, [example]);
  expect(prompt).toContain('従来の内容');
  expect(prompt).not.toContain('private-key');
  expect(prompt).toContain('未分類');
});

it('履歴では修正前後と取消日時を日本時間で表示する', () => {
  const csv = historyCsv([{ id: '4', transactionDescription: '市税', original: '未分類', oldCategory: '未分類',
    newCategory: '税金', source: 'manual', createdAt: '2025-04-01T01:02:03Z', revertedAt: '2025-04-01T03:02:01Z' }]);
  expect(csv).toContain('10:02:03');
  expect(csv).toContain('12:02:01');
  expect(csv).toContain('"未分類","税金"');
});
