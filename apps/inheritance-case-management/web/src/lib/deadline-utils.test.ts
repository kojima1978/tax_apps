import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDeadlineDate, getDeadlineStatus } from './deadline-utils';
import { isDeadlineTracked } from '@/types/constants';

const iso = (d: Date) => d.toISOString().slice(0, 10);

describe('申告期限（相続開始の翌日から10か月）', () => {
  it.each([
    ['10か月後の同じ日', '2025-02-13', '2025-12-15', '12/13 が土曜'],
    ['10か月後の同じ日', '2026-01-06', '2026-11-06', '平日'],
    ['時刻つきの値', '2026-01-06T00:00:00.000Z', '2026-11-06', '平日'],
    ['同じ日が無い月は月末', '2026-01-30', '2026-11-30', '平日'],
    ['同じ日が無い月は月末', '2027-04-29', '2028-02-29', '閏年'],
    ['末日に亡くなると月末', '2026-01-31', '2026-11-30', '平日'],
    ['末日に亡くなると月末', '2025-09-30', '2026-07-31', '7/30 ではない'],
    ['末日に亡くなると月末', '2026-02-28', '2027-01-04', '12/31 は年末年始の休み'],
    ['閏年の2/28は末日ではない', '2024-02-28', '2025-01-06', '12/28 は土曜、そのまま年末年始と土日'],
    ['祝日は翌日', '2026-01-03', '2026-11-04', '11/3 は文化の日'],
    ['日曜は翌日', '2020-04-30', '2021-03-01', '2/28 は日曜'],
  ])('%s: %s → %s（%s）', (_name, death, expected) => {
    expect(iso(getDeadlineDate(death))).toBe(expected);
  });

  it('亡くなった日が後の案件の期限が、先の案件より早くなることはない（並べ替えは相続開始日で行うため）', () => {
    let previous = 0;
    for (let time = Date.UTC(2017, 0, 1); time < Date.UTC(2030, 0, 1); time += 86400000) {
      const due = getDeadlineDate(new Date(time)).getTime();
      expect(due).toBeGreaterThanOrEqual(previous);
      previous = due;
    }
  });
});

describe('期限バッジ', () => {
  afterEach(() => vi.useRealTimers());

  const badgeAt = (today: string, deadline: string) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${today}T09:00:00+09:00`));
    return getDeadlineStatus(new Date(`${deadline}T00:00:00Z`));
  };

  it('残日数を日単位で数える（時刻の差では動かない）', () => {
    expect(badgeAt('2026-10-04', '2026-10-04').badge).toBe('残0日');
    expect(badgeAt('2026-10-04', '2026-10-05').badge).toBe('残1日');
  });

  it('14日以内は警告色、15〜30日は通常色', () => {
    expect(badgeAt('2026-10-04', '2026-10-18').className).toContain('amber');
    expect(badgeAt('2026-10-04', '2026-10-19').className).not.toContain('amber');
    expect(badgeAt('2026-10-04', '2026-11-03').badge).toBe('残30日');
    expect(badgeAt('2026-10-04', '2026-11-04').badge).toBe('残31日');
  });

  it('過ぎたら超過した日数を出す', () => {
    const over = badgeAt('2026-10-04', '2026-10-03');
    expect(over.badge).toBe('1日超過');
    expect(badgeAt('2026-10-04', '2026-06-30').badge).toBe('96日超過');
    expect(over.className).toContain('red');
  });
});

describe('申告期限を追う案件', () => {
  it('受任前（見積前・見積中）も期限を追う', () => {
    for (const status of ['見積前', '見積中', '受託', '手続中', '最終確認']) {
      expect(isDeadlineTracked(status), status).toBe(true);
    }
  });

  it('見送り・申告済以降・未分割は追わない', () => {
    for (const status of ['見送り', '申告済', '請求済', '入金済']) {
      expect(isDeadlineTracked(status), status).toBe(false);
    }
    expect(isDeadlineTracked('見積中', true)).toBe(false);
    expect(isDeadlineTracked('手続中', true)).toBe(false);
  });
});
