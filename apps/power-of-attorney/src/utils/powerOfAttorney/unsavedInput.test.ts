import { describe, expect, it } from 'vitest';
import type { PoaPrincipal } from './principalApi';
import type { PrincipalForm } from './principalLink';
import { restoreSlot, unsavedInputKey, type UnsavedInputSource } from './unsavedInput';

const slot = (id: number, patch: Partial<PrincipalForm> = {}): PrincipalForm => ({
  id, kind: 'individual', name: '', address: '', representative: '', birthInput: '', ...patch,
});
const record = { id: 9, kind: 'individual', name: '架空 花子', address: '架空市1-1', representative: '', birthDate: '昭和45年3月2日' } as PoaPrincipal;
const fromDb = slot(1, { name: record.name, address: record.address, birthInput: record.birthDate, record });
const base: UnsavedInputSource = {
  deceased: { name: '', birthInput: '' },
  principals: [slot(1)],
  selection: { a: { checked: true, text: '' } },
  extraMatters: '',
  subAgent: null,
};

describe('保存していない入力', () => {
  it('何も打っていなければ空。印を付けただけ・空の欄を足しただけも数えない', () => {
    expect(unsavedInputKey(base)).toBe('');
    expect(unsavedInputKey({ ...base, principals: [slot(1), slot(2, { kind: 'corporate' })], extraMatters: ' \n' })).toBe('');
  });

  it('DB から入れたままの人は数えず、直したら数える', () => {
    expect(unsavedInputKey({ ...base, principals: [fromDb] })).toBe('');
    expect(unsavedInputKey({ ...base, principals: [{ ...fromDb, address: '架空市2-2' }] })).not.toBe('');
    const deceased = { name: '架空 太郎', birthInput: '', record: { name: '架空 太郎', birthDate: '' } };
    expect(unsavedInputKey({ ...base, deceased })).toBe('');
    expect(unsavedInputKey({ ...base, deceased: { ...deceased, name: '架空 次郎' } })).not.toBe('');
  });

  it('DB に無い人・直した文面・その他の委任事項・手で入れた復代理人は数える', () => {
    expect(unsavedInputKey({ ...base, principals: [slot(1, { address: '架空市' })] })).not.toBe('');
    expect(unsavedInputKey({ ...base, selection: { a: { checked: false, text: '直した文面' } } })).not.toBe('');
    expect(unsavedInputKey({ ...base, extraMatters: '一切の件' })).not.toBe('');
    expect(unsavedInputKey({ ...base, subAgent: { address: '架空市', birthInput: '' } })).not.toBe('');
    expect(unsavedInputKey({ ...base, subAgent: { address: '', birthInput: '' } })).toBe('');
  });

  it('区分だけの変更では変わらない（書類リストから写した名前だけのとき、注意を出さない）', () => {
    const named = slot(1, { name: '架空 花子' });
    expect(unsavedInputKey({ ...base, principals: [{ ...named, kind: 'corporate' }] })).toBe(unsavedInputKey({ ...base, principals: [named] }));
  });
});

describe('外した・入れ替えた委任者を戻す', () => {
  const [a, b, c] = [slot(1, { name: 'A' }), slot(2, { name: 'B' }), slot(3, { name: 'C' })];

  it('外した欄は元の順番へ戻す', () => {
    expect(restoreSlot([a, c], { action: 'removed', slot: b, index: 1 }, null)).toEqual([a, b, c]);
    expect(restoreSlot([a], { action: 'removed', slot: c, index: 2 }, null)).toEqual([a, c]);
  });

  it('入れ替えた欄はその場で前の内容へ戻す', () => {
    expect(restoreSlot([a, fromDb, c].map((s, i) => ({ ...s, id: i + 1 })), { action: 'replaced', slot: b, index: 1 }, null)).toEqual([a, b, c]);
  });

  it('その間に資料が必要な人を変えていたら、今の区分に合わせる', () => {
    expect(restoreSlot([a], { action: 'removed', slot: b, index: 1 }, 'corporate')[1].kind).toBe('corporate');
  });
});
