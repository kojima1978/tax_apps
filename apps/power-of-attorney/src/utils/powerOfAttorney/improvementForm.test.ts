import { describe, expect, it } from 'vitest';
import type { ImprovementRequest } from '../../constants/improvementRequests.js';
import { findImprovementError, matchesImprovement, mergeImprovementDraft, parseImprovementLinks, toImprovementDraft } from './improvementForm.js';

const item: ImprovementRequest = {
  id: 1, uuid: 'u', app: '委任状作成', title: '印刷プレビューを大きく', description: 'スマホだと字が読めない', reporter: '架空 花子', reporterId: 42,
  status: '未対応', response: '', version: 1, createdAt: '2026-12-01 00:00:00', updatedAt: '2026-12-01 00:00:00', images: [1, 2], links: [],
};

describe('findImprovementError', () => {
  const input = { title: '件名', description: '内容', links: '' };
  it('空白だけの必須欄と、誤ったリンクの位置を返す', () => {
    expect(findImprovementError(input)).toBeNull();
    expect(findImprovementError({ ...input, title: '　' })?.field).toBe('title');
    expect(findImprovementError({ ...input, description: '\n' })?.field).toBe('description');
    expect(findImprovementError({ ...input, links: 'https://example.invalid/\n\nexample.invalid' })).toEqual({ field: 'links', message: expect.stringContaining('2件目') });
    expect(findImprovementError({ ...input, links: Array(6).fill('https://example.invalid/').join('\n') })?.message).toContain('5件まで');
  });
  it('リンクは空行と重複を除く', () => {
    expect(parseImprovementLinks(' https://example.invalid/a \r\n\r\nhttps://example.invalid/a')).toEqual(['https://example.invalid/a']);
    expect(() => parseImprovementLinks(['javascript:noop'])).toThrow();
    expect(() => parseImprovementLinks('https://user:pw@example.invalid/')).toThrow();
  });
});

it('検索は語をすべて含むものだけ。全角・半角と大文字・小文字は区別しない', () => {
  expect(matchesImprovement(item, '')).toBe(true);
  expect(matchesImprovement(item, ' スマホ　印刷 ')).toBe(true);
  expect(matchesImprovement(item, 'ｽﾏﾎ 花子')).toBe(true);
  expect(matchesImprovement({ ...item, response: 'PDFで対応' }, 'ｐｄｆ')).toBe(true);
  expect(matchesImprovement(item, 'スマホ 金融機関')).toBe(false);
});

describe('mergeImprovementDraft', () => {
  it('触っていない欄は最新にし、自分の入力は残す', () => {
    const draft = { ...toImprovementDraft(item), response: '調査中', images: [2] };
    const latest = { ...item, version: 2, status: '確認中' as const, images: [1, 2, 3] };
    expect(mergeImprovementDraft(item, draft, latest)).toEqual({
      draft: { ...toImprovementDraft(item), response: '調査中', status: '確認中', images: [2, 3] }, conflicts: [],
    });
  });
  it('同じ欄を別の内容に変えていたら知らせる（同じ内容なら知らせない）', () => {
    const draft = { ...toImprovementDraft(item), response: '調査中', title: '新しい件名' };
    const result = mergeImprovementDraft(item, draft, { ...item, version: 2, response: '次回対応', title: '新しい件名' });
    expect(result.draft.response).toBe('調査中');
    expect(result.conflicts).toEqual([{ label: '対応メモ', latest: '次回対応' }]);
  });
});
