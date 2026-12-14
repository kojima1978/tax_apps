// 原本は shared/staff-directory/。同期スクリプトで配布する。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', () => ({ useSyncExternalStore: (subscribe: (fn: () => void) => void, read: () => unknown) => {
  subscribe(() => {});
  return read();
} }));

const rosterKey = 'tax-apps:staff-roster:v1';
let storage: Map<string, string>;
let focus: () => void;
beforeEach(() => {
  vi.resetModules();
  storage = new Map();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    addEventListener: (_: string, fn: () => void) => { focus = fn; },
  });
  vi.stubGlobal('document', { visibilityState: 'visible' });
});
afterEach(() => vi.unstubAllGlobals());

describe('名簿の控え', () => {
  it('取得した名簿を再起動後の障害時にも使い、選んだ人を履歴へ送る。復旧時は新しい名簿へ戻る', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => [{ id: 7, fullName: '架空 花子', nameKana: 'カクウ ハナコ' }] });
    vi.stubGlobal('fetch', fetcher);
    let module = await import('./operator');
    module.useOperator();
    await vi.waitFor(() => expect(module.useOperator().status).toBe('ok'));
    expect(storage.has(rosterKey)).toBe(true);
    vi.resetModules();
    fetcher.mockRejectedValue(new Error('offline'));
    module = await import('./operator');
    module.useOperator();
    await vi.waitFor(() => expect(module.useOperator().status).toBe('cached'));
    module.useOperator().selectOperator(7);
    expect(module.selectedOperatorHeaders()).toEqual({ 'x-operator-name': encodeURIComponent('架空 花子') });
    fetcher.mockResolvedValue({ ok: true, json: async () => [{ id: 8, fullName: '架空 次郎' }] });
    focus();
    await vi.waitFor(() => expect(module.useOperator().status).toBe('ok'));
    expect(module.useOperator().operators.map(o => o.id)).toEqual([8]);
    expect(module.useOperator().selected).toBeNull();
  });

  it.each(['broken', JSON.stringify([{ id: 1, fullName: '架空 退職', retiredOn: '2000-01-01' }])])('壊れた控え・退職済みの人は候補にしない', async value => {
    storage.set(rosterKey, value);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const module = await import('./operator');
    module.useOperator();
    await vi.waitFor(() => expect(module.useOperator().status).toBe('fallback'));
    expect(module.useOperator().selected).toBeNull();
  });

  it('台帳が空の名簿を返した場合は古い控えを消す', async () => {
    storage.set(rosterKey, JSON.stringify([{ id: 1, fullName: '架空 旧名簿' }]));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
    const module = await import('./operator');
    module.useOperator();
    await vi.waitFor(() => expect(module.useOperator().status).toBe('ok'));
    expect(module.useOperator().operators).toEqual([]);
    expect(storage.get(rosterKey)).toBe('[]');
  });
});
