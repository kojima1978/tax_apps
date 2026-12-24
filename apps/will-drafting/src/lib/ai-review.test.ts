import { describe, expect, it } from 'vitest';
import { maskPairs, maskText, reviewRequest } from './ai-review';
import { seedTemplates } from './clause-templates';
import { composeWill } from './compose';
import { exampleCase } from './sample';

const request = (masked: boolean, message = '花子さん、一郎、ありがとう。') => {
  const body = exampleCase();
  body.provisions.message = { ...body.provisions.message, text: message };
  return reviewRequest(body, composeWill(body, seedTemplates(), 'notarial'), masked);
};

describe('AIへの校正の依頼文', () => {
  it('伏せないときは、案と資料をそのまま入れる', () => {
    const text = request(false);
    for (const word of ['甲野　太郎', '甲野　花子', '架空町一丁目', '0001234', '第1条', '突き合わせの資料']) expect(text).toContain(word);
    expect(text).not.toContain('仮の名前');
  });
  it('伏せるときは、氏名・住所・生年月日・口座番号が残らない', () => {
    const text = request(true);
    for (const word of ['甲野', '太郎', '花子', '一郎', '幸子', '次郎', 'コウノ', '架空町', '0001234', '987654', '昭和25年', '2番3']) expect(text).not.toContain(word);
    for (const word of ['〔遺言者〕', '〔妻A〕', '〔長男B〕', '〔妻Aの名〕さん', '仮の名前']) expect(text).toContain(word);
  });
  it('同じ人は、案でも資料でも同じ仮の名前になる', () => {
    expect(request(true).split('〔妻A〕').length).toBeGreaterThan(2);
  });
  it('1文字の名は、ほかの言葉を壊さないように単独では置き換えない', () => {
    const body = exampleCase();
    body.persons[1].name = '甲野　学';
    expect(maskText('甲野　学は、大学で学んだ。', maskPairs(body))).toBe('〔長男B〕は、大学で学んだ。');
  });
  it('何も入っていなくても作れる', () => {
    expect(maskText('本文', [])).toBe('本文');
  });
});
