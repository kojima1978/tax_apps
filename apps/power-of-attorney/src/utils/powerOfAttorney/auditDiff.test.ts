import { describe, expect, it } from 'vitest';
import { auditSearchText, buildDiff, diffExcerpt, diffSummary, formatPath, formatValue, matchesAuditSearch, textChange } from './auditDiff';

describe('buildDiff', () => {
  it('変わった項目だけを返す', () => {
    expect(buildDiff({ name: '架空 花子', kana: 'カクウ' }, { name: '架空 花子', kana: 'カクウ ハナコ' }))
      .toEqual([{ path: 'kana', before: 'カクウ', after: 'カクウ ハナコ' }]);
  });

  it('追加は変更前を持たず、削除は変更後を持たない', () => {
    expect(buildDiff(null, { name: '架空信金' })).toEqual([{ path: 'name', before: undefined, after: '架空信金' }]);
    expect(buildDiff({ name: '架空信金' }, null)).toEqual([{ path: 'name', before: '架空信金', after: undefined }]);
  });

  it('末尾への追加は追加の1行', () => {
    expect(buildDiff({ list: [{ 文面: 'あ' }] }, { list: [{ 文面: 'あ' }, { 文面: 'い' }] }))
      .toEqual([{ path: 'list[2].文面', before: undefined, after: 'い' }]);
  });

  it('途中への挿入は後ろの要素を変更にしない', () => {
    expect(buildDiff({ list: ['あ', 'う', 'え'] }, { list: ['あ', 'い', 'う', 'え'] }))
      .toEqual([{ path: 'list[2]', before: undefined, after: 'い' }]);
  });

  it('途中の削除も削除の1行', () => {
    expect(buildDiff({ list: ['あ', 'い', 'う'] }, { list: ['あ', 'う'] }))
      .toEqual([{ path: 'list[2]', before: 'い', after: undefined }]);
  });

  it('並び替えは動いた要素だけを移動の1行にする', () => {
    const item = (text: string) => ({ 文面: text, 提出先ボタン: '金融機関' });
    expect(buildDiff({ list: [item('あ'), item('い'), item('う'), item('え')] }, { list: [item('あ'), item('う'), item('え'), item('い')] }))
      .toEqual([{ path: 'list[4]', before: 'い', after: 'い', movedFrom: 2 }]);
  });

  it('文面を直した要素は同じ位置どうしで中身を比べる', () => {
    const item = (text: string) => ({ 文面: text, 提出先ボタン: '金融機関' });
    expect(buildDiff({ list: [item('あ'), item('い'), item('う')] }, { list: [item('あ'), item('いい'), item('う')] }))
      .toEqual([{ path: 'list[2].文面', before: 'い', after: 'いい' }]);
  });

  it('入れ替えと文面の修正が同時でも混ざらない', () => {
    expect(buildDiff(['あ', 'い', 'う', 'え'], ['あ', 'う', 'え2', 'い']))
      .toEqual([
        { path: '[4]', before: 'い', after: 'い', movedFrom: 2 },
        { path: '[3]', before: 'え', after: 'え2' },
      ]);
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

describe('diffSummary', () => {
  const row = (path: string) => ({ path, before: 'あ', after: 'い' });

  it('区分ごとに何件目かを昇順でまとめる', () => {
    expect(diffSummary([row('相続手続き用[3].文面'), row('相続手続き用[1].文面'), row('金融機関用[2].文面')]))
      .toBe('相続手続き用 1・3件目、金融機関用 2件目');
  });

  it('同じ件の複数項目は1つに数え、4件目以降は「ほか」にする', () => {
    expect(diffSummary([1, 1, 2, 3, 4, 5].map((n) => row(`相続手続き用[${n}].文面`))))
      .toBe('相続手続き用 1・2・3件目ほか2件');
  });

  it('件の無い項目は名前だけ、区分が4つ以上なら残りを「ほか」にする', () => {
    expect(diffSummary([row('氏名'), row('住所')])).toBe('氏名、住所');
    expect(diffSummary([row('a'), row('b'), row('c'), row('d')])).toBe('a、b、c ほか1区分');
  });

  it('変更が無ければ空', () => {
    expect(diffSummary([])).toBe('');
  });
});

describe('diffExcerpt', () => {
  it('変わった部分だけを抜き書きする', () => {
    expect(diffExcerpt([{ path: 'a', before: '残高証明書の請求', after: '残高証明書及び明細書の請求' }])).toBe('「及び明細書」を追加');
    expect(diffExcerpt([{ path: 'a', before: '口座の解約の権限', after: '口座の権限' }])).toBe('「解約の」を削除');
    expect(diffExcerpt([{ path: 'a', before: '架空 花子', after: '架空 太郎' }])).toBe('「花子」→「太郎」');
    expect(diffExcerpt([{ path: 'a', before: null, after: 'メモ' }])).toBe('「なし」→「メモ」');
  });

  it('追加・削除・移動の行', () => {
    expect(diffExcerpt([{ path: 'a', before: undefined, after: 'あ' }])).toBe('「あ」を追加');
    expect(diffExcerpt([{ path: 'a', before: 'あ', after: undefined }])).toBe('「あ」を削除');
    expect(diffExcerpt([{ path: 'a', before: 'あ', after: 'あ', movedFrom: 2 }])).toBe('「あ」を移動');
  });

  it('長い文は30文字で切り、変更が無ければ空', () => {
    expect(diffExcerpt([{ path: 'a', before: undefined, after: 'あ'.repeat(31) }])).toBe(`「${'あ'.repeat(30)}…」を追加`);
    expect(diffExcerpt([])).toBe('');
  });
});

describe('matchesAuditSearch', () => {
  const text = auditSearchText(['委任事項', '追加', '架空 花子'], [
    { path: '相続手続き用[3].文面', before: undefined, after: '貸金庫の開扉' },
    { path: '相続手続き用[8].文面', before: 'ＡＴＭの利用', after: 'なし' },
  ]);

  it('空白で区切った語をすべて含むものだけ', () => {
    expect(matchesAuditSearch(text, '委任事項　貸金庫')).toBe(true);
    expect(matchesAuditSearch(text, '相続手続き用 8件目')).toBe(true);
    expect(matchesAuditSearch(text, '貸金庫 名寄帳')).toBe(false);
  });

  it('変更前の文と操作の名前でも当たり、全角と半角を区別しない', () => {
    expect(matchesAuditSearch(text, 'atm 追加')).toBe(true);
  });
});
