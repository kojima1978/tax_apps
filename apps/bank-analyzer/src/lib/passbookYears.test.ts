import { describe, expect, it } from 'vitest';
import { foldedYears } from './passbookYears';

describe('foldedYears', () => {
  it('古い方から続く「なし」だけを数え、間や後ろの「なし」は数えない', () => {
    expect(foldedYears([false, false, false, true, false, false, false])).toBe(3);
    expect(foldedYears([true, false, false, false])).toBe(0);
  });
  it('短いときは折りたたまず、1年も無ければ全部', () => {
    expect(foldedYears([false, false, true])).toBe(0);
    expect(foldedYears([false, false, false, false])).toBe(4);
    expect(foldedYears([])).toBe(0);
  });
});
