import { describe, expect, it } from 'vitest';
import { allocationRows, allocationRowProblem, applyAllocationRows, parseAllocationRatio } from './allocation-entry';
import { amountShare, exampleCase, share } from './sample';

describe('財産の分け方の一括入力', () => {
  it('割合を正確な分数として受け付ける', () => {
    expect(parseAllocationRatio('５０％')).toEqual({ n: 1, d: 2 });
    expect(parseAllocationRatio('12.5%')).toEqual({ n: 1, d: 8 });
    expect(parseAllocationRatio('3/4')).toEqual({ n: 3, d: 4 });
    for (const invalid of ['0', '1/0', '101%', '2', 'abc']) expect(parseAllocationRatio(invalid)).toBeNull();
  });
  it('同じ定めをまとめ、予備の受取人とIDを保持する', () => {
    const body = exampleCase();
    const original = body.dispositions[1];
    original.assetIds.push('stock');
    body.dispositions = body.dispositions.slice(0, 2);
    const rows = allocationRows(body);
    const row = rows.find((entry) => entry.id === original.id)!;
    expect(row.assets.map((asset) => asset.id)).toEqual(['bank', 'stock']);
    row.parts = row.parts.map((part) => ({ ...part, ratio: '50%' }));
    expect(allocationRowProblem(row, new Set(body.persons.map((person) => person.id)))).toBeNull();
    const result = applyAllocationRows(body, rows, () => 'new');
    expect(result.dispositions[1]).toEqual({ ...original, shares: original.shares.map((entry) => ({ ...entry, n: 1, d: 2 })) });
    row.parts = [{ personId: 'hanako', ratio: '1', amount: null }];
    expect(allocationRowProblem(row, new Set(body.persons.map((person) => person.id)))).toBeTruthy();
  });
  it('金額指定を守り、別の財産への変更だけを反映する', () => {
    const body = exampleCase();
    body.dispositions[1].shares = [amountShare('hanako', 3000000), share('ichiro')];
    const rows = allocationRows(body);
    const people = new Set(body.persons.map((person) => person.id));
    const bank = rows.find((row) => row.id === 'd2')!;
    bank.parts = [{ personId: 'hanako', amount: null, ratio: '1' }];
    expect(allocationRowProblem(bank, people)).toBeTruthy();
    const originalRows = allocationRows(body);
    const home = originalRows.find((row) => row.id === 'd1')!;
    home.parts = [{ personId: 'ichiro', amount: null, ratio: '1' }];
    const result = applyAllocationRows(body, originalRows, () => 'new');
    expect(result.dispositions[1]).toEqual(body.dispositions[1]);
    expect(result.dispositions[0].shares).toEqual([share('ichiro')]);
  });
});
