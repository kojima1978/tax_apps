import { describe, expect, it } from 'vitest';
import { buildCaseSearch, parseCaseLocation } from './caseLocation';
import { CASE_SECTIONS } from './caseSections';

describe('お客様と画面の URL', () => {
  it('どの画面も書き出して読み戻せる', () => {
    for (const { key } of CASE_SECTIONS) {
      expect(parseCaseLocation(buildCaseSearch({ caseId: 'case-1', section: key }))).toEqual({ caseId: 'case-1', section: key });
    }
  });

  it('お客様を開いていなければ何も付けない', () => {
    expect(buildCaseSearch({ caseId: null, section: 'summary' })).toBe('');
    expect(parseCaseLocation('').caseId).toBeNull();
  });

  it('知らない画面名は最初の画面にする', () => {
    expect(parseCaseLocation('?case=a&section=unknown')).toEqual({ caseId: 'a', section: 'summary' });
  });
});
