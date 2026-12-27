import { describe, expect, it } from 'vitest';
import { undecidedAssets } from './allocation';
import { matchesFilter, NO_FILTER, NO_STAFF, staffOptions } from './case-filter';
import { neighborTabs, tabMark } from './case-tabs';
import { groupByTitle, type CheckItem } from './checks';
import { moveRow, removeAsset, removePerson, restoreRemoved, setWholeMode } from './edit';
import { exampleCase, relative } from './sample';
import { emptyActor, emptyCaseBody, findBrokenReference, type CaseBody } from './schema';
import { determineHeirs } from './heirs';
import { notarialMissingDetails, summaryContent } from './print-content';

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe('消した行を元に戻す', () => {
  it('財産は、渡し方と配偶者居住権の指定ごと元の位置へ戻る', () => {
    const before = exampleCase();
    before.provisions.residence.landAssetId = 'home';
    const after = removeAsset(before, 'home');
    expect(restoreRemoved(after, before, after)).toEqual(before);
  });
  it('消した後の入力・追加・並べ替えは残る', () => {
    const before = exampleCase();
    before.persons.push(relative('x', 'child', '甲野　三郎'));
    const after = removePerson(before, 'x');
    const later: CaseBody = { ...after, testator: { ...after.testator, occupation: '会社役員' }, persons: moveRow([...after.persons, relative('y', 'child', '甲野　四郎')], 'hanako', 1) };
    const restored = restoreRemoved(later, before, after);
    expect(restored.testator.occupation).toBe('会社役員');
    expect(ids(restored.persons)).toEqual(['ichiro', 'hanako', 'sachiko', 'taro', 'x', 'y']);
  });
  it('債務・贈与・代償金も戻る。二度押しても増えない', () => {
    const before = exampleCase();
    before.dispositions[0].obligations = [{ id: 'o', kind: 'burden', payerId: 'hanako', payeeId: null, amount: null, months: null, content: '供養' }];
    const after: CaseBody = { ...before, debts: [], gifts: [], dispositions: before.dispositions.map((item) => ({ ...item, obligations: [] })) };
    const restored = restoreRemoved(after, before, after);
    expect(restored).toEqual(before);
    expect(restoreRemoved(restored, before, after)).toEqual(before);
  });
  it('消した後に全財産へ切り替えていたら、財産だけが戻る', () => {
    const before = exampleCase();
    const after = removeAsset(before, 'home');
    const restored = restoreRemoved(setWholeMode(after, 'all', 'w'), before, after);
    expect(ids(restored.assets)).toEqual(['home', 'bank', 'stock']);
    expect(restored.dispositions.map((item) => item.mode)).toEqual(['all']);
    expect(findBrokenReference(restored)).toBeNull();
  });
});

describe('決めていない財産', () => {
  it('渡し方の無い財産を数え、まとめて渡す相手がいれば無くなる', () => {
    const body = exampleCase();
    expect(undecidedAssets(body)).toEqual([]);
    body.dispositions = body.dispositions.filter((item) => item.id !== 'd3');
    expect(ids(undecidedAssets(body))).toEqual(['stock']);
    const residue = setWholeMode(body, 'residue', 'w');
    expect(ids(undecidedAssets(residue))).toEqual(['stock']);
    residue.dispositions.at(-1)!.shares = [{ personId: 'ichiro', n: 1, d: 1, amount: null, fallback: { kind: 'none', persons: [] } }];
    expect(undecidedAssets(residue)).toEqual([]);
  });
});

