import { describe, expect, it } from 'vitest';
import { appendBeneficiary } from './beneficiaryUtils';

const percentages = (list: { percentage: number }[]) => list.map(item => item.percentage);

describe('受取人を足したときの割合', () => {
  it('均等割りのままなら割り直し、合計はいつも100になる', () => {
    let list = appendBeneficiary([], 'a');
    expect(percentages(list)).toEqual([100]);
    list = appendBeneficiary(list, 'b');
    expect(percentages(list)).toEqual([50, 50]);
    list = appendBeneficiary(list, 'c');
    expect(percentages(list)).toEqual([33.33, 33.33, 33.34]);
    expect(percentages(appendBeneficiary(list, 'd'))).toEqual([25, 25, 25, 25]);
  });

  it('手で決めた割合は変えず、残りだけを入れる', () => {
    expect(percentages(appendBeneficiary([{ beneficiaryId: 'a', percentage: 70 }], 'b'))).toEqual([70, 30]);
    expect(percentages(appendBeneficiary([
      { beneficiaryId: 'a', percentage: 70 },
      { beneficiaryId: 'b', percentage: 30 },
    ], 'c'))).toEqual([70, 30, 0]);
  });
});
