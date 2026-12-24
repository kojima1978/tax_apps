import { emptyCaseBody, emptyPerson, type Asset, type AssetType, type CaseBody, type Disposition, type Person, type Portion, type Relation, type Share } from './schema';

/** テストと画面の動作確認に使う架空の案件。実在の人・財産ではない。 */

export const relative = (id: string, relation: Relation, name: string, extra: Partial<Person> = {}): Person => ({
  ...emptyPerson(id, 'relative', relation), name, ...extra,
});
export const asset = (id: string, type: AssetType, value: number | null, details: Asset['details'] = {}): Asset => ({
  id, type, details, value, valuedOn: '', valueBasis: '', memo: '',
});
export const portion = (personId: string, n = 1, d = 1): Portion => ({ personId, n, d });
export const share = (personId: string, n = 1, d = 1, fallback: Share['fallback'] = { kind: 'none', persons: [] }): Share => ({ personId, n, d, amount: null, fallback });
/** 預貯金のうち、決まった金額を受け取る人 */
export const amountShare = (personId: string, amount: number, fallback?: Share['fallback']): Share => ({ ...share(personId, 1, 1, fallback), amount });
export const give = (id: string, assetIds: string[], shares: Share[], extra: Partial<Disposition> = {}): Disposition => ({
  id, mode: 'individual', assetIds, shares, obligations: [], ...extra,
});

/** SPEC 4.5 の例1（配偶者と子2人） */
export function exampleCase(): CaseBody {
  const body = emptyCaseBody();
  body.testator = {
    name: '甲野　太郎', kana: 'コウノ　タロウ', birthDate: '1950-04-01', address: '東京都千代田区架空町一丁目2番3号',
    domicile: '東京都千代田区架空町一丁目2番', occupation: '無職',
  };
  body.persons = [
    relative('hanako', 'spouse', '甲野　花子', { kana: 'コウノ　ハナコ', relationLabel: '妻', birthDate: '1953-05-05' }),
    relative('ichiro', 'child', '甲野　一郎', { kana: 'コウノ　イチロウ', relationLabel: '長男', birthDate: '1978-06-10' }),
    relative('sachiko', 'child', '乙山　幸子', { kana: 'オツヤマ　サチコ', relationLabel: '長女', birthDate: '1981-02-20' }),
    relative('taro', 'descendant', '甲野　次郎', { kana: 'コウノ　ジロウ', relationLabel: '孫', parentPersonId: 'ichiro', birthDate: '2010-09-01' }),
  ];
  body.assets = [
    asset('home', 'land', 30_000_000, { location: '東京都千代田区架空町一丁目', lotNumber: '2番3', landCategory: '宅地', area: '150.25㎡' }),
    asset('bank', 'deposit', 20_000_000, { institution: '架空銀行', branch: '本店', accountType: '普通預金', accountNumber: '0001234' }),
    asset('stock', 'securities', 10_000_000, { institution: '架空証券', branch: '東京支店', accountNumber: '987654' }),
  ];
  body.debts = [{ id: 'loan', name: '住宅ローン', creditor: '架空銀行', balance: 6_000_000 }];
  body.gifts = [{ id: 'gift', personId: 'sachiko', date: '2023-12-01', description: '住宅資金', amount: 6_000_000, includeInBase: 'auto', specialBenefit: true }];
  body.dispositions = [
    give('d1', ['home'], [share('hanako')]),
    give('d2', ['bank'], [share('hanako', 1, 4), share('ichiro', 3, 4, { kind: 'persons', persons: [portion('taro')] })]),
    give('d3', ['stock'], [share('ichiro')]),
  ];
  body.provisions.debts.shares = [portion('hanako')];
  return body;
}
