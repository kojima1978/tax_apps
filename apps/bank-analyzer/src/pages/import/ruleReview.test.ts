import { describe, expect, it } from 'vitest';
import { reviewRules } from './ruleReview';

describe('依頼文の改善内容', () => {
  const csv = '日付,摘要,払戻額,お預り額\n2025/1/1,テスト,100,';
  it('回答全体からルールと変更点だけを取り出し、行ごとに比較する', () => {
    const raw = csv + '\n# 改善後のルール全文\n維持\n新規\n# 今回の変更点\n修正';
    expect(reviewRules('維持\n旧版', raw)).toMatchObject({
      rules: '維持\n新規', changes: '修正', added: ['新規'], removed: ['旧版'], canSave: true,
    });
  });
  it('本文だけの入力と過去の版を受け付ける', () => {
    expect(reviewRules('現行', '旧版').canSave).toBe(true);
    expect(reviewRules('', '日付・摘要・払戻額・お預り額を照合する').canSave).toBe(true);
    expect(reviewRules('', 'あ'.repeat(20000)).canSave).toBe(true);
  });
  it('空欄、同一内容、取引表、変更点のみ、上限超過の保存を防ぐ', () => {
    for (const raw of ['', ' 現行\n', csv, '# 今回の変更点\n修正', 'あ'.repeat(20001),
      '# 改善後のルール全文\n新版\n# 今回の変更点\n' + csv]) {
      expect(reviewRules('現行', raw).canSave).toBe(false);
    }
  });
});