describe('タブの印', () => {
  const item = (tab: CheckItem['tab'], level: CheckItem['level'], title = 'a'): CheckItem => ({ id: `${tab}${level}${title}`, level, title, detail: '', tab, anchor: '' });
  const checks = [item('assets', 'fix'), item('assets', 'consult', 'b'), item('allocation', 'consult')];
  it('入力のタブは直す件数、確認のタブは全部の件数', () => {
    const body = exampleCase();
    expect(tabMark('family', emptyCaseBody(), checks)).toEqual({ text: '未入力', attention: false });
    expect(tabMark('assets', body, checks)).toEqual({ text: '直す 1', attention: true });
    expect(tabMark('allocation', body, checks)).toBeNull();
    expect(tabMark('check', body, checks)).toEqual({ text: '3件', attention: true });
    expect(tabMark('check', body, [])).toBeNull();
  });
  it('前後の画面と、見出しごとのまとめ', () => {
    expect(neighborTabs('family')).toMatchObject({ previous: undefined, next: { tab: 'assets' } });
    expect(neighborTabs('draft')).toMatchObject({ previous: { tab: 'check' }, next: undefined });
    expect(neighborTabs(undefined)).toEqual({ previous: undefined, next: undefined });
    expect(groupByTitle(checks).map((group) => group.length)).toEqual([2, 1]);
  });
});

describe('一覧の絞り込み', () => {
  const rows = [
    { name: '甲野　太郎', kana: 'コウノ　タロウ', staffName: '架空　職員', status: 'consulting' as const },
    { name: '乙山　次郎', kana: '', staffName: '', status: 'done' as const },
  ];
  const names = (filter: Partial<typeof NO_FILTER>) => rows.filter((row) => matchesFilter(row, { ...NO_FILTER, ...filter })).map((row) => row.name);
  it('検索・状態・担当者を重ねられる', () => {
    expect(names({})).toHaveLength(2);
    expect(names({ query: '甲野 太郎' })).toEqual(['甲野　太郎']);
    expect(names({ status: 'done' })).toEqual(['乙山　次郎']);
    expect(names({ staff: NO_STAFF })).toEqual(['乙山　次郎']);
    expect(names({ staff: '架空　職員', status: 'done' })).toEqual([]);
  });
  it('担当者の選択肢は、未設定を最後に件数つきで出す', () => {
    expect(staffOptions(rows)).toEqual([{ value: '架空　職員', label: '架空　職員（1）' }, { value: NO_STAFF, label: '未設定（1）' }]);
  });
});


describe('公正証書の関係者一覧で空欄の項目', () => {
  it('登録済みの人と外部の遺言執行者をそれぞれの入力画面へ案内する', () => {
    const body = exampleCase();
    body.testator.occupation = '';
    body.provisions.executor.primary = { ...emptyActor(), name: '架空　執行者' };
    const missing = notarialMissingDetails(body, determineHeirs(body));
    expect(missing).toContainEqual({ key: 'testator', name: body.testator.name, fields: ['職業'], tab: 'family', anchor: 'testator' });
    expect(missing.find((entry) => entry.key === 'ichiro')).toMatchObject({ fields: ['住所', '職業'], tab: 'family', anchor: 'person-ichiro' });
    expect(missing.find((entry) => entry.key === '遺言執行者')).toMatchObject({ fields: ['生年月日', '住所', '職業'], tab: 'allocation', anchor: 'executor' });
  });
  it('法人には生年月日や職業の入力を求めない', () => {
    const body = exampleCase();
    body.provisions.executor.primary = { ...emptyActor(), name: '架空法人', isCorporation: true };
    expect(notarialMissingDetails(body, determineHeirs(body)).find((entry) => entry.key === '遺言執行者')?.fields).toEqual(['所在地']);
    body.provisions.executor.primary.address = '架空町1番地';
    expect(notarialMissingDetails(body, determineHeirs(body)).find((entry) => entry.key === '遺言執行者')).toBeUndefined();
  });
});

describe('説明資料の代償金', () => {
  it('財産・支払う人・受け取る人・金額・期限を載せる', () => {
    const body = exampleCase();
    body.dispositions[0].obligations = [{ id: 'o', kind: 'compensation', payerId: 'hanako', payeeId: 'ichiro', amount: 10000000, months: 12, content: '' }];
    const result = summaryContent(body, []);
    expect(result.conditions[0].what).toBe(result.rows[0].what);
    expect(result.conditions[0].text).toContain(body.persons.find((person) => person.id === 'hanako')!.name);
    expect(result.conditions[0].text).toContain(body.persons.find((person) => person.id === 'ichiro')!.name);
    expect(result.conditions[0].text).toContain('10,000,000円');
    expect(result.conditions[0].text).toContain('12か月以内');
  });
});
