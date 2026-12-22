import { describe, expect, it } from 'vitest';
import { buildDiff, formatPath, formatValue, textChange } from './auditDiff';

describe('buildDiff', () => {
  it('変わった項目だけを返す', () => {
    expect(buildDiff({ name: '架空 花子', kana: 'カクウ' }, { name: '架空 花子', kana: 'カクウ ハナコ' }))
      .toEqual([{ path: 'kana', before: 'カクウ', after: 'カクウ ハナコ' }]);
  });

  it('追加は変更前を持たず、削除は変更後を持たない', () => {
    expect(buildDiff(null, { name: '架空信金' })).toEqual([{ path: 'name', before: undefined, after: '架空信金' }]);
    expect(buildDiff({ name: '架空信金' }, null)).toEqual([{ path: 'name', before: '架空信金', after: undefined }]);
  });

  it('配列は何件目かで比べる', () => {
    expect(buildDiff({ list: [{ 文面: 'あ' }] }, { list: [{ 文面: 'あ' }, { 文面: 'い' }] }))
      .toEqual([{ path: 'list[2].文面', before: undefined, after: 'い' }]);
  });
});

describe('formatPath', () => {
  it('配列の番号を「n件目」にして区切る', () => {
    expect(formatPath('相続手続き用[3].文面')).toBe('相続手続き用 › 3件目 › 文面');
    expect(formatPath('name')).toBe('name');
  });
});

describe('formatValue', () => {
  it('空は「なし」、未設定は「—」', () => {
    expect(formatValue(undefined)).toBe('—');
    expect(formatValue(null)).toBe('なし');
    expect(formatValue('')).toBe('なし');
    expect(formatValue('[]')).toBe('なし');
    expect(formatValue(true)).toBe('はい');
    expect(formatValue(3)).toBe('3');
  });
});

describe('textChange', () => {
  it('共通の頭と尻を除いた部分を取り出す', () => {
    expect(textChange('残高証明書の発行請求に関する権限', '残高証明書及び取引明細書の発行請求に関する権限')).toEqual({
      prefix: '残高証明書', removed: '', added: '及び取引明細書', suffix: 'の発行請求に関する権限',
    });
  });

  it('頭と尻が重なる文でも二重に数えない', () => {
    expect(textChange('ああ', 'あああ')).toEqual({ prefix: 'ああ', removed: '', added: 'あ', suffix: '' });
  });

  it('文字列でない・同じ値なら null', () => {
    expect(textChange(1, 2)).toBeNull();
    expect(textChange(undefined, 'あ')).toBeNull();
    expect(textChange('あ', 'あ')).toBeNull();
  });
});
