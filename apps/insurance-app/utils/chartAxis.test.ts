import { describe, expect, it } from 'vitest';
import { buildAgeTicks, buildCoverageAgePoints, formatAgeLabel } from './chartAxis';
import { makePolicy } from './testPolicy';

describe('グラフの年齢の軸', () => {
  it('始まりと終わりを必ず含み、間は5歳刻み', () => {
    expect(buildAgeTicks(62, 90)).toEqual([62, 65, 70, 75, 80, 85, 90]);
    expect(buildAgeTicks(60, 68)).toEqual([60, 65, 68]);
  });

  it('満了の直前の点を足し、「60歳直前」と読ませる', () => {
    const points = buildCoverageAgePoints([makePolicy({ policyType: '定期保険', policyEndAge: 60 })], 58, 61);
    expect(points).toEqual([58, 59, 59.999, 60, 61]);
    expect(formatAgeLabel(59.999)).toBe('60歳直前');
    expect(formatAgeLabel(60)).toBe('60歳');
  });
});
