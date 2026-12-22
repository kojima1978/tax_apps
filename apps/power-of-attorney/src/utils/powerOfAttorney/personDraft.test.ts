import { describe, expect, it } from 'vitest';
import { mergeDraft, sameNameOf } from './personDraft';

describe('sameNameOf', () => {
  const rows = [{ id: 1, name: '見本　太郎' }, { id: 2, name: '見本太郎丸' }, { id: 3, name: 'ＡＢＣ株式会社' }];
  it('空白・全角半角・大文字小文字の違いは同じ名前とみなす', () => {
    expect(sameNameOf(rows, '見本 太郎').map((r) => r.id)).toEqual([1]);
    expect(sameNameOf(rows, 'abc株式会社').map((r) => r.id)).toEqual([3]);
  });
  it('自分自身と空の氏名は数えない', () => {
    expect(sameNameOf(rows, '見本太郎', 1)).toEqual([]);
    expect(sameNameOf([{ id: 4, name: '' }], '　')).toEqual([]);
  });
});

describe('mergeDraft', () => {
  const base = { name: '見本 太郎', address: '旧住所', memo: '' };
  it('触っていない欄は最新に替え、自分が変えた欄は残す', () => {
    expect(mergeDraft(base, { ...base, memo: '入力中' }, { ...base, address: '新住所' }))
      .toEqual({ draft: { name: '見本 太郎', address: '新住所', memo: '入力中' }, taken: ['address'], conflicts: [] });
  });
  it('両方が別の内容に変えた欄は入力を残して知らせる', () => {
    expect(mergeDraft(base, { ...base, address: '自分の住所' }, { ...base, address: '相手の住所' }))
      .toEqual({ draft: { ...base, address: '自分の住所' }, taken: [], conflicts: [{ key: 'address', latest: '相手の住所' }] });
  });
  it('両方が同じ内容に変えた欄は知らせない', () => {
    const same = { ...base, address: '新住所' };
    expect(mergeDraft(base, same, same)).toEqual({ draft: same, taken: [], conflicts: [] });
  });
});
