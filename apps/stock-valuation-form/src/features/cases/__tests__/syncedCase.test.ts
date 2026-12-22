import { beforeEach, describe, expect, it } from 'vitest';
import { isCaseSynced, markCaseSynced, markCaseUnsynced } from '../syncedCase';

const values = new Map<string, string>();
const store = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  removeItem: (key: string) => { values.delete(key); },
};

describe('保存済みの印', () => {
  beforeEach(() => values.clear());

  it('印が無ければ未保存とみなす（書き戻す側へ倒す）', () => {
    expect(isCaseSynced(37, store)).toBe(false);
  });

  it('印を付けた案件だけ保存済みになる', () => {
    markCaseSynced(37, store);
    expect(isCaseSynced(37, store)).toBe(true);
    expect(isCaseSynced(3, store)).toBe(false);
    expect(isCaseSynced(null, store)).toBe(false);
  });

  it('入力が始まったら外す', () => {
    markCaseSynced(37, store);
    markCaseUnsynced(store);
    expect(isCaseSynced(37, store)).toBe(false);
  });
});
