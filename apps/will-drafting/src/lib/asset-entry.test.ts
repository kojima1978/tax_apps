import { describe, expect, it } from 'vitest';
import { basicAssetFields, emptyAsset, mergeAssetEntries, pasteAssetEntries } from './asset-entry';
import { exampleCase } from './sample';

describe('財産のまとめて入力', () => {
  it('預貯金の表に複数行を貼り付け、口座番号の先頭の0と未評価を保持する', () => {
    const start = [emptyAsset('a', 'deposit')];
    const result = pasteAssetEntries(start, 0, 0, '銀行A\t本店\t普通預金\t00123\t1,000,000\r\n銀行B\t支店\t定期預金\t00456\t', 'deposit', () => 'b', 5);
    expect(result.rows?.map((row) => [row.id, row.details.accountNumber, row.value])).toEqual([['a', '00123', 1000000], ['b', '00456', null]]);
    expect(start[0].details).toEqual({});
  });

  it('入力のある新規行だけを追加し、既存の詳細・分け方・IDを保持する', () => {
    const body = exampleCase();
    const bank = body.assets.find((asset) => asset.id === 'bank')!;
    bank.memo = '確認用メモ';
    bank.valueBasis = '残高証明書';
    bank.details.additional = '個別設定';
    const changed = { ...bank, details: { institution: '新しい銀行' }, value: 0 };
    const next = mergeAssetEntries(body, [changed, emptyAsset('blank', 'deposit'), { ...emptyAsset('new', 'deposit'), value: 0 }]);
    expect(next.assets.find((asset) => asset.id === 'bank')).toMatchObject({ value: 0, memo: bank.memo, valueBasis: bank.valueBasis, details: { institution: '新しい銀行', additional: '個別設定' } });
    expect(next.assets.map((asset) => asset.id)).toEqual([...body.assets.map((asset) => asset.id), 'new']);
    expect(next.dispositions).toEqual(body.dispositions);
  });

  it('不正な金額や収まらない貼り付けは拒否し、元の行を変更しない', () => {
    const rows = [emptyAsset('a', 'deposit')];
    expect(pasteAssetEntries(rows, 0, 4, '1.5\t2', 'deposit', () => 'b', 5).error).toBeTruthy();
    expect(pasteAssetEntries(rows, 0, 3, '123\t不明', 'deposit', () => 'b', 5).error).toBeTruthy();
    expect(pasteAssetEntries(rows, 0, 0, 'a\tb\nc\td', 'deposit', () => 'b', 1).error).toBeTruthy();
    expect(rows[0].details).toEqual({});
    expect(basicAssetFields('land').map((field) => field.key)).toEqual(['location', 'lotNumber', 'landCategory', 'area']);
  });
});
