import { describe, expect, it } from 'vitest';
import { nextTab, tabStatuses, type TabStatusInput } from './tabStatus';

const base: TabStatusInput = {
  birthErrorKeys: [],
  principalNames: ['架空 花子', ''],
  matterCount: 3,
  isMessenger: false,
  staffRole: '復代理人',
  hasStaff: true,
  hasSubAgent: true,
};

describe('入力タブの状態', () => {
  it('氏名の入った委任者の人数と委任事項の件数を出す', () => {
    const s = tabStatuses(base);
    expect(s.principals).toMatchObject({ text: '1人', tone: 'ok' });
    expect(s.matters).toMatchObject({ text: '3件', tone: 'ok' });
    expect(s.agent).toBeUndefined();
  });

  it('委任事項が0件なら印刷を止めている印にする', () => {
    expect(tabStatuses({ ...base, matterCount: 0 }).matters).toMatchObject({ text: '0件', tone: 'error' });
  });

  it('生年月日の誤りは、その欄のあるタブにだけ出す', () => {
    const s = tabStatuses({ ...base, birthErrorKeys: ['deceased', 'principal-2'] });
    expect(s.principals).toMatchObject({ tone: 'error', title: '生年月日の誤りが2か所あります' });
    expect(s.agent).toBeUndefined();
    expect(tabStatuses({ ...base, birthErrorKeys: ['subAgent'] }).agent).toMatchObject({ tone: 'error' });
  });

  it('委任者の氏名が無い・復代理人が未選択は注意どまり', () => {
    const s = tabStatuses({ ...base, principalNames: [' '], hasSubAgent: false });
    expect(s.principals).toMatchObject({ text: '未入力', tone: 'warn' });
    expect(s.agent).toMatchObject({ text: '未選択', tone: 'warn' });
  });

  it('使者証明書には委任事項のタブが無く、未選択は使者と書く', () => {
    const s = tabStatuses({ ...base, isMessenger: true, staffRole: '使者', hasSubAgent: false });
    expect(s.matters).toBeUndefined();
    expect(s.agent?.title).toContain('使者');
  });

  it('委任状＋使者証明書は委任事項も数え、未選択は使者と書く', () => {
    const s = tabStatuses({ ...base, staffRole: '使者', hasSubAgent: false });
    expect(s.matters).toMatchObject({ text: '3件' });
    expect(s.agent?.title).toContain('使者');
  });

  it('委任状だけ（復代理人の欄なし）なら未選択を出さない', () => {
    expect(tabStatuses({ ...base, hasStaff: false, hasSubAgent: false }).agent).toBeUndefined();
  });
});

describe('次へ', () => {
  const tabs = [
    { id: 'settings' as const, label: '基本設定' },
    { id: 'principals' as const, label: '委任者' },
    { id: 'agent' as const, label: '証明者・使者' },
  ];
  it('並びの次のタブを返し、最後には無い', () => {
    expect(nextTab(tabs, 'settings')?.id).toBe('principals');
    expect(nextTab(tabs, 'principals')?.id).toBe('agent');
    expect(nextTab(tabs, 'agent')).toBeUndefined();
  });
});
